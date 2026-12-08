import { PublicProfileDto } from '@/lib/profileApi';
import { ProfileAvatar } from './ProfileAvatar';

export function ProfileHeader({ user }: { user: PublicProfileDto['user'] }) {
  const showSeparateHandle = user.displayName.trim() !== user.username;

  return (
    <header className="flex flex-col sm:flex-row sm:items-center gap-5 pb-6 border-b border-zinc-200 dark:border-zinc-800">
      <ProfileAvatar
        avatarUrl={user.avatarUrl}
        displayName={user.displayName}
        username={user.username}
      />

      <div className="min-w-0 flex flex-col gap-1">
        {showSeparateHandle ? (
          <>
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50 truncate">
              {user.displayName}
            </h1>
            <p className="text-sm font-mono text-zinc-500 dark:text-zinc-400">
              @{user.username}
            </p>
          </>
        ) : (
          <h1 className="text-2xl sm:text-3xl font-semibold font-mono tracking-tight text-zinc-900 dark:text-zinc-50 truncate">
            @{user.username}
          </h1>
        )}
      </div>
    </header>
  );
}
