import crypto from 'node:crypto';
import { OnboardingJobKind } from '@prisma/client';
import {
  claimDueJob,
  ClaimedOnboardingJob,
  markFailedTerminal,
  releaseForRetry,
  sweepExpiredExhaustedJobs,
} from './generationQueue.js';
import { finalizeJob, FinalizeJobResult, GenerationResultPayload } from './finalize.js';
import { runRetention } from '../retention.js';
import { runDueReadinessCheck } from '../readinessScheduler.js';

export type OnboardingJobHandler = (
  job: ClaimedOnboardingJob
) => Promise<GenerationResultPayload>;

export interface PollerTickResult {
  ran: boolean;
  skipped?: boolean;
  swept?: number;
  jobId?: string;
  finalized?: boolean;
  reason?: string;
  error?: string;
  retried?: boolean;
  terminal?: boolean;
}

const DEFAULT_INTERVAL_MS = 30_000;
const RETENTION_INTERVAL_MS = 24 * 60 * 60 * 1000;
const READINESS_CHECK_INTERVAL_MS = 60 * 60 * 1000;

const handlers = new Map<OnboardingJobKind, OnboardingJobHandler>();
const defaultInstanceId = `poller_${process.pid}_${crypto.randomBytes(4).toString('hex')}`;

let pollTimer: NodeJS.Timeout | null = null;
let tickInFlight = false;
let started = false;
let sigtermRegistered = false;
let lastRetentionRunAt: number | null = null;
let lastReadinessCheckAt: number | null = null;

async function maybeRunDueReadinessCheck(): Promise<void> {
  const nowMs = Date.now();
  if (
    lastReadinessCheckAt !== null &&
    nowMs - lastReadinessCheckAt < READINESS_CHECK_INTERVAL_MS
  ) {
    return;
  }
  lastReadinessCheckAt = nowMs;
  try {
    const res = await runDueReadinessCheck();
    if (res.enqueued > 0) {
      console.log('[ReadinessScheduler]', JSON.stringify(res));
    }
  } catch (err) {
    console.error('[ReadinessScheduler] Error (non-fatal):', err);
  }
}

async function maybeRunRetention(): Promise<void> {
  const nowMs = Date.now();
  if (lastRetentionRunAt !== null && nowMs - lastRetentionRunAt < RETENTION_INTERVAL_MS) {
    return;
  }
  lastRetentionRunAt = nowMs;
  try {
    const res = await runRetention(new Date(nowMs));
    if (
      res.explorationEventsDeleted > 0 ||
      res.archivedBriefsDeleted > 0 ||
      res.archivedReportsDeleted > 0 ||
      res.oldJobsDeleted > 0
    ) {
      console.log('[OnboardingRetention]', JSON.stringify(res));
    }
  } catch (err) {
    console.error('[OnboardingRetention] Error (non-fatal):', err);
  }
}

/**
 * Register a handler for a job kind. Phase 2a registers no handlers in production code.
 */
export function registerHandler(
  kind: OnboardingJobKind,
  handler: OnboardingJobHandler
): void {
  handlers.set(kind, handler);
}

export function unregisterHandler(kind: OnboardingJobKind): void {
  handlers.delete(kind);
}

export function clearHandlers(): void {
  handlers.clear();
}

export function getRegisteredKinds(): OnboardingJobKind[] {
  return Array.from(handlers.keys());
}

/**
 * Runs at most one job per tick and never overlaps itself within this process.
 */
export async function runPollerTick(
  instanceId: string = defaultInstanceId
): Promise<PollerTickResult> {
  if (tickInFlight) {
    return { ran: false, skipped: true, reason: 'tick_in_flight' };
  }

  const registeredKinds = getRegisteredKinds();
  if (registeredKinds.length === 0) {
    return { ran: false, skipped: true, reason: 'no_handlers_registered' };
  }

  tickInFlight = true;
  try {
    await maybeRunRetention();
    await maybeRunDueReadinessCheck();
    const swept = await sweepExpiredExhaustedJobs(registeredKinds);
    const job = await claimDueJob(instanceId, registeredKinds);
    if (!job) {
      return { ran: false, swept, reason: 'no_due_jobs' };
    }

    const handler = handlers.get(job.kind);
    if (!handler) {
      await releaseForRetry(
        job.id,
        job.leaseOwner,
        job.attemptCount,
        `No handler registered for job kind ${job.kind}`
      );
      return { ran: true, jobId: job.id, finalized: false, reason: 'no_handler' };
    }

    try {
      const payload = await handler(job);
      const result: FinalizeJobResult = await finalizeJob(job, payload);
      return {
        ran: true,
        jobId: job.id,
        finalized: result.finalized,
        reason: result.reason,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (job.attemptCount >= job.maxAttempts) {
        await markFailedTerminal(job, err);
        return {
          ran: true,
          jobId: job.id,
          finalized: false,
          terminal: true,
          error: msg,
        };
      }

      await releaseForRetry(job.id, job.leaseOwner, job.attemptCount, err);
      return {
        ran: true,
        jobId: job.id,
        finalized: false,
        retried: true,
        error: msg,
      };
    }
  } finally {
    tickInFlight = false;
  }
}

export function stopPoller(): void {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
  started = false;
}

export function startPoller(intervalMs: number = DEFAULT_INTERVAL_MS): void {
  if (started) return;
  started = true;

  // Run once immediately at startup (non-blocking)
  setImmediate(() => {
    void runPollerTick().catch((err) => {
      console.error('[OnboardingPoller] Startup tick error:', err);
    });
  });

  pollTimer = setInterval(() => {
    void runPollerTick().catch((err) => {
      console.error('[OnboardingPoller] Interval tick error:', err);
    });
  }, intervalMs);

  // Never block graceful process exit on timer alone
  pollTimer.unref?.();

  if (!sigtermRegistered) {
    sigtermRegistered = true;
    process.once('SIGTERM', () => {
      console.log('[OnboardingPoller] Received SIGTERM, stopping poller.');
      stopPoller();
    });
  }
}
