import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  isCuid,
  isValidProjectSlugFormat,
  MAX_SLUG_RENAMES_PER_WINDOW,
  planProjectSlugRename,
  RESERVED_PROJECT_SLUGS,
  validateProjectSlug,
} from '../lib/projectSlug.js';
import {
  httpsLiveDemoUrlSchema,
  showcaseSummarySchema,
  updateShowcaseSettingsSchema,
} from '../validators/showcase.schema.js';

describe('projectSlug rules and rename planning', () => {
  it('rejects CUIDs in slug validation and format check', () => {
    const sampleCuid = 'cm1234567890abcdefghijkl1';
    expect(isCuid(sampleCuid)).toBe(true);
    expect(isValidProjectSlugFormat(sampleCuid)).toBe(false);

    const validation = validateProjectSlug(sampleCuid);
    expect(validation.valid).toBe(false);
    expect(validateProjectSlug(sampleCuid.toUpperCase()).valid).toBe(false);
  });

  it('enforces 3-50 char lowercase alphanumeric + internal hyphen format', () => {
    expect(validateProjectSlug('ab').valid).toBe(false);
    expect(validateProjectSlug('a'.repeat(51)).valid).toBe(false);
    expect(validateProjectSlug('-leading').valid).toBe(false);
    expect(validateProjectSlug('trailing-').valid).toBe(false);
    expect(validateProjectSlug('under_score').valid).toBe(false);
    expect(validateProjectSlug('  Apollo-Web-2  ')).toEqual({
      valid: true,
      normalized: 'apollo-web-2',
    });
  });

  it('reserves /projects/[projectId] subdirectories and platform routes', () => {
    for (const dir of ['adrs', 'cycles', 'issues', 'modules', 'rfcs', 'settings']) {
      expect(RESERVED_PROJECT_SLUGS.has(dir)).toBe(true);
      expect(validateProjectSlug(dir).valid).toBe(false);
    }
    for (const word of ['admin', 'api', 'new', 'explore', 'pillar', 'sitemap', 'sitemap.xml']) {
      expect(validateProjectSlug(word).valid).toBe(false);
    }
  });

  it('keeps RESERVED_PROJECT_SLUGS in sync with apps/web/src/lib/projectSlug.ts', async () => {
    const webModuleUrl = pathToFileURL(
      path.resolve(__dirname, '../../../web/src/lib/projectSlug.ts')
    ).href;
    const webSlugMod = (await import(webModuleUrl)) as {
      RESERVED_PROJECT_SLUGS: Set<string>;
    };
    expect([...webSlugMod.RESERVED_PROJECT_SLUGS].sort()).toEqual(
      [...RESERVED_PROJECT_SLUGS].sort()
    );
  });

  it('plans noop, caseOnly, rename, reclaim, and enforces 2-per-30-days cap', () => {
    expect(planProjectSlugRename('alpha-app', 'alpha-app', [], 0)).toEqual({
      ok: true,
      kind: 'noop',
      normalized: 'alpha-app',
    });

    expect(planProjectSlugRename('Alpha-App', 'alpha-app', [], 2)).toEqual({
      ok: true,
      kind: 'caseOnly',
      normalized: 'alpha-app',
    });

    expect(planProjectSlugRename('alpha-app', 'beta-app', [], 0)).toEqual({
      ok: true,
      kind: 'rename',
      normalized: 'beta-app',
    });

    expect(
      planProjectSlugRename(
        'beta-app',
        'alpha-app',
        [{ id: 'redir_1', slug: 'alpha-app' }],
        1
      )
    ).toEqual({
      ok: true,
      kind: 'rename',
      normalized: 'alpha-app',
      reclaimRedirectId: 'redir_1',
    });

    const capped = planProjectSlugRename(
      'beta-app',
      'alpha-app',
      [{ id: 'redir_1', slug: 'alpha-app' }],
      MAX_SLUG_RENAMES_PER_WINDOW
    );
    expect(capped.ok).toBe(false);
    if (!capped.ok) {
      expect(capped.status).toBe(429);
    }
  });
});

describe('showcase validators', () => {
  it('validates liveDemoUrl strictly as https without userinfo', () => {
    expect(httpsLiveDemoUrlSchema.parse('https://demo.pillar.dev/app')).toBe(
      'https://demo.pillar.dev/app'
    );
    expect(httpsLiveDemoUrlSchema.parse('   ')).toBeNull();
    expect(httpsLiveDemoUrlSchema.parse(null)).toBeNull();

    expect(() => httpsLiveDemoUrlSchema.parse('http://demo.pillar.dev')).toThrow();
    expect(() => httpsLiveDemoUrlSchema.parse('javascript:alert(1)')).toThrow();
    expect(() => httpsLiveDemoUrlSchema.parse('https://user:pass@demo.pillar.dev')).toThrow();
    expect(() => httpsLiveDemoUrlSchema.parse(`https://example.com/${'a'.repeat(490)}`)).toThrow();
  });

  it('validates showcaseSummary length and control characters', () => {
    expect(showcaseSummarySchema.parse('  Built for scale  ')).toBe('Built for scale');
    expect(showcaseSummarySchema.parse('   ')).toBeNull();
    expect(() => showcaseSummarySchema.parse('a'.repeat(501))).toThrow();
    expect(() => showcaseSummarySchema.parse('line\u0007bell')).toThrow();
    expect(
      updateShowcaseSettingsSchema.safeParse({ unknownField: true }).success
    ).toBe(false);
  });
});
