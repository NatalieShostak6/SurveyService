import { createApp } from './app.js';
import { closePool } from './db.js';
import { closeRedis, connectRedis } from './redis.js';

const PORT = Number(process.env.PORT ?? 3002);

await connectRedis();

const server = createApp().listen(PORT, () => {
  console.log(`[vote-api] слухає порт ${PORT}`);
});

function shutdown(signal) {
  console.log(`[vote-api] отримано ${signal}, завершую роботу`);
  server.close(async () => {
    await closeRedis();
    await closePool();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
