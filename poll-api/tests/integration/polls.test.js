/**
 * Інтеграційні тести poll-api.
 *
 * Потребують запущеної PostgreSQL. Локально:
 *   docker compose up -d postgres
 *   DATABASE_URL=postgres://survey:survey@localhost:5432/surveydb npm run test:integration
 */
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import { createApp } from '../../src/app.js';
import { closePool, query } from '../../src/db.js';

let server;
let baseUrl;
const createdPollIds = [];

async function api(path, options = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: { 'content-type': 'application/json', ...options.headers },
  });
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null };
}

before(async () => {
  await query('SELECT 1');

  server = createApp().listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (createdPollIds.length > 0) {
    await query('DELETE FROM polls WHERE id = ANY($1::uuid[])', [createdPollIds]);
  }
  await new Promise((resolve) => server.close(resolve));
  await closePool();
});

describe('POST /polls', () => {
  it('створює опитування і повертає його варіанти по порядку', async () => {
    const { status, body } = await api('/polls', {
      method: 'POST',
      body: JSON.stringify({
        question: 'Інтеграційний тест: улюблений редактор?',
        options: ['VS Code', 'Neovim', 'JetBrains'],
      }),
    });
    createdPollIds.push(body?.id);

    assert.equal(status, 201);
    assert.ok(body.id);
    assert.deepEqual(
      body.options.map((option) => option.text),
      ['VS Code', 'Neovim', 'JetBrains'],
    );
  });

  it('повертає 400 на опитування з одним варіантом', async () => {
    const { status, body } = await api('/polls', {
      method: 'POST',
      body: JSON.stringify({ question: 'Один варіант?', options: ['Так'] }),
    });

    assert.equal(status, 400);
    assert.equal(body.field, 'options');
  });
});

describe('GET /polls/:id', () => {
  it('повертає раніше створене опитування', async () => {
    const created = await api('/polls', {
      method: 'POST',
      body: JSON.stringify({
        question: 'Інтеграційний тест: читання',
        options: ['Так', 'Ні'],
      }),
    });
    createdPollIds.push(created.body.id);

    const { status, body } = await api(`/polls/${created.body.id}`);

    assert.equal(status, 200);
    assert.equal(body.question, 'Інтеграційний тест: читання');
    assert.equal(body.options.length, 2);
  });

  it('повертає 404 для неіснуючого опитування', async () => {
    const { status } = await api('/polls/99999999-9999-4999-8999-999999999999');
    assert.equal(status, 404);
  });

  it('повертає 400 для некоректного ідентифікатора', async () => {
    const { status } = await api('/polls/не-uuid');
    assert.equal(status, 400);
  });
});

describe('DELETE /polls/:id', () => {
  it('видаляє опитування разом з варіантами', async () => {
    const created = await api('/polls', {
      method: 'POST',
      body: JSON.stringify({
        question: 'Інтеграційний тест: видалення',
        options: ['Так', 'Ні'],
      }),
    });

    const deleted = await api(`/polls/${created.body.id}`, { method: 'DELETE' });
    assert.equal(deleted.status, 204);

    const { rows } = await query('SELECT count(*)::int AS n FROM options WHERE poll_id = $1', [
      created.body.id,
    ]);
    assert.equal(rows[0].n, 0);
  });
});

describe('GET /health', () => {
  it('повідомляє про доступність бази', async () => {
    const { status, body } = await api('/health');

    assert.equal(status, 200);
    assert.equal(body.status, 'ok');
  });
});
