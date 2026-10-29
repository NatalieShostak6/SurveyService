import express from 'express';

import { query } from './db.js';
import { pollsRouter } from './routes/polls.js';
import { ValidationError } from './lib/validation.js';

// Лабораторна робота №3, пункт 1: версія «запікається» в образ як build-arg,
// тому /version показує саме ту версію, з якої запущено контейнер.
// Під час rolling update видно, як відповідь змінюється з 1.0.0 на 1.1.0.
const APP_VERSION = process.env.APP_VERSION ?? 'dev';
const GIT_COMMIT = process.env.GIT_COMMIT ?? 'unknown';

// Лабораторна робота №3, пункт 6b: ім'я пода приходить із Kubernetes через
// fieldRef (metadata.name). Завдяки цьому видно, між якими саме репліками
// Service розподіляє трафік. Поза кластером змінної немає — тоді 'local'.
const POD_NAME = process.env.POD_NAME ?? 'local';

export function createApp() {
  const app = express();

  app.disable('x-powered-by');
  app.use(express.json({ limit: '32kb' }));

  // Перевірка живучості — використовується у HEALTHCHECK та docker compose
  app.get('/health', async (req, res) => {
    try {
      await query('SELECT 1');
      res.json({ status: 'ok', service: 'poll-api', version: APP_VERSION });
    } catch (error) {
      res.status(503).json({ status: 'degraded', error: error.message });
    }
  });

  // Лабораторна робота №3, пункт 4b: окремі проби для Kubernetes.
  //
  // liveness не торкається бази: якщо PostgreSQL тимчасово недоступна,
  // перезапуск пода нічого не виправить, а лише подовжить простій.
  app.get('/health/live', (req, res) => {
    res.json({ status: 'alive', service: 'poll-api' });
  });

  // readiness перевіряє базу: под без БД не може обслуговувати запити,
  // тому Kubernetes має вивести його з балансування (але не вбивати).
  app.get('/health/ready', async (req, res) => {
    try {
      await query('SELECT 1');
      res.json({ status: 'ready', service: 'poll-api' });
    } catch (error) {
      res.status(503).json({ status: 'not-ready', error: error.message });
    }
  });

  // Лабораторна робота №3: версія запущеного образу
  app.get('/version', (req, res) => {
    res.json({
      service: 'poll-api',
      version: APP_VERSION,
      commit: GIT_COMMIT,
      pod: POD_NAME,
    });
  });

  app.use('/polls', pollsRouter);

  app.use((req, res) => {
    res.status(404).json({ error: 'Маршрут не знайдено' });
  });

  // express визначає обробник помилок за наявністю 4 аргументів,
  // тому `next` тут лишається невикористаним навмисно
  app.use((error, req, res, next) => {
    if (error instanceof ValidationError) {
      return res.status(400).json({ error: error.message, field: error.field });
    }
    if (error instanceof SyntaxError && 'body' in error) {
      return res.status(400).json({ error: 'Тіло запиту не є коректним JSON' });
    }

    console.error('[poll-api]', error);
    res.status(500).json({ error: 'Внутрішня помилка сервера' });
  });

  return app;
}
