import { Router } from 'express';

import { query, withTransaction } from '../db.js';
import { isUuid, normalizePollInput, ValidationError } from '../lib/validation.js';

export const pollsRouter = Router();

/** Перетворює рядки БД у відповідь API. */
function toPollDto(poll, options) {
  return {
    id: poll.id,
    question: poll.question,
    createdAt: poll.created_at,
    expiresAt: poll.expires_at,
    options: options.map((option) => ({ id: option.id, text: option.text })),
  };
}

// POST /polls — створити опитування разом з варіантами відповіді
pollsRouter.post('/', async (req, res, next) => {
  try {
    const { question, options, expiresAt } = normalizePollInput(req.body);

    const created = await withTransaction(async (client) => {
      const {
        rows: [poll],
      } = await client.query(
        `INSERT INTO polls (question, expires_at)
         VALUES ($1, $2)
         RETURNING id, question, created_at, expires_at`,
        [question, expiresAt],
      );

      const { rows: insertedOptions } = await client.query(
        `INSERT INTO options (poll_id, text, sort_order)
         SELECT $1, t, i - 1
         FROM unnest($2::text[]) WITH ORDINALITY AS a(t, i)
         RETURNING id, text, sort_order`,
        [poll.id, options],
      );

      return toPollDto(poll, insertedOptions);
    });

    res.status(201).json(created);
  } catch (error) {
    next(error);
  }
});

// GET /polls — список опитувань (без варіантів, для стрічки на головній)
pollsRouter.get('/', async (req, res, next) => {
  try {
    const limit = Math.min(Number(req.query.limit ?? 50) || 50, 100);

    const { rows } = await query(
      `SELECT p.id,
              p.question,
              p.created_at,
              p.expires_at,
              count(o.id)::int AS option_count
       FROM polls p
       LEFT JOIN options o ON o.poll_id = p.id
       GROUP BY p.id
       ORDER BY p.created_at DESC
       LIMIT $1`,
      [limit],
    );

    res.json(
      rows.map((row) => ({
        id: row.id,
        question: row.question,
        createdAt: row.created_at,
        expiresAt: row.expires_at,
        optionCount: row.option_count,
      })),
    );
  } catch (error) {
    next(error);
  }
});

// GET /polls/:id — одне опитування з варіантами
pollsRouter.get('/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!isUuid(id)) {
      throw new ValidationError('Некоректний ідентифікатор опитування', 'id');
    }

    const {
      rows: [poll],
    } = await query(
      'SELECT id, question, created_at, expires_at FROM polls WHERE id = $1',
      [id],
    );

    if (!poll) {
      return res.status(404).json({ error: 'Опитування не знайдено' });
    }

    const { rows: options } = await query(
      'SELECT id, text FROM options WHERE poll_id = $1 ORDER BY sort_order',
      [id],
    );

    res.json(toPollDto(poll, options));
  } catch (error) {
    next(error);
  }
});

// DELETE /polls/:id — видалити опитування (варіанти й голоси зникнуть каскадно)
pollsRouter.delete('/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!isUuid(id)) {
      throw new ValidationError('Некоректний ідентифікатор опитування', 'id');
    }

    const { rowCount } = await query('DELETE FROM polls WHERE id = $1', [id]);
    if (rowCount === 0) {
      return res.status(404).json({ error: 'Опитування не знайдено' });
    }

    res.status(204).end();
  } catch (error) {
    next(error);
  }
});
