import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { clientIp, voterHash } from '../../src/lib/voter.js';

const BASE = {
  pollId: '11111111-1111-4111-8111-111111111111',
  ip: '203.0.113.10',
  userAgent: 'Mozilla/5.0',
  salt: 'test-salt',
};

describe('voterHash', () => {
  it('детермінований для однакових вхідних даних', () => {
    assert.equal(voterHash(BASE), voterHash({ ...BASE }));
  });

  it('повертає 64 шістнадцяткові символи', () => {
    assert.match(voterHash(BASE), /^[0-9a-f]{64}$/);
  });

  it('не містить сирої IP-адреси', () => {
    assert.ok(!voterHash(BASE).includes('203.0.113.10'));
  });

  it('різний для різних IP', () => {
    assert.notEqual(voterHash(BASE), voterHash({ ...BASE, ip: '203.0.113.11' }));
  });

  it('різний для різних опитувань — голоси не зв’язати між собою', () => {
    const other = { ...BASE, pollId: '22222222-2222-4222-8222-222222222222' };
    assert.notEqual(voterHash(BASE), voterHash(other));
  });

  it('різний для різних солей', () => {
    assert.notEqual(voterHash(BASE), voterHash({ ...BASE, salt: 'other-salt' }));
  });

  it('вимагає pollId та ip', () => {
    assert.throws(() => voterHash({ ...BASE, pollId: undefined }), /pollId/);
    assert.throws(() => voterHash({ ...BASE, ip: '' }), /ip/);
  });
});

describe('clientIp', () => {
  it('бере першу адресу з X-Forwarded-For', () => {
    const req = {
      headers: { 'x-forwarded-for': '203.0.113.5, 10.0.0.1' },
      socket: { remoteAddress: '10.0.0.1' },
    };

    assert.equal(clientIp(req), '203.0.113.5');
  });

  it('повертається до адреси сокета без заголовка', () => {
    const req = { headers: {}, socket: { remoteAddress: '192.0.2.7' } };
    assert.equal(clientIp(req), '192.0.2.7');
  });

  it('ігнорує порожній заголовок', () => {
    const req = {
      headers: { 'x-forwarded-for': '   ' },
      socket: { remoteAddress: '192.0.2.7' },
    };

    assert.equal(clientIp(req), '192.0.2.7');
  });

  it('повертає unknown, коли адреси немає взагалі', () => {
    assert.equal(clientIp({ headers: {}, socket: {} }), 'unknown');
  });
});
