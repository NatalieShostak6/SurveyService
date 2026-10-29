import express from 'express';

import { query } from './db.js';
import { isRedisAvailable } from './redis.js';
import { resultsRouter, votesRouter } from './routes/votes.js';

// Лабораторна робота №3, пункт 1: версія «запікається» в образ як build-arg.
const APP_VERSION = process.env.APP_VERSION ?? 'dev';
const GIT_COMMIT = process.env.GIT_COMMIT ?? 'unknown';

// Лабораторна робота №3, пункт 6b: ім'я пода з Kubernetes (fieldRef) —
// показує, між якими репліками Service розподіляє трафік.
const POD_NAME = process.env.POD_NAME ?? 'local';

export function createApp() {
  const app = express();

  app.disable('x-powered-by');
  // nginx стоїть перед сервісом — довіряємо X-Forwarded-For від нього
  app.set('trust proxy', true);
  app.use(express.json({ limit: '8kb' }));

  app.get('/health', async (req, res) => {
    try {
      await query('SELECT 1');
      res.json({
        status: 'ok',
        service: 'vote-api',
        version: APP_VERSION,
        redis: isRedisAvailable() ? 'connected' : 'unavailable',
      });
    } catch (error) {
      res.status(503).json({ status: 'degraded', error: error.message });
    }
  });

  // Лабораторна робота №3, пункт 4b: окремі проби для Kubernetes.
  // liveness не торкається зовнішніх залежностей — перезапуск пода
  // не відновить ні базу, ні Redis.
  app.get('/health/live', (req, res) => {
    res.json({ status: 'alive', service: 'vote-api' });
  });

  // readiness вимагає лише базу: без Redis сервіс працює коректно
  // (унікальний індекс у БД усе одно не дасть проголосувати двічі),
  // тому його відсутність не причина виводити под з балансування.
  app.get('/health/ready', async (req, res) => {
    try {
      await query('SELECT 1');
      res.json({
        status: 'ready',
        service: 'vote-api',
        redis: isRedisAvailable() ? 'connected' : 'unavailable',
      });
    } catch (error) {
      res.status(503).json({ status: 'not-ready', error: error.message });
    }
  });

  // Лабораторна робота №3: версія запущеного образу
  app.get('/version', (req, res) => {
    res.json({
      service: 'vote-api',
      version: APP_VERSION,
      commit: GIT_COMMIT,
      pod: POD_NAME,
    });
  });

  app.use('/votes', votesRouter);
  app.use('/results', resultsRouter);

  app.use((req, res) => {
    res.status(404).json({ error: 'Маршрут не знайдено' });
  });

  // express визначає обробник помилок за наявністю 4 аргументів,
  // тому `next` тут лишається невикористаним навмисно
  app.use((error, req, res, next) => {
    if (error instanceof SyntaxError && 'body' in error) {
      return res.status(400).json({ error: 'Тіло запиту не є коректним JSON' });
    }

    console.error('[vote-api]', error);
    res.status(500).json({ error: 'Внутрішня помилка сервера' });
  });

  return app;
}
