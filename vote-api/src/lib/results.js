/**
 * Підрахунок результатів опитування.
 *
 * Відсотки розподіляються методом найбільшого залишку (Hare quota):
 * наївне округлення кожної частки окремо дає суму 99 % або 101 %, що на
 * екрані виглядає як помилка. Тут сума завжди рівно 100 % (або 0 % за
 * відсутності голосів).
 */

/**
 * @param {Array<{id: string, text: string}>} options варіанти в потрібному порядку
 * @param {Map<string, number>|Record<string, number>} counts кількість голосів за id варіанта
 */
export function buildResults(options, counts) {
  const get = (id) => {
    const value = counts instanceof Map ? counts.get(id) : counts?.[id];
    return Number.isFinite(value) && value > 0 ? Math.trunc(value) : 0;
  };

  const rows = options.map((option) => ({
    id: option.id,
    text: option.text,
    votes: get(option.id),
  }));

  const total = rows.reduce((sum, row) => sum + row.votes, 0);

  if (total === 0) {
    return { total: 0, options: rows.map((row) => ({ ...row, percentage: 0 })) };
  }

  // Рахунок ведеться в цілих числах: votes * 100 = floor * total + remainder.
  // Дробові частки тут не з’являються взагалі, тому рівні залишки лишаються
  // рівними, а не розходяться через похибку double (1/6 і 4/6 дають однаковий
  // залишок математично, але різний — при діленні з рухомою комою).
  const scaled = rows.map((row) => row.votes * 100);
  const floors = scaled.map((value) => Math.floor(value / total));
  const remainders = scaled.map((value) => value % total);

  let remainder = 100 - floors.reduce((sum, value) => sum + value, 0);

  // Залишок роздаємо тим варіантам, у яких найбільший залишок від ділення;
  // при рівних залишках виграє варіант, що йде раніше в списку.
  const order = remainders
    .map((value, index) => ({ index, value }))
    .sort((a, b) => b.value - a.value || a.index - b.index);

  const percentages = [...floors];
  for (const { index } of order) {
    if (remainder <= 0) break;
    percentages[index] += 1;
    remainder -= 1;
  }

  return {
    total,
    options: rows.map((row, index) => ({ ...row, percentage: percentages[index] })),
  };
}

/** Чи вже завершилось опитування. */
export function isExpired(poll, now = new Date()) {
  if (!poll?.expires_at) return false;
  return new Date(poll.expires_at).getTime() <= now.getTime();
}

// Навмисне порушення для демонстрації блокування PR (лабораторна №2, пункт 6)
const unusedVariable = 'це порушує правило no-unused-vars';
export function brokenHelper(value) {
  if (value == null) {
    return 'правило eqeqeq вимагає ===';
  }
  return value;
}
