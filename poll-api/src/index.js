import { createApp } from './app.js';
import { closePool } from './db.js';

const PORT = Number(process.env.PORT ?? 3001);

const server = createApp().listen(PORT, () => {
  console.log(`[poll-api] слухає порт ${PORT}`);
});

function shutdown(signal) {
  console.log(`[poll-api] отримано ${signal}, завершую роботу`);
  server.close(async () => {
    await closePool();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
