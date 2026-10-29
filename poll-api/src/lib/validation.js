/**
 * Чиста логіка валідації вхідних даних.
 *
 * Навмисно не залежить ні від express, ні від бази — завдяки цьому
 * покривається юніт-тестами, які виконуються без жодної інфраструктури
 * (важливо для CI у лабораторній роботі №2).
 */

export const MIN_OPTIONS = 2;
export const MAX_OPTIONS = 10;
export const MAX_QUESTION_LENGTH = 300;
export const MAX_OPTION_LENGTH = 120;

export class ValidationError extends Error {
  constructor(message, field) {
    super(message);
    this.name = 'ValidationError';
    this.field = field;
  }
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Чи є рядок коректним UUID. */
export function isUuid(value) {
  return typeof value === 'string' && UUID_RE.test(value);
}

/** Прибирає зайві пробіли всередині та по краях рядка. */
function squish(value) {
  return String(value).replace(/\s+/g, ' ').trim();
}

/**
 * Перевіряє та нормалізує дату завершення опитування.
 * @returns {Date|null}
 */
export function parseExpiresAt(raw, now = new Date()) {
  if (raw === undefined || raw === null || raw === '') return null;

  const date = raw instanceof Date ? raw : new Date(raw);
  if (Number.isNaN(date.getTime())) {
    throw new ValidationError('Некоректний формат дати завершення', 'expiresAt');
  }
  if (date.getTime() <= now.getTime()) {
    throw new ValidationError('Дата завершення має бути в майбутньому', 'expiresAt');
  }
  return date;
}

/**
 * Нормалізує тіло запиту на створення опитування.
 * @returns {{question: string, options: string[], expiresAt: Date|null}}
 */
export function normalizePollInput(body, now = new Date()) {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    throw new ValidationError('Очікується JSON-об’єкт', 'body');
  }

  const question = squish(body.question ?? '');
  if (question.length === 0) {
    throw new ValidationError('Питання не може бути порожнім', 'question');
  }
  if (question.length > MAX_QUESTION_LENGTH) {
    throw new ValidationError(
      `Питання довше за ${MAX_QUESTION_LENGTH} символів`,
      'question',
    );
  }

  if (!Array.isArray(body.options)) {
    throw new ValidationError('Варіанти мають бути масивом', 'options');
  }

  const options = body.options
    .filter((item) => typeof item === 'string')
    .map(squish)
    .filter((item) => item.length > 0);

  if (options.length < MIN_OPTIONS) {
    throw new ValidationError(
      `Потрібно щонайменше ${MIN_OPTIONS} непорожні варіанти`,
      'options',
    );
  }
  if (options.length > MAX_OPTIONS) {
    throw new ValidationError(
      `Дозволено не більше ${MAX_OPTIONS} варіантів`,
      'options',
    );
  }

  const tooLong = options.find((item) => item.length > MAX_OPTION_LENGTH);
  if (tooLong) {
    throw new ValidationError(
      `Варіант довший за ${MAX_OPTION_LENGTH} символів`,
      'options',
    );
  }

  const seen = new Set();
  for (const option of options) {
    const key = option.toLocaleLowerCase('uk');
    if (seen.has(key)) {
      throw new ValidationError(`Варіант «${option}» повторюється`, 'options');
    }
    seen.add(key);
  }

  return { question, options, expiresAt: parseExpiresAt(body.expiresAt, now) };
}
