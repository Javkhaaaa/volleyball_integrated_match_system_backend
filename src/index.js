import http from 'http';
import { env } from './config/env';
import { createApp } from './core/app';
import { createSocketServer } from './core/socket';
import { ensureDatabase, sequelize } from './config/mysql';
import { connectMongo } from './config/mongo';
import { connectRedis } from './config/redis';
import { syncAll } from './models';

async function main() {
  await ensureDatabase();
  await sequelize.authenticate();
  await syncAll({ alter: env.nodeEnv !== 'production' });
  await connectMongo();
  await connectRedis();

  const app = createApp();
  const server = http.createServer(app);
  createSocketServer(server);

  server.listen(env.port, () => {
    console.log(`[server] listening on http://localhost:${env.port}`);
    console.log(`[server] env=${env.nodeEnv} client=${env.clientOrigin}`);
  });
}

main().catch((err) => {
  console.error('Fatal startup error:', err);
  process.exit(1);
});
