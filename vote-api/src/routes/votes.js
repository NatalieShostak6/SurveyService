import { Router } from 'express';

import { query, UNIQUE_VIOLATION } from '../db.js';
import {
  claimVote,
  getCachedResults,
  invalidateResults,
  releaseVote,
  setCachedResults,
} from '../redis.js';
import { buildResults, isExpired } from '../lib/results.js';
import { clientIp, voterHash } from '../lib/voter.js';

export const votesRouter = Router();
export const resultsRouter = Router();

const VOTE_SALT = process.env.VOTE_SALT ?? 'local-dev-salt';
const VOTE_TTL_SECONDS = Number(process.env.VOTE_TTL_SECONDS ?? 60 * 60 * 24 * 30);
const RESULTS_CACHE_SECONDS = Number(process.env.RESULTS_CACHE_SECONDS ?? 5);

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isUuid(value) {
  return typeof value === 'string' && UUID_RE.test(value);
}

async function loadPollWithOptions(pollId) {
  const {
    rows: [poll],
  } = await query('SELECT id, question, expires_at FROM polls WHERE id = $1', [pollId]);

  if (!poll) return null;

  const { rows: options } = await query(
    'SELECT id, text FROM options WHERE poll_id = $1 ORDER BY sort_order',
    [pollId],
  );

  return { poll, options };
}

// POST /votes — віддати голос
votesRouter.post('/', async (req, res, next) => {
  const { pollId, optionId } = req.body ?? {};

  if (!isUuid(pollId)) {
    return res.status(400).json({ error: 'Некоректний ідентифікатор опитування' });
  }
  if (!isUuid(optionId)) {
    return res.status(400).json({ error: 'Некоректний ідентифікатор варіанта' });
  }

  const hash = voterHash({
    pollId,
    ip: clientIp(req),
    userAgent: req.headers['user-agent'] ?? '',
    salt: VOTE_SALT,
  });

  let claimed = false;

  try {
    const loaded = await loadPollWithOptions(pollId);
    if (!loaded) {
      return res.status(404).json({ error: 'Опитування не знайдено' });
    }
    if (isExpired(loaded.poll)) {
      return res.status(409).json({ error: 'Опитування вже завершено' });
    }
    if (!loaded.options.some((option) => option.id === optionId)) {
      return res.status(400).json({ error: 'Варіант не належить цьому опитуванню' });
    }

    // Швидка перевірка в Redis — відсікає більшість повторних голосів,
    // не доходячи до бази.
    claimed = await claimVote(pollId, hash, VOTE_TTL_SECONDS);
    if (!claimed) {
      return res.status(409).json({ error: 'Ви вже голосували в цьому опитуванні' });
    }

    await query(
      'INSERT INTO votes (poll_id, option_id, voter_hash) VALUES ($1, $2, $3)',
      [pollId, optionId, hash],
    );

    await invalidateResults(pollId);
    res.status(201).json({ status: 'accepted', pollId, optionId });
  } catch (error) {
    // Остаточний захист від повторного голосу — унікальний індекс у БД.
    if (error.code === UNIQUE_VIOLATION) {
      return res.status(409).json({ error: 'Ви вже голосували в цьому опитуванні' });
    }
    if (claimed) {
      await releaseVote(pollId, hash);
    }
    next(error);
  }
});

// GET /results/:pollId — поточні результати
resultsRouter.get('/:pollId', async (req, res, next) => {
  try {
    const { pollId } = req.params;
    if (!isUuid(pollId)) {
      return res.status(400).json({ error: 'Некоректний ідентифікатор опитування' });
    }

    const cached = await getCachedResults(pollId);
    if (cached) {
      res.set('x-cache', 'hit');
      return res.json(cached);
    }

    const loaded = await loadPollWithOptions(pollId);
    if (!loaded) {
      return res.status(404).json({ error: 'Опитування не знайдено' });
    }

    const { rows } = await query(
      'SELECT option_id, count(*)::int AS votes FROM votes WHERE poll_id = $1 GROUP BY option_id',
      [pollId],
    );

    const counts = new Map(rows.map((row) => [row.option_id, row.votes]));
    const payload = {
      pollId,
      question: loaded.poll.question,
      expired: isExpired(loaded.poll),
      ...buildResults(loaded.options, counts),
    };

    await setCachedResults(pollId, payload, RESULTS_CACHE_SECONDS);
    res.set('x-cache', 'miss');
    res.json(payload);
  } catch (error) {
    next(error);
  }
});
