import { OnboardingJobKind, OnboardingJobStatus } from '@prisma/client';
import { prisma } from '../../apps/api/src/db/client.js';
import { claimDueJob } from '../../apps/api/src/services/onboarding/dispatch/generationQueue.js';
import { finalizeJob } from '../../apps/api/src/services/onboarding/dispatch/finalize.js';
import { generateDay0Brief } from '../../apps/api/src/services/onboarding/generateDay0Brief.js';
import { generateDay7Readiness } from '../../apps/api/src/services/onboarding/generateDay7Readiness.js';
import { runDueReadinessCheck } from '../../apps/api/src/services/onboarding/readinessScheduler.js';

const dbUrl = process.env.DATABASE_URL || '';
const dbHost = dbUrl ? new URL(dbUrl).hostname : '';
if (!dbUrl || dbHost.includes('ep-wild-pine-ati5ind9')) {
  throw new Error(`ABORT: run-onboarding-tick refuses prod DB host: ${dbHost || 'empty'}`);
}

const [, , action, projectId] = process.argv;
if (!action || !projectId) {
  throw new Error('Usage: tsx run-onboarding-tick.ts <day0|day7> <projectId>');
}

async function claimProjectJob(targetProjectId: string, kind: OnboardingJobKind) {
  const leaseOwner = `e2e-tick-${process.pid}-${Date.now()}`;
  const rows = await prisma.$queryRaw<Array<{ id: string }>>`
    WITH target AS (
      SELECT "id"
      FROM "onboarding_generation_jobs"
      WHERE "projectId" = ${targetProjectId}
        AND "kind" = CAST(${kind} AS "OnboardingJobKind")
        AND "status" IN ('PENDING', 'FAILED')
        AND "attemptCount" < "maxAttempts"
      ORDER BY "createdAt" ASC
      LIMIT 1
      FOR UPDATE SKIP LOCKED
    )
    UPDATE "onboarding_generation_jobs" AS j
    SET
      "status" = 'CLAIMED',
      "leaseOwner" = ${leaseOwner},
      "leaseExpiresAt" = NOW() + INTERVAL '120 seconds',
      "attemptCount" = j."attemptCount" + 1,
      "updatedAt" = NOW()
    FROM target
    WHERE j."id" = target."id"
    RETURNING j."id"
  `;
  if (rows.length === 0) return null;
  return prisma.onboardingGenerationJob.findUnique({ where: { id: rows[0].id } });
}

async function main() {
  if (action === 'day0') {
    const job = await claimProjectJob(projectId, OnboardingJobKind.DAY0_BRIEF);
    if (!job || !job.leaseOwner) {
      console.log(JSON.stringify({ action, projectId, claimed: false }));
      return;
    }
    const payload = await generateDay0Brief(job);
    const fin = await finalizeJob(
      { ...job, leaseOwner: job.leaseOwner },
      payload
    );
    console.log(JSON.stringify({ action, projectId, claimed: true, jobId: job.id, fin }));
    return;
  }

  if (action === 'day7') {
    const scheduled = await runDueReadinessCheck({ projectId });
    const job = await claimProjectJob(projectId, OnboardingJobKind.DAY7_READINESS);
    if (!job || !job.leaseOwner) {
      console.log(JSON.stringify({ action, projectId, scheduled, claimed: false }));
      return;
    }
    const payload = await generateDay7Readiness(job);
    const fin = await finalizeJob(
      { ...job, leaseOwner: job.leaseOwner },
      payload
    );
    console.log(JSON.stringify({ action, projectId, scheduled, claimed: true, jobId: job.id, fin }));
    return;
  }

  // Keep reference to claimDueJob/OnboardingJobStatus clean if needed
  void claimDueJob;
  void OnboardingJobStatus;
  throw new Error(`Unknown action: ${action}`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
