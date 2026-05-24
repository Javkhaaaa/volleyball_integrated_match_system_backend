import { createClient } from 'redis';
import { env } from './env';

export const redisClient = createClient({ url: env.redisUrl });
redisClient.on('error', (err) => {
  console.error('[redis] error:', err.message);
});

let connected = false;
export async function connectRedis() {
  if (connected) return redisClient;
  await redisClient.connect();
  connected = true;
  return redisClient;
}
