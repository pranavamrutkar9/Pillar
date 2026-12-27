'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Bell, BellOff, Users } from 'lucide-react';

interface FollowButtonProps {
  slug: string;
  initialFollowerCount: number;
}

export function FollowButton({ slug, initialFollowerCount }: FollowButtonProps) {
  const router = useRouter();
  const [followerCount, setFollowerCount] = useState(initialFollowerCount);
  const [isFollowing, setIsFollowing] = useState(false);
  const [authenticated, setAuthenticated] = useState<boolean | null>(null);
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch(`/api/showcase/projects/${encodeURIComponent(slug)}/follow`, {
      cache: 'no-store',
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        setAuthenticated(Boolean(data.authenticated));
        setIsFollowing(Boolean(data.isFollowing));
        if (typeof data.followerCount === 'number') {
          setFollowerCount(data.followerCount);
        }
      })
      .catch(() => {
        if (active) setAuthenticated(false);
      });

    return () => {
      active = false;
    };
  }, [slug]);

  const handleClick = async () => {
    if (isPending) return;
    setError(null);

    if (authenticated === false) {
      router.push(`/auth?callbackUrl=${encodeURIComponent(`/projects/${slug}`)}`);
      return;
    }

    setIsPending(true);
    try {
      const method = isFollowing ? 'DELETE' : 'POST';
      const res = await fetch(`/api/showcase/projects/${encodeURIComponent(slug)}/follow`, {
        method,
      });

      if (res.status === 401) {
        setAuthenticated(false);
        router.push(`/auth?callbackUrl=${encodeURIComponent(`/projects/${slug}`)}`);
        return;
      }

      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || 'Could not update follow state.');
        return;
      }

      setAuthenticated(true);
      setIsFollowing(Boolean(data?.isFollowing));
      if (typeof data?.followerCount === 'number') {
        setFollowerCount(data.followerCount);
      }
    } catch {
      setError('Unable to reach server.');
    } finally {
      setIsPending(false);
    }
  };

  return (
    <div className="flex flex-col items-start sm:items-end gap-1.5 shrink-0">
      <div className="flex items-center gap-2.5 flex-wrap">
        <span className="inline-flex items-center gap-1.5 text-xs font-mono text-zinc-600 dark:text-zinc-400 px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900">
          <Users className="w-3.5 h-3.5" aria-hidden="true" />
          <span>
            {followerCount} {followerCount === 1 ? 'follower' : 'followers'}
          </span>
        </span>

        <button
          type="button"
          onClick={handleClick}
          disabled={isPending || authenticated === null}
          className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
            isFollowing
              ? 'border border-zinc-300 dark:border-zinc-700 bg-zinc-100 dark:bg-zinc-900 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-200 dark:hover:bg-zinc-800'
              : 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 hover:opacity-90'
          }`}
        >
          {isFollowing ? (
            <>
              <BellOff className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{isPending ? 'Updating...' : 'Following'}</span>
            </>
          ) : (
            <>
              <Bell className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{isPending ? 'Following...' : 'Follow project'}</span>
            </>
          )}
        </button>
      </div>
      {error && (
        <p role="alert" className="text-xs text-red-500">
          {error}
        </p>
      )}
    </div>
  );
}
