import { PublicProfileDto } from '@/lib/profileApi';

function getInitials(displayName: string, username: string): string {
  const trimmed = displayName.trim();
  if (!trimmed) return username.slice(0, 2).toUpperCase();
  const parts = trimmed.split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return trimmed.slice(0, 2).toUpperCase();
}

export function ProfileHeader({ user }: { user: PublicProfileDto['user'] }) {
  const initials = getInitials(user.displayName, user.username);

  return (
    <header className="flex flex-col sm:flex-row sm:items-center gap-5 pb-6 border-b border-zinc-200 dark:border-zinc-800">
      {user.avatarUrl ? (
        <img
          src={user.avatarUrl}
          alt={user.displayName}
          referrerPolicy="no-referrer"
          className="w-20 h-20 rounded-full object-cover border border-zinc-200 dark:border-zinc-800 bg-zinc-100 dark:bg-zinc-900 shrink-0"
        />
      ) : (
        <div
          aria-hidden="true"
          className="w-20 h-20 rounded-full border border-zinc-200 dark:border-zinc-800 bg-zinc-200 dark:bg-zinc-900 flex items-center justify-center text-2xl font-semibold text-zinc-700 dark:text-zinc-200 shrink-0"
        >
          {initials}
        </div>
      )}

      <div className="min-w-0 flex flex-col gap-1">
        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50 truncate">
          {user.displayName}
        </h1>
        <p className="text-sm font-mono text-zinc-500 dark:text-zinc-400">
          @{user.username}
        </p>
      </div>
    </header>
  );
}
