import { Queue } from 'bullmq'
import { redis, isRedisEnabled } from '../lib/redis.js'

const redisEnabled = isRedisEnabled && !!process.env.REDIS_URL;

// We create separate queues for each domain so they can be processed independently
export const activityQueue = redisEnabled ? new Queue('pillar-activity', { connection: redis as any }) : null;
export const realtimeQueue = redisEnabled ? new Queue('pillar-realtime', { connection: redis as any }) : null;
export const notificationQueue = redisEnabled ? new Queue('pillar-notification', { connection: redis as any }) : null;
export const githubQueue = redisEnabled ? new Queue('pillar-github', { connection: redis as any }) : null;
export const cycleQueue = redisEnabled ? new Queue('pillar-cycle', { connection: redis as any }) : null;
export const contributionQueue = redisEnabled ? new Queue('pillar-contribution', { connection: redis as any }) : null;

const suppressEconnreset = (err: any) => {
  if (err.code === 'ECONNRESET' || err.code === 'ECONNABORTED' || (err.message && (err.message.includes('ECONNRESET') || err.message.includes('ECONNABORTED')))) return;
  console.error('[Queue Error]', err.message);
};

if (activityQueue) activityQueue.on('error', suppressEconnreset);
if (realtimeQueue) realtimeQueue.on('error', suppressEconnreset);
if (notificationQueue) notificationQueue.on('error', suppressEconnreset);
if (githubQueue) githubQueue.on('error', suppressEconnreset);
if (cycleQueue) cycleQueue.on('error', suppressEconnreset);
if (contributionQueue) contributionQueue.on('error', suppressEconnreset);

export async function emit(eventType: string, payload: any): Promise<boolean> {
  if (!redisEnabled) {
    console.log(`[EventBus] Redis disabled, skipping event: ${eventType}`);
    return false;
  }

  const jobOptions = {
    attempts: 3,
    backoff: { type: 'exponential', delay: 1000 },
    removeOnComplete: { age: 3600, count: 500 },
    removeOnFail: { age: 604800 },
  }

  // Fan-out: push the same event data to all queues
  try {
    await Promise.all([
      activityQueue!.add(eventType, payload, jobOptions),
      realtimeQueue!.add(eventType, payload, jobOptions),
      notificationQueue!.add(eventType, payload, jobOptions),
      githubQueue!.add(eventType, payload, jobOptions),
      cycleQueue!.add(eventType, payload, jobOptions),
      contributionQueue!.add(eventType, payload, jobOptions),
    ]);
    console.log(`[EventBus] Emitted event: ${eventType}`);
    return true;
  } catch (error: any) {
    console.error(`[EventBus] Failed to emit event ${eventType}:`, error.message);
    return false;
  }
}
