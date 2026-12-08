import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, permanentRedirect } from 'next/navigation';
import { getActivity, getProfile } from '@/lib/profileApi';
import { ProfileHeader } from '@/components/profile/ProfileHeader';
import { WorkMetricsGrid } from '@/components/profile/WorkMetricsGrid';
import { ActivityHeatmap } from '@/components/profile/ActivityHeatmap';
import { SkillsSection } from '@/components/profile/SkillsSection';
import { ProjectsShowcase } from '@/components/profile/ProjectsShowcase';
import { AdrArchive } from '@/components/profile/AdrArchive';
import { PrivateProfile } from '@/components/profile/PrivateProfile';

const HANDLE_REGEX = /^[a-z0-9](?:[a-z0-9_-]*[a-z0-9])?$/;

function parseValidHandle(raw: string): string | null {
  const normalized = raw.trim().toLowerCase();
  if (normalized.length < 3 || normalized.length > 30 || !HANDLE_REGEX.test(normalized)) {
    return null;
  }
  return normalized;
}

function parseYearParam(raw: string | string[] | undefined): number | undefined {
  if (typeof raw !== 'string') {
    return undefined;
  }
  const trimmed = raw.trim();
  if (!/^\d{4}$/.test(trimmed)) {
    return undefined;
  }
  const parsed = Number(trimmed);
  const currentYear = new Date().getUTCFullYear();
  if (parsed < 2024 || parsed > currentYear) {
    return undefined;
  }
  return parsed;
}

interface PageProps {
  params: Promise<{ username: string }>;
  searchParams: Promise<{ year?: string | string[] }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { username } = await params;
  const handle = parseValidHandle(username);

  if (!handle) {
    return {
      title: 'Profile not found · Pillar',
      robots: { index: false, follow: false },
    };
  }

  const profile = await getProfile(handle);

  if (profile.kind === 'notFound') {
    return {
      title: 'Profile not found · Pillar',
      robots: { index: false, follow: false },
    };
  }

  if (profile.kind === 'private') {
    return {
      title: `@${profile.username} · Pillar`,
      robots: { index: false, follow: false },
    };
  }

  if (profile.kind === 'redirect') {
    return {
      title: 'Redirecting · Pillar',
      robots: { index: false, follow: false },
    };
  }

  const { user, totals, projects } = profile.data;
  const description = `${totals.issuesClosed} issues closed · ${totals.adrsAuthored} ADRs · ${totals.rfcsAuthored} RFCs · ${totals.prsMerged} PRs merged across ${projects.length} ${projects.length === 1 ? 'project' : 'projects'} on Pillar.`;

  return {
    title: `${user.displayName} (@${user.username}) · Pillar`,
    description,
    robots: { index: true, follow: true },
  };
}

export default async function PublicProfilePage({ params, searchParams }: PageProps) {
  const [{ username }, resolvedSearchParams] = await Promise.all([params, searchParams]);
  const handle = parseValidHandle(username);

  if (!handle) {
    notFound();
  }

  const profile = await getProfile(handle);

  if (profile.kind === 'notFound') {
    notFound();
  }

  const selectedYear = parseYearParam(resolvedSearchParams.year);

  if (profile.kind === 'redirect') {
    const targetUrl = selectedYear
      ? `/${encodeURIComponent(profile.to)}?year=${selectedYear}`
      : `/${encodeURIComponent(profile.to)}`;
    permanentRedirect(targetUrl);
  }

  if (profile.kind === 'private') {
    return <PrivateProfile username={profile.username} />;
  }

  const activity = await getActivity(handle, selectedYear);

  if (activity.kind === 'notFound') {
    notFound();
  }

  if (activity.kind === 'redirect') {
    const targetUrl = selectedYear
      ? `/${encodeURIComponent(activity.to)}?year=${selectedYear}`
      : `/${encodeURIComponent(activity.to)}`;
    permanentRedirect(targetUrl);
  }

  if (activity.kind === 'private') {
    return <PrivateProfile username={activity.username} />;
  }

  const { user, totals, skills, projects, adrs } = profile.data;

  return (
    <div className="min-h-screen w-full min-w-0 bg-zinc-50 dark:bg-black text-zinc-900 dark:text-zinc-100 overflow-x-hidden">
      <div className="max-w-5xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-10 flex flex-col gap-8 min-w-0">
        <div className="flex items-center justify-between">
          <Link
            href="/"
            className="inline-flex items-center text-sm font-semibold tracking-tight text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white transition-colors"
          >
            Pillar
          </Link>
        </div>

        <ProfileHeader user={user} />

        <main className="flex flex-col gap-8 min-w-0">
          <WorkMetricsGrid totals={totals} />
          <ActivityHeatmap
            username={user.username}
            activity={activity.data}
            selectedYear={selectedYear}
          />
          <SkillsSection skills={skills} />
          <ProjectsShowcase projects={projects} />
          <AdrArchive adrs={adrs} />
        </main>
      </div>
    </div>
  );
}
