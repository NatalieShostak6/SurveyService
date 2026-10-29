import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { buildResults, isExpired } from '../../src/lib/results.js';

const OPTIONS = [
  { id: 'a', text: 'GitHub Actions' },
  { id: 'b', text: 'GitLab CI' },
  { id: 'c', text: 'Jenkins' },
];

const sum = (result) => result.options.reduce((acc, row) => acc + row.percentage, 0);

describe('buildResults', () => {
  it('повертає нулі, коли голосів немає', () => {
    const result = buildResults(OPTIONS, new Map());

    assert.equal(result.total, 0);
    assert.deepEqual(
      result.options.map((row) => row.percentage),
      [0, 0, 0],
    );
  });

  it('рахує загальну кількість голосів', () => {
    const result = buildResults(OPTIONS, new Map([['a', 3], ['b', 1]]));
    assert.equal(result.total, 4);
  });

  it('рахує прості відсотки', () => {
    const result = buildResults(OPTIONS, new Map([['a', 1], ['b', 1], ['c', 2]]));

    assert.deepEqual(
      result.options.map((row) => row.percentage),
      [25, 25, 50],
    );
  });

  it('розподіляє залишок так, щоб сума була рівно 100', () => {
    // 1/3 кожному — наївне округлення дало б 33+33+33 = 99
    const result = buildResults(OPTIONS, new Map([['a', 1], ['b', 1], ['c', 1]]));

    assert.equal(sum(result), 100);
  });

  it('тримає суму 100 на незручних дробах', () => {
    const result = buildResults(OPTIONS, new Map([['a', 1], ['b', 1], ['c', 4]]));

    assert.equal(sum(result), 100);
    assert.deepEqual(
      result.options.map((row) => row.percentage),
      [17, 17, 66],
    );
  });

  it('віддає 100 % єдиному варіанту з голосами', () => {
    const result = buildResults(OPTIONS, new Map([['b', 7]]));

    assert.deepEqual(
      result.options.map((row) => row.percentage),
      [0, 100, 0],
    );
  });

  it('зберігає порядок і підписи варіантів', () => {
    const result = buildResults(OPTIONS, new Map([['a', 1], ['b', 1]]));

    assert.deepEqual(
      result.options.map((row) => row.text),
      ['GitHub Actions', 'GitLab CI', 'Jenkins'],
    );
  });

  it('приймає звичайний об’єкт замість Map', () => {
    const result = buildResults(OPTIONS, { a: 2, b: 2 });
    assert.equal(result.total, 4);
  });

  it('ігнорує від’ємні та нечислові значення', () => {
    const result = buildResults(OPTIONS, new Map([['a', -5], ['b', 'багато'], ['c', 2]]));

    assert.equal(result.total, 2);
    assert.equal(result.options[2].percentage, 100);
  });
});

describe('isExpired', () => {
  const NOW = new Date('2026-06-01T12:00:00Z');

  it('безстрокове опитування ніколи не завершене', () => {
    assert.equal(isExpired({ expires_at: null }, NOW), false);
  });

  it('дата в майбутньому — опитування активне', () => {
    assert.equal(isExpired({ expires_at: '2026-06-02T00:00:00Z' }, NOW), false);
  });

  it('дата в минулому — опитування завершене', () => {
    assert.equal(isExpired({ expires_at: '2026-05-31T00:00:00Z' }, NOW), true);
  });

  it('момент рівно на межі вважається завершенням', () => {
    assert.equal(isExpired({ expires_at: NOW.toISOString() }, NOW), true);
  });
});
