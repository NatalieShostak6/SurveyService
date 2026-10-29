/**
 * Ідентифікація виборця без реєстрації.
 *
 * Зберігати сиру IP-адресу не хочеться, тому в базу лягає лише незворотний
 * хеш. Сіль (VOTE_SALT) робить хеш непридатним для перебору IP-адрес ззовні.
 *
 * Хеш прив’язаний до конкретного опитування: один і той самий відвідувач
 * отримує різні хеші для різних опитувань, тож зв’язати його голоси між
 * опитуваннями неможливо.
 */
import { createHash } from 'node:crypto';

/**
 * Обчислює стабільний ідентифікатор виборця.
 * @returns {string} 64 шістнадцяткові символи
 */
export function voterHash({ pollId, ip, userAgent = '', salt = '' }) {
  if (!pollId) throw new Error('voterHash: не передано pollId');
  if (!ip) throw new Error('voterHash: не передано ip');

  return createHash('sha256')
    .update([pollId, ip, userAgent, salt].join('|'))
    .digest('hex');
}

/**
 * Дістає IP-адресу клієнта з урахуванням проксі (nginx перед сервісом).
 * Береться перший елемент X-Forwarded-For — це адреса самого клієнта.
 */
export function clientIp(req) {
  const forwarded = req.headers?.['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim() !== '') {
    return forwarded.split(',')[0].trim();
  }
  return req.socket?.remoteAddress ?? req.ip ?? 'unknown';
}
