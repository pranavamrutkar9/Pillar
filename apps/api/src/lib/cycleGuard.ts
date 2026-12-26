import type { Prisma } from '@prisma/client';

export function createBadRequestError(message: string): Error & { name: 'BadRequestError' } {
  return Object.assign(new Error(message), { name: 'BadRequestError' as const });
}

export async function assertCycleAssignable(
  tx: Prisma.TransactionClient,
  cycleId: string,
  projectId: string
): Promise<{ id: string; projectId: string; status: string }> {
  const rows = await tx.$queryRaw<
    Array<{ id: string; projectId: string; status: string }>
  >`
    SELECT id, "projectId", status::text AS status
    FROM cycles
    WHERE id = ${cycleId}
    FOR SHARE
  `;

  const cycle = rows[0];
  if (!cycle || cycle.projectId !== projectId) {
    throw createBadRequestError('Invalid cycle or cross-project assignment not allowed');
  }

  if (cycle.status === 'COMPLETED' || cycle.status === 'CANCELLED') {
    throw createBadRequestError(
      `Cannot assign issues to a ${cycle.status.toLowerCase()} cycle`
    );
  }

  return cycle;
}
