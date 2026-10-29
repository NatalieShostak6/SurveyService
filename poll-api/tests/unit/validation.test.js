import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  isUuid,
  MAX_OPTIONS,
  normalizePollInput,
  parseExpiresAt,
  ValidationError,
} from '../../src/lib/validation.js';

const NOW = new Date('2026-01-01T00:00:00Z');

function validBody(overrides = {}) {
  return { question: 'Улюблена мова?', options: ['Go', 'Python'], ...overrides };
}

describe('normalizePollInput', () => {
  it('приймає коректне опитування', () => {
    const result = normalizePollInput(validBody(), NOW);

    assert.equal(result.question, 'Улюблена мова?');
    assert.deepEqual(result.options, ['Go', 'Python']);
    assert.equal(result.expiresAt, null);
  });

  it('прибирає зайві пробіли в питанні та варіантах', () => {
    const result = normalizePollInput(
      validBody({ question: '  Яка   мова?  ', options: [' Go ', 'Python  '] }),
      NOW,
    );

    assert.equal(result.question, 'Яка мова?');
    assert.deepEqual(result.options, ['Go', 'Python']);
  });

  it('відкидає порожні варіанти перед підрахунком', () => {
    const result = normalizePollInput(
      validBody({ options: ['Go', '   ', 'Python', ''] }),
      NOW,
    );

    assert.deepEqual(result.options, ['Go', 'Python']);
  });

  it('вимагає непорожнє питання', () => {
    assert.throws(
      () => normalizePollInput(validBody({ question: '   ' }), NOW),
      (error) => error instanceof ValidationError && error.field === 'question',
    );
  });

  it('вимагає щонайменше два варіанти', () => {
    assert.throws(
      () => normalizePollInput(validBody({ options: ['Go'] }), NOW),
      (error) => error instanceof ValidationError && error.field === 'options',
    );
  });

  it(`не дозволяє більше ніж ${MAX_OPTIONS} варіантів`, () => {
    const options = Array.from({ length: MAX_OPTIONS + 1 }, (_, i) => `Варіант ${i}`);

    assert.throws(
      () => normalizePollInput(validBody({ options }), NOW),
      ValidationError,
    );
  });

  it('не дозволяє дублікати варіантів без урахування регістру', () => {
    assert.throws(
      () => normalizePollInput(validBody({ options: ['Go', 'go'] }), NOW),
      (error) => error instanceof ValidationError && /повторюється/.test(error.message),
    );
  });

  it('відхиляє занадто довге питання', () => {
    assert.throws(
      () => normalizePollInput(validBody({ question: 'я'.repeat(301) }), NOW),
      ValidationError,
    );
  });

  it('відхиляє не-об’єкт у тілі запиту', () => {
    assert.throws(() => normalizePollInput(null, NOW), ValidationError);
    assert.throws(() => normalizePollInput(['Go'], NOW), ValidationError);
  });

  it('відхиляє варіанти, що не є масивом', () => {
    assert.throws(
      () => normalizePollInput(validBody({ options: 'Go,Python' }), NOW),
      ValidationError,
    );
  });
});

describe('parseExpiresAt', () => {
  it('повертає null, якщо дату не передано', () => {
    assert.equal(parseExpiresAt(undefined, NOW), null);
    assert.equal(parseExpiresAt('', NOW), null);
  });

  it('приймає дату в майбутньому', () => {
    const result = parseExpiresAt('2026-02-01T00:00:00Z', NOW);
    assert.equal(result.toISOString(), '2026-02-01T00:00:00.000Z');
  });

  it('відхиляє дату в минулому', () => {
    assert.throws(() => parseExpiresAt('2025-01-01T00:00:00Z', NOW), ValidationError);
  });

  it('відхиляє дату, що дорівнює поточному моменту', () => {
    assert.throws(() => parseExpiresAt(NOW.toISOString(), NOW), ValidationError);
  });

  it('відхиляє рядок, що не є датою', () => {
    assert.throws(() => parseExpiresAt('колись', NOW), ValidationError);
  });
});

describe('isUuid', () => {
  it('приймає коректний UUID', () => {
    assert.equal(isUuid('11111111-1111-4111-8111-111111111111'), true);
  });

  it('відхиляє сміття', () => {
    assert.equal(isUuid('не-uuid'), false);
    assert.equal(isUuid(''), false);
    assert.equal(isUuid(42), false);
    assert.equal(isUuid(null), false);
  });
});
