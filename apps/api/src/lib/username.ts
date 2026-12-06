export const RESERVED_USERNAMES = new Set<string>([
  // Real top-level entries from apps/web/src/app (routes, special files & static assets)
  'api',
  'auth',
  'invite',
  'projects',
  'settings',
  'workspaces',
  'github',
  'apple-icon.png',
  'apple-icon',
  'error.tsx',
  'error',
  'favicon.ico',
  'favicon.png',
  'favicon',
  'globals.css',
  'globals',
  'icon.png',
  'icon',
  'layout.tsx',
  'layout',
  'not-found.tsx',
  'not-found',
  'page.tsx',
  'page',
  'file.svg',
  'globe.svg',
  'logo.png',
  'logo-original.png',
  'next.svg',
  'vercel.svg',
  'window.svg',
  'robots.txt',
  'sitemap.xml',
  '_next',

  // Platform & marketing reserved slugs
  'admin',
  'login',
  'logout',
  'signin',
  'signup',
  'signout',
  'register',
  'join',
  'dashboard',
  'profile',
  'about',
  'pricing',
  'terms',
  'privacy',
  'legal',
  'help',
  'support',
  'docs',
  'blog',
  'status',
  'explore',
  'search',
  'welcome',
  'verify',
  'index',
  'home',
  'www',
  'system',
  'pillar',
]);

const HANDLE_REGEX = /^[a-z0-9](?:[a-z0-9_-]*[a-z0-9])?$/;

export function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase();
}

export function isValidHandleFormat(handle: string): boolean {
  return handle.length >= 3 && handle.length <= 30 && HANDLE_REGEX.test(handle);
}

export function hasValidHandle(username: string | null | undefined): boolean {
  if (!username) return false;
  return isValidHandleFormat(username) && !RESERVED_USERNAMES.has(username);
}

export function validateUsername(raw: string): {
  valid: boolean;
  normalized: string;
  error?: string;
} {
  const normalized = normalizeUsername(raw);
  if (!isValidHandleFormat(normalized)) {
    return {
      valid: false,
      normalized,
      error:
        'Username must be 3-30 characters, lowercase alphanumeric with optional internal hyphens or underscores.',
    };
  }
  if (RESERVED_USERNAMES.has(normalized)) {
    return {
      valid: false,
      normalized,
      error: 'This username is reserved.',
    };
  }
  return { valid: true, normalized };
}
