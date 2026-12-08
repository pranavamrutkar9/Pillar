'use client';

import { useEffect, useRef, useState } from 'react';

function getInitials(displayName: string, username: string): string {
  const trimmed = displayName.trim();
  if (!trimmed) return username.slice(0, 2).toUpperCase();
  const parts = trimmed.split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return trimmed.slice(0, 2).toUpperCase();
}

export function ProfileAvatar({
  avatarUrl,
  displayName,
  username,
}: {
  avatarUrl: string | null;
  displayName: string;
  username: string;
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const initials = getInitials(displayName, username);
  const showImage = Boolean(avatarUrl) && failedUrl !== avatarUrl;

  useEffect(() => {
    const img = imgRef.current;
    if (img && img.complete && img.naturalWidth === 0 && avatarUrl) {
      setFailedUrl(avatarUrl);
    }
  }, [avatarUrl]);

  if (!showImage) {
    return (
      <div
        role="img"
        aria-label={`${displayName} avatar`}
        className="w-20 h-20 rounded-full border border-zinc-200 dark:border-zinc-800 bg-zinc-200 dark:bg-zinc-900 flex items-center justify-center text-2xl font-semibold text-zinc-700 dark:text-zinc-200 shrink-0"
      >
        {initials}
      </div>
    );
  }

  return (
    <img
      ref={imgRef}
      src={avatarUrl!}
      alt={displayName}
      referrerPolicy="no-referrer"
      onError={() => setFailedUrl(avatarUrl)}
      className="w-20 h-20 rounded-full object-cover border border-zinc-200 dark:border-zinc-800 bg-zinc-100 dark:bg-zinc-900 shrink-0"
    />
  );
}
