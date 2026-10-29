/**
 * Інтеграційні тести vote-api.
 *
 * Потребують PostgreSQL (Redis не обов’язковий — без нього захист від
 * повторного голосування забезпечує унікальний індекс у БД). Локально:
 *   docker compose up -d postgres redis
 *   DATABASE_URL=postgres://survey:survey@localhost:5432/surveydb \
 *   REDIS_URL=redis://localhost:6379 npm run test:integration
 */
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import { createApp } from '../../src/app.js';
import { closePool, query } from '../../src/db.js';
import { closeRedis, connectRedis } from '../../src/redis.js';

let server;
let baseUrl;
const createdPollIds = [];

/** Різні X-Forwarded-For дають різних «виборців». */
async function api(path, { ip = '203.0.113.1', ...options } = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: {
      'content-type': 'application/json',
      'x-forwarded-for': ip,
      ...options.headers,
    },
  });
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null };
}

/** Створює опитування напряму в БД — vote-api не вміє їх створювати. */
async function seedPoll(question, optionTexts) {
  const {
    rows: [poll],
  } = await query('INSERT INTO polls (question) VALUES ($1) RETURNING id', [question]);

  const { rows: options } = await query(
    `INSERT INTO options (poll_id, text, sort_order)
     SELECT $1, t, i - 1
     FROM unnest($2::text[]) WITH ORDINALITY AS a(t, i)
     RETURNING id, text`,
    [poll.id, optionTexts],
  );

  createdPollIds.push(poll.id);
  return { pollId: poll.id, options };
}

before(async () => {
  await query('SELECT 1');
  await connectRedis();

  server = createApp().listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (createdPollIds.length > 0) {
    await query('DELETE FROM polls WHERE id = ANY($1::uuid[])', [createdPollIds]);
  }
  await new Promise((resolve) => server.close(resolve));
  await closeRedis();
  await closePool();
});

describe('POST /votes', () => {
  it('приймає голос і враховує його в результатах', async () => {
    const { pollId, options } = await seedPoll('Інтеграційний: базовий голос', [
      'Так',
      'Ні',
    ]);

    const vote = await api('/votes', {
      method: 'POST',
      ip: '198.51.100.1',
      body: JSON.stringify({ pollId, optionId: options[0].id }),
    });
    assert.equal(vote.status, 201);

    const results = await api(`/results/${pollId}`, { ip: '198.51.100.1' });
    assert.equal(results.body.total, 1);
    assert.equal(results.body.options[0].percentage, 100);
  });

  it('відхиляє повторний голос того самого виборця', async () => {
    const { pollId, options } = await seedPoll('Інтеграційний: дублікат', ['Так', 'Ні']);

    const first = await api('/votes', {
      method: 'POST',
      ip: '198.51.100.2',
      body: JSON.stringify({ pollId, optionId: options[0].id }),
    });
    const second = await api('/votes', {
      method: 'POST',
      ip: '198.51.100.2',
      body: JSON.stringify({ pollId, optionId: options[1].id }),
    });

    assert.equal(first.status, 201);
    assert.equal(second.status, 409);

    const results = await api(`/results/${pollId}`);
    assert.equal(results.body.total, 1);
  });

  it('дозволяє голосувати різним виборцям', async () => {
    const { pollId, options } = await seedPoll('Інтеграційний: кілька виборців', [
      'Так',
      'Ні',
    ]);

    for (const ip of ['198.51.100.10', '198.51.100.11', '198.51.100.12']) {
      const response = await api('/votes', {
        method: 'POST',
        ip,
        body: JSON.stringify({ pollId, optionId: options[0].id }),
      });
      assert.equal(response.status, 201);
    }

    const results = await api(`/results/${pollId}`);
    assert.equal(results.body.total, 3);
  });

  it('не дає голосувати за чужий варіант', async () => {
    const poll = await seedPoll('Інтеграційний: власний варіант', ['Так', 'Ні']);
    const other = await seedPoll('Інтеграційний: чужий варіант', ['Синє', 'Зелене']);

    const { status } = await api('/votes', {
      method: 'POST',
      ip: '198.51.100.20',
      body: JSON.stringify({ pollId: poll.pollId, optionId: other.options[0].id }),
    });

    assert.equal(status, 400);
  });

  it('повертає 404 для неіснуючого опитування', async () => {
    const { status } = await api('/votes', {
      method: 'POST',
      body: JSON.stringify({
        pollId: '99999999-9999-4999-8999-999999999999',
        optionId: '88888888-8888-4888-8888-888888888888',
      }),
    });

    assert.equal(status, 404);
  });

  it('повертає 400 на некоректні ідентифікатори', async () => {
    const { status } = await api('/votes', {
      method: 'POST',
      body: JSON.stringify({ pollId: 'не-uuid', optionId: 'теж-не-uuid' }),
    });

    assert.equal(status, 400);
  });

  it('відхиляє голос у завершеному опитуванні', async () => {
    const { pollId, options } = await seedPoll('Інтеграційний: завершене', ['Так', 'Ні']);
    await query('UPDATE polls SET expires_at = now() - interval \'1 hour\' WHERE id = $1', [
      pollId,
    ]);

    const { status } = await api('/votes', {
      method: 'POST',
      ip: '198.51.100.30',
      body: JSON.stringify({ pollId, optionId: options[0].id }),
    });

    assert.equal(status, 409);
  });
});

describe('GET /results/:pollId', () => {
  it('повертає нульові результати для нового опитування', async () => {
    const { pollId } = await seedPoll('Інтеграційний: порожні результати', ['Так', 'Ні']);

    const { status, body } = await api(`/results/${pollId}`);

    assert.equal(status, 200);
    assert.equal(body.total, 0);
    assert.equal(body.options.length, 2);
  });

  it('повертає 404 для неіснуючого опитування', async () => {
    const { status } = await api('/results/99999999-9999-4999-8999-999999999999');
    assert.equal(status, 404);
  });
});
