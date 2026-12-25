import type { Prisma } from '@prisma/client';

export async function lockProjectRow(
  tx: Prisma.TransactionClient,
  projectId: string
): Promise<void> {
  await tx.$queryRaw`SELECT id FROM projects WHERE id = ${projectId} FOR UPDATE`;
}
