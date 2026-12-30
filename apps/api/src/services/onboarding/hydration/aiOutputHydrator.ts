export interface WhitelistHydrateOptions<TItem, TCandidate, TOutput> {
  items: readonly TItem[] | null | undefined;
  candidates: readonly TCandidate[];
  getCandidateId: (candidate: TCandidate) => string;
  getItemId: (item: TItem) => string;
  limit: number;
  hydrate: (candidate: TCandidate, item: TItem) => TOutput;
}

/**
 * Pure server-side hydration helper:
 * - Builds a strict whitelist Map from DB candidates
 * - Drops items referencing unknown IDs
 * - Deduplicates by ID (keeps first valid occurrence)
 * - Caps list length to `limit`
 * - Delegates output construction so ONLY vetted language fields from `item`
 *   are combined with factual fields from `candidate`
 */
export function whitelistAndHydrate<TItem, TCandidate, TOutput>(
  options: WhitelistHydrateOptions<TItem, TCandidate, TOutput>
): TOutput[] {
  if (!Array.isArray(options.items) || options.items.length === 0 || options.limit <= 0) {
    return [];
  }

  const candidateMap = new Map<string, TCandidate>();
  for (const candidate of options.candidates) {
    candidateMap.set(options.getCandidateId(candidate), candidate);
  }

  const seen = new Set<string>();
  const output: TOutput[] = [];

  for (const item of options.items) {
    if (output.length >= options.limit) break;

    const rawId = options.getItemId(item);
    if (typeof rawId !== 'string' || !rawId) continue;
    if (seen.has(rawId)) continue;

    const candidate = candidateMap.get(rawId);
    if (!candidate) continue;

    seen.add(rawId);
    output.push(options.hydrate(candidate, item));
  }

  return output;
}

const HTML_TAG_PATTERN = /<[^>]*>/g;
const MARKDOWN_IMAGE_PATTERN = /!\[[^\]]*\]\([^)]*\)/g;
const MARKDOWN_LINK_PATTERN = /\[([^\]]+)\]\((?:https?:\/\/|javascript:|data:|mailto:|\/\/|\/)[^)]*\)/gi;
const RAW_URL_PATTERN = /\b(?:https?:\/\/|www\.)[^\s<>"'`)]+/gi;
const PROTOCOL_SCHEME_PATTERN = /\b(?:javascript|data|vbscript):[^\s<>"'`)]*/gi;

/**
 * Strips URLs, markdown links/images, and HTML-looking tags from AI-authored prose
 * so untrusted model text cannot surface phishing links or markup in the UI.
 */
export function stripUntrustedMarkupAndUrls(value: string): string {
  return value
    .replace(MARKDOWN_IMAGE_PATTERN, '')
    .replace(MARKDOWN_LINK_PATTERN, '$1 [link removed]')
    .replace(HTML_TAG_PATTERN, '')
    .replace(RAW_URL_PATTERN, '[link removed]')
    .replace(PROTOCOL_SCHEME_PATTERN, '[link removed]')
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function cleanLanguageText(
  value: unknown,
  maxLength: number = 300
): string | null {
  if (typeof value !== 'string') return null;
  const cleaned = stripUntrustedMarkupAndUrls(value);
  if (!cleaned) return null;
  return cleaned.length > maxLength ? cleaned.slice(0, maxLength - 3).trimEnd() + '...' : cleaned;
}

export function cleanLanguageList(
  values: unknown,
  maxItems: number = 5,
  maxLength: number = 300
): string[] {
  if (!Array.isArray(values)) return [];
  const out: string[] = [];
  for (const entry of values) {
    if (out.length >= maxItems) break;
    const cleaned = cleanLanguageText(entry, maxLength);
    if (cleaned) out.push(cleaned);
  }
  return out;
}

export function buildAdrHref(projectId: string, adrId: string): string {
  return `/projects/${encodeURIComponent(projectId)}/adrs/${encodeURIComponent(adrId)}`;
}

export function buildIssueHref(projectId: string, sequenceId: number): string {
  return `/projects/${encodeURIComponent(projectId)}/issues/${encodeURIComponent(String(sequenceId))}`;
}

export function buildRfcHref(projectId: string, rfcId: string): string {
  return `/projects/${encodeURIComponent(projectId)}/rfcs/${encodeURIComponent(rfcId)}`;
}

export function validateExternalHttpsUrl(rawUrl: string | null | undefined): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}
