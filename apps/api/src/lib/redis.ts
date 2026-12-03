import { Redis } from 'ioredis'
import { env } from '../config/env.js'

export const isRedisEnabled =
  env.DISABLE_REDIS !== 'true' && env.DISABLE_WORKER !== 'true'

export const redis: Redis | null = isRedisEnabled
  ? new Redis(env.REDIS_URL, {
      maxRetriesPerRequest: null,
      tls: env.REDIS_URL.startsWith('rediss://') ? {} : undefined,
    })
  : null

if (redis) {
  redis.on('error', (err: any) => {
    // Suppress ECONNRESET and ECONNABORTED spam from ioredis
    if (err.code === 'ECONNRESET' || err.code === 'ECONNABORTED' || (err.message && (err.message.includes('ECONNRESET') || err.message.includes('ECONNABORTED')))) return;
    console.warn('[Redis Socket Error]', err.message);
  });
} else {
  console.log('[Redis] Paused/disabled via env (DISABLE_REDIS or DISABLE_WORKER); skipping connection.');
}
