import Link from 'next/link';
import { notFound, permanentRedirect, redirect } from 'next/navigation';
import {
  isCuid,
  isValidProjectSlugFormat,
  normalizeProjectSlug,
  RESERVED_PROJECT_SLUGS,
} from '@/lib/projectSlug';
import { getPublicShowcase } from '@/lib/showcaseApi';
import { ShowcaseHeader } from '@/components/showcase/ShowcaseHeader';
import { ShowcaseTechStack } from '@/components/showcase/ShowcaseTechStack';
import { ShowcaseRoadmap } from '@/components/showcase/ShowcaseRoadmap';
import { ShowcaseMilestones } from '@/components/showcase/ShowcaseMilestones';
import { ShowcaseTeam } from '@/components/showcase/ShowcaseTeam';

export default async function ProjectRootPage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const { projectId: rawParam } = await params;

  if (isCuid(rawParam)) {
    redirect(`/projects/${rawParam}/issues`);
  }

  const normalized = normalizeProjectSlug(rawParam);
  if (!isValidProjectSlugFormat(normalized) || RESERVED_PROJECT_SLUGS.has(normalized)) {
    notFound();
  }

  if (normalized !== rawParam) {
    permanentRedirect(`/projects/${encodeURIComponent(normalized)}`);
  }

  const result = await getPublicShowcase(normalized);

  if (result.kind === 'notFound') {
    notFound();
  }

  if (result.kind === 'redirect') {
    permanentRedirect(`/projects/${encodeURIComponent(result.to)}`);
  }

  const { data } = result;

  return (
    <div className="min-h-screen bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100">
      <div className="border-b border-zinc-200 dark:border-zinc-900 bg-white/80 dark:bg-zinc-950/80 backdrop-blur-sm">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-12 flex items-center justify-between gap-4">
          <Link
            href="/"
            className="text-sm font-semibold tracking-tight text-zinc-900 dark:text-zinc-100"
          >
            Pillar
          </Link>
          <span className="text-xs font-mono text-zinc-500 dark:text-zinc-400">
            Project Showcase
          </span>
        </div>
      </div>

      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-8 sm:py-12 flex flex-col gap-10">
        <ShowcaseHeader overview={data.overview} followerCount={data.followerCount} />
        <ShowcaseTechStack techStack={data.techStack} />
        <ShowcaseMilestones milestones={data.milestones} />
        <ShowcaseRoadmap roadmap={data.roadmap} />
        <ShowcaseTeam team={data.team} />
      </main>
    </div>
  );
}
