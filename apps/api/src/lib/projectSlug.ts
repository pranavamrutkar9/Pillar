const SLUG_REGEX = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;
const CUID_REGEX = /^c[a-z0-9]{24}$/;

export const MAX_SLUG_RENAMES_PER_WINDOW = 2;

// Keep in sync with apps/web/src/lib/projectSlug.ts (enforced by projectSlug.test.ts).
export const RESERVED_PROJECT_SLUGS = new Set<string>([
  // Subdirectories and internal route segments under apps/web/src/app/projects/[projectId]/
  'adrs',
  'cycles',
  'issues',
  'modules',
  'rfcs',
  'settings',
  'projectid',

  // Platform, static, and future reserved slugs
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
  return SLUG_REGEX.test(slug);
}

export function validateProjectSlug(raw: string): {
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
        'Slug must be 3-50 characters, lowercase alphanumeric with optional internal hyphens.',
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

export interface OwnSlugRedirectEntry {
  id: string;
  slug: string;
}

export type SlugRenamePlanResult =
  | { ok: false; status: 400 | 429; error: string }
  | {
      ok: true;
      kind: 'noop' | 'caseOnly' | 'rename';
      normalized: string;
      reclaimRedirectId?: string;
    };

export function planProjectSlugRename(
  current: string,
  requested: string,
  ownRedirects: readonly OwnSlugRedirectEntry[],
  recentRenameCount: number
): SlugRenamePlanResult {
  const validation = validateProjectSlug(requested);
  if (!validation.valid) {
    return {
      ok: false,
      status: 400,
      error: validation.error || 'Invalid showcase slug',
    };
  }

  const target = validation.normalized;
  const currentTrimmed = current.trim();
  const currentNormalized = normalizeProjectSlug(current);

  if (currentTrimmed === target) {
    return { ok: true, kind: 'noop', normalized: target };
  }

  if (currentNormalized === target) {
    return { ok: true, kind: 'caseOnly', normalized: target };
  }

  if (recentRenameCount >= MAX_SLUG_RENAMES_PER_WINDOW) {
    return {
      ok: false,
      status: 429,
      error: `You can rename a showcase slug at most ${MAX_SLUG_RENAMES_PER_WINDOW} times every 30 days.`,
    };
  }

  const matchedOwnRedirect = ownRedirects.find(
    (entry) => normalizeProjectSlug(entry.slug) === target
  );

  return {
    ok: true,
    kind: 'rename',
    normalized: target,
    ...(matchedOwnRedirect ? { reclaimRedirectId: matchedOwnRedirect.id } : {}),
  };
}
