import { Worker } from 'bullmq'
import { redis } from '../lib/redis.js'
import { DEFAULT_WORKER_OPTIONS } from '../lib/workerOptions.js'
import { Emitter } from '@socket.io/redis-emitter'

const io = new Emitter(redis as any);

export const realtimeWorker = new Worker('pillar-realtime', async (job) => {
  const eventType = job.name
  const payload = job.data

  console.log(`[RealtimeWorker] Broadcasting ${eventType} to Socket.io`)
  
  if (payload.projectId) {
    const roomName = `project:${payload.projectId}`
    io.to(roomName).emit(eventType, payload)
  }
}, { connection: redis as any, ...DEFAULT_WORKER_OPTIONS })

realtimeWorker.on('error', (err: any) => {
  if (err.code === 'ECONNRESET' || err.code === 'ECONNABORTED' || (err.message && (err.message.includes('ECONNRESET') || err.message.includes('ECONNABORTED')))) return;
  console.error('[RealtimeWorker Error]', err);
});
