const PROJECT_SLUG_REGEX = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;
const CUID_REGEX = /^c[a-z0-9]{24}$/;

export const MAX_SLUG_RENAMES_PER_WINDOW = 2;
export const SHOWCASE_SUMMARY_MAX_LENGTH = 500;
export const LIVE_DEMO_URL_MAX_LENGTH = 500;

// Keep in sync with apps/api/src/lib/projectSlug.ts (enforced by apps/api projectSlug.test.ts).
export const RESERVED_PROJECT_SLUGS = new Set<string>([
  'adrs',
  'cycles',
  'issues',
  'modules',
  'rfcs',
  'settings',
  'projectid',
  'admin',
  'api',
  'auth',
  'login',
  'logout',
  'signin',
  'signup',
  'signout',
  'register',
  'new',
  'create',
  'edit',
  'delete',
  'explore',
  'discover',
  'search',
  'showcase',
  'showcases',
  'projects',
  'project',
  'workspaces',
  'workspace',
  'profiles',
  'profile',
  'invite',
  'join',
  'github',
  'webhooks',
  'webhook',
  'notifications',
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
  'system',
  'www',
  'pillar',
  'opengraph-image',
  'robots.txt',
  'sitemap',
  'sitemap.xml',
  '_next',
]);

export function normalizeProjectSlug(raw: string): string {
  return raw.trim().toLowerCase();
}

export function isCuid(raw: string): boolean {
  return CUID_REGEX.test(raw.trim().toLowerCase());
}

export function isValidProjectSlugFormat(slug: string): boolean {
  if (slug.length < 3 || slug.length > 50) {
    return false;
  }
  if (isCuid(slug)) {
    return false;
  }
  return PROJECT_SLUG_REGEX.test(slug);
}

export function validateProjectSlugClient(raw: string): {
  valid: boolean;
  normalized: string;
  error?: string;
} {
  const normalized = normalizeProjectSlug(raw);
  if (isCuid(normalized)) {
    return {
      valid: false,
      normalized,
      error: 'Slug format conflicts with internal project identifiers.',
    };
  }
  if (!isValidProjectSlugFormat(normalized)) {
    return {
      valid: false,
      normalized,
      error:
        'Must be 3–50 characters, lowercase letters or numbers, with optional internal hyphens.',
    };
  }
  if (RESERVED_PROJECT_SLUGS.has(normalized)) {
    return {
      valid: false,
      normalized,
      error: 'This showcase slug is reserved.',
    };
  }
  return { valid: true, normalized };
}

export function isSafeHttpsUrl(raw: string | null | undefined): raw is string {
  if (typeof raw !== 'string' || !raw.startsWith('https://')) {
    return false;
  }
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' && !parsed.username && !parsed.password;
  } catch {
    return false;
  }
}
