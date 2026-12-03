import 'dotenv/config';
import { PrismaClient, RfcStatus, RfcVoteType } from '@prisma/client';

const prisma = new PrismaClient();

interface SampleRfcInput {
  title: string;
  summary: string;
  status: RfcStatus;
  sections: Array<{ title: string; content: string }>;
  tasks: string[];
  voteTypes: RfcVoteType[];
}

const SAMPLE_RFCS: SampleRfcInput[] = [
  {
    title: 'Multi-Workspace Support & Tenant Isolation',
    summary:
      'Enable multiple workspaces per user with isolated projects, members, and permission boundaries.',
    status: 'IN_REVIEW',
    sections: [
      {
        title: 'Context',
        content:
          'Pillar currently scopes most sessions to a single active workspace. Teams working across client engagements and internal initiatives need clean workspace switching with strict tenant data isolation.',
      },
      {
        title: 'Decision Drivers',
        content:
          '- Support personal and organizational workspaces under one account\n- Enforce workspace-level RBAC and membership isolation across all queries\n- Keep navigation and workspace switching instantaneous',
      },
      {
        title: 'Considered Options',
        content:
          'Option A (Current): Single implicit workspace per user session — simple, but blocks multi-org workflows.\nOption B (Recommended): Explicit workspace-scoped routing (/workspaces/[workspaceId]) with WorkspaceMember role resolution on every API call.',
      },
      {
        title: 'Consequences',
        content:
          'Users can create and switch between independent workspaces. All API routes and search queries must enforce workspace membership checks.',
      },
    ],
    tasks: [
      'Audit workspace-scoped Prisma queries for tenant isolation',
      'Update workspace switcher and session context navigation',
      'Add membership guard tests for cross-workspace access',
    ],
    voteTypes: ['APPROVE', 'APPROVE', 'ABSTAIN'],
  },
  {
    title: 'Issue Dependency & Blocker Graph Model',
    summary:
      'Introduce explicit issue relation types to model blocking dependencies and execution order.',
    status: 'ACCEPTED',
    sections: [
      {
        title: 'Context',
        content:
          'Engineering teams breaking down PRDs need a deterministic way to track which issues block downstream work without overloading issue descriptions.',
      },
      {
        title: 'Proposed Design',
        content:
          'Use IssueRelation records (BLOCKS / RELATES_TO) validated against cycles on commit. Display blocker badges on board cards and issue detail pages.',
      },
      {
        title: 'Rollout & Verification',
        content:
          'Validate cycle detection on PRD commit and expose linked blockers inside the issue detail sidebar.',
      },
    ],
    tasks: [
      'Implement DAG cycle validation for issue relations',
      'Expose blocker indicators on Kanban cards and list rows',
    ],
    voteTypes: ['APPROVE', 'APPROVE'],
  },
  {
    title: 'Cycle Carry-Forward & Scope Telemetry',
    summary:
      'Automate unfinished issue carry-forward on cycle completion and record historical scope snapshots.',
    status: 'DRAFT',
    sections: [
      {
        title: 'Problem Statement',
        content:
          'When a cycle ends with unfinished work, teams manually move tickets to the next planned cycle, losing visibility into mid-cycle scope additions and removals.',
      },
      {
        title: 'Proposed Approach',
        content:
          'Emit issue.added_to_cycle and issue.removed_from_cycle events with point snapshots so burndown analytics reconstruct historical scope accurately.',
      },
    ],
    tasks: [
      'Emit deterministic carry-forward events on cycle completion',
      'Render ideal vs. remaining burndown curves from event snapshots',
    ],
    voteTypes: [],
  },
  {
    title: 'Read-Only Project Share Tokens',
    summary:
      'Allow external stakeholders and hackathon judges to view project boards via scoped viewer tokens.',
    status: 'IMPLEMENTED',
    sections: [
      {
        title: 'Motivation',
        content:
          'Teams demoing in Crunch Mode need to share read-only project views without creating full workspace member accounts.',
      },
      {
        title: 'Security Model',
        content:
          'Generate 256-bit random tokens in ProjectShare with optional expiration timestamps and enforce read-only viewerAuth middleware on GET endpoints.',
      },
    ],
    tasks: [
      'Add ProjectShare model and token generation endpoint',
      'Implement viewerAuth middleware for read-only routes',
    ],
    voteTypes: ['APPROVE'],
  },
];

async function main() {
  const projects = await prisma.project.findMany({
    include: {
      members: { select: { userId: true } },
      workspace: {
        include: { members: { select: { userId: true } } },
      },
      modules: { select: { id: true }, take: 2 },
    },
  });

  if (projects.length === 0) {
    console.log('No projects found in database. Create a project first before seeding RFCs.');
    return;
  }

  let createdCount = 0;

  for (const project of projects) {
    const memberIds = Array.from(
      new Set([
        project.createdBy,
        ...project.members.map((m) => m.userId),
        ...project.workspace.members.map((m) => m.userId),
      ])
    ).filter(Boolean);

    if (memberIds.length === 0) continue;

    for (const sample of SAMPLE_RFCS) {
      const existing = await prisma.rfc.findFirst({
        where: { projectId: project.id, title: sample.title },
      });
      if (existing) continue;

      const createdRfc = await prisma.rfc.create({
        data: {
          projectId: project.id,
          authorId: memberIds[0],
          title: sample.title,
          summary: sample.summary,
          status: sample.status,
          sections: {
            create: sample.sections.map((sec, idx) => ({
              title: sec.title,
              content: sec.content,
              position: idx,
            })),
          },
          tasks: {
            create: sample.tasks.map((desc) => ({
              description: desc,
              status: sample.status === 'IMPLEMENTED' ? 'COMPLETED' : 'PENDING',
            })),
          },
          ...(project.modules.length > 0 && {
            modules: {
              create: [{ moduleId: project.modules[0].id }],
            },
          }),
        },
      });

      for (let i = 0; i < sample.voteTypes.length && i < memberIds.length; i++) {
        await prisma.rfcVote.create({
          data: {
            rfcId: createdRfc.id,
            userId: memberIds[i],
            vote: sample.voteTypes[i],
          },
        });
      }

      createdCount += 1;
    }
  }

  console.log(`Seeded ${createdCount} sample RFC(s) across ${projects.length} project(s).`);
}

main()
  .catch((err) => {
    console.error('Failed to seed RFCs:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
