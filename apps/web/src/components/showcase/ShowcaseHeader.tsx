import { ExternalLink, GitBranch } from 'lucide-react';
import { isSafeHttpsUrl } from '@/lib/projectSlug';
import type { PublicProjectShowcaseDto } from '@/lib/showcaseApi';
import { FollowButton } from './FollowButton';

const STATUS_BADGE: Record<PublicProjectShowcaseDto['overview']['status'], string> = {
  ACTIVE: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25',
  COMPLETED: 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/25',
  ARCHIVED: 'bg-zinc-500/10 text-zinc-600 dark:text-zinc-400 border-zinc-500/25',
};

export function ShowcaseHeader({
  overview,
  followerCount,
}: {
  overview: PublicProjectShowcaseDto['overview'];
  followerCount: number;
}) {
  const safeDemoUrl = isSafeHttpsUrl(overview.liveDemoUrl) ? overview.liveDemoUrl : null;
  const safeRepoUrl = isSafeHttpsUrl(overview.repositoryUrl) ? overview.repositoryUrl : null;

  return (
    <header className="flex flex-col gap-5 pb-6 border-b border-zinc-200 dark:border-zinc-800">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div className="min-w-0 space-y-2">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50 break-words">
              {overview.name}
            </h1>
            <span
              className={`px-2 py-0.5 rounded-full text-[11px] font-mono font-semibold border ${STATUS_BADGE[overview.status]}`}
            >
              {overview.status}
            </span>
          </div>
          <p className="text-xs font-mono text-zinc-500 dark:text-zinc-400 break-all">
            /projects/{overview.slug}
          </p>
        </div>

        <FollowButton slug={overview.slug} initialFollowerCount={followerCount} />
      </div>

      {overview.summary && (
        <p className="text-sm sm:text-base text-zinc-700 dark:text-zinc-300 leading-relaxed max-w-3xl break-words">
          {overview.summary}
        </p>
      )}

      {(safeDemoUrl || safeRepoUrl) && (
        <div className="flex flex-wrap items-center gap-2.5">
          {safeDemoUrl && (
            <a
              href={safeDemoUrl}
              target="_blank"
              rel="noopener noreferrer nofollow ugc"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-900 transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Live demo</span>
            </a>
          )}
          {safeRepoUrl && (
            <a
              href={safeRepoUrl}
              target="_blank"
              rel="noopener noreferrer nofollow ugc"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-900 transition-colors"
            >
              <GitBranch className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Repository</span>
            </a>
          )}
        </div>
      )}
    </header>
  );
}
