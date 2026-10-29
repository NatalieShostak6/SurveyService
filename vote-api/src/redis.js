/**
 * Клієнт Redis.
 *
 * Redis тут — прискорювач, а не джерело істини: він тримає позначку «цей
 * виборець уже голосував» і короткий кеш результатів. Якщо Redis недоступний,
 * сервіс продовжує працювати на самій лише PostgreSQL (унікальний індекс усе
 * одно не дасть проголосувати двічі) — просто повільніше.
 */
import { createClient } from 'redis';

const client = createClient({
  url: process.env.REDIS_URL ?? 'redis://localhost:6379',
});

let available = false;

client.on('error', (error) => {
  if (available) {
    console.error('[vote-api] Redis недоступний:', error.message);
  }
  available = false;
});

client.on('ready', () => {
  available = true;
  console.log('[vote-api] Redis підключено');
});

export async function connectRedis() {
  try {
    await client.connect();
  } catch (error) {
    console.error('[vote-api] не вдалося підключитись до Redis:', error.message);
  }
}

export function isRedisAvailable() {
  return available;
}

/**
 * Намагається зайняти позначку голосування.
 * @returns {Promise<boolean>} false, якщо позначка вже існує (голос повторний)
 */
export async function claimVote(pollId, hash, ttlSeconds) {
  if (!available) return true;
  try {
    const result = await client.set(`vote:${pollId}:${hash}`, '1', {
      NX: true,
      EX: ttlSeconds,
    });
    return result === 'OK';
  } catch {
    return true;
  }
}

/** Знімає позначку — потрібно, якщо запис у БД зрештою не вдався. */
export async function releaseVote(pollId, hash) {
  if (!available) return;
  try {
    await client.del(`vote:${pollId}:${hash}`);
  } catch {
    /* кеш не критичний */
  }
}

export async function getCachedResults(pollId) {
  if (!available) return null;
  try {
    const raw = await client.get(`results:${pollId}`);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export async function setCachedResults(pollId, payload, ttlSeconds) {
  if (!available) return;
  try {
    await client.set(`results:${pollId}`, JSON.stringify(payload), {
      EX: ttlSeconds,
    });
  } catch {
    /* кеш не критичний */
  }
}

export async function invalidateResults(pollId) {
  if (!available) return;
  try {
    await client.del(`results:${pollId}`);
  } catch {
    /* кеш не критичний */
  }
}

export async function closeRedis() {
  if (client.isOpen) await client.quit();
}
