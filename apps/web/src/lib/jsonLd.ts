import type { PublicProjectShowcaseDto } from './showcaseApi';

export function getSiteUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000').replace(/\/+$/, '');
}

/**
 * Escapes characters that could close a script tag or break JS string boundaries inside HTML.
 */
export function safeJsonLdStringify(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

export function buildShowcaseJsonLd(
  data: PublicProjectShowcaseDto,
  siteUrl = getSiteUrl()
) {
  const canonicalUrl = `${siteUrl.replace(/\/+$/, '')}/projects/${encodeURIComponent(data.overview.slug)}`;

  return {
    '@context': 'https://schema.org',
    '@type': 'CreativeWork',
    name: data.overview.name,
    ...(data.overview.summary ? { description: data.overview.summary } : {}),
    url: canonicalUrl,
    ...(data.techStack.length > 0 ? { keywords: data.techStack } : {}),
  };
}
