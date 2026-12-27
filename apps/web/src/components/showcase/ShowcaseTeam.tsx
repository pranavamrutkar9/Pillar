import Link from 'next/link';
import { ProfileAvatar } from '@/components/profile/ProfileAvatar';
import type { PublicProjectShowcaseDto } from '@/lib/showcaseApi';

export function ShowcaseTeam({
  team,
}: {
  team: PublicProjectShowcaseDto['team'];
}) {
  if (!team.visible) {
    return null;
  }

  return (
    <section aria-labelledby="showcase-team-heading" className="flex flex-col gap-3">
      <h2
        id="showcase-team-heading"
        className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400"
      >
        Team
      </h2>

      {team.members.length === 0 && team.hiddenMemberCount === 0 ? (
        <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-5 text-sm text-zinc-500 dark:text-zinc-400">
          No team members listed.
        </div>
      ) : (
        <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-4 space-y-4">
          {team.members.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {team.members.map((member) => {
                const showHandle = member.displayName.trim() !== member.username;
                return (
                  <Link
                    key={member.username}
                    href={`/${encodeURIComponent(member.username)}`}
                    className="flex items-center justify-between gap-3 p-2.5 rounded-lg border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-900 transition-colors min-w-0"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <ProfileAvatar
                        avatarUrl={member.avatarUrl}
                        displayName={member.displayName}
                        username={member.username}
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-zinc-900 dark:text-zinc-50 truncate">
                          {showHandle ? member.displayName : `@${member.username}`}
                        </p>
                        {showHandle && (
                          <p className="text-xs font-mono text-zinc-500 dark:text-zinc-400 truncate">
                            @{member.username}
                          </p>
                        )}
                      </div>
                    </div>

                    {member.role && (
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-zinc-100 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-800 shrink-0">
                        {member.role}
                      </span>
                    )}
                  </Link>
                );
              })}
            </div>
          )}

          {team.hiddenMemberCount > 0 && (
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {team.members.length > 0 ? 'and ' : ''}
              {team.hiddenMemberCount} private team{' '}
              {team.hiddenMemberCount === 1 ? 'member' : 'members'}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
