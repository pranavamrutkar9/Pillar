import 'dotenv/config';
import { isRedisEnabled } from './lib/redis.js';

if (!isRedisEnabled) {
  console.log('[Worker] Redis/workers disabled via env; exiting.');
  process.exit(0);
}

await import('./workers/index.js');

console.log('BullMQ Background Worker Process Started');
