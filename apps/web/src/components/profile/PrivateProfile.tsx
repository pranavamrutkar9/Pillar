import Link from 'next/link';

export function PrivateProfile({ username }: { username: string }) {
  return (
    <div className="min-h-screen bg-zinc-50 dark:bg-black text-zinc-900 dark:text-zinc-100 flex flex-col">
      <div className="max-w-5xl w-full mx-auto px-4 sm:px-6 pt-6">
        <Link
          href="/"
          className="inline-flex items-center text-sm font-semibold tracking-tight text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white transition-colors"
        >
          Pillar
        </Link>
      </div>

      <main className="flex-1 flex items-center justify-center px-4 pb-16">
        <div className="max-w-md w-full rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-8 text-center flex flex-col items-center gap-3">
          <p className="text-sm font-mono text-zinc-500 dark:text-zinc-400">
            @{username}
          </p>
          <h1 className="text-xl font-semibold text-zinc-900 dark:text-zinc-50">
            This profile is private
          </h1>
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            This user has not made their Pillar profile public.
          </p>
        </div>
      </main>
    </div>
  );
}
