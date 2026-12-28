export interface SecretRedactionResult {
  text: string;
  count: number;
}

/**
 * Shared delimiter-aware secret redaction patterns used by both error logging
 * and onboarding prompt sanitization.
 *
 * Delimiters are required so ordinary technical identifiers like
 * `request_timeout_exceeded`, `response_format_invalid`, `resource_exhausted`,
 * and `skeleton_loader_component` are NOT falsely redacted.
 */
const SECRET_PATTERNS: ReadonlyArray<{ pattern: RegExp; replacement: string }> = [
  {
    pattern:
      /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g,
    replacement: '[REDACTED_PRIVATE_KEY]',
  },
  {
    pattern:
      /\b(?:postgres(?:ql)?|rediss?|mongodb(?:\+srv)?|mysql):\/\/[^\s"'`]+/gi,
    replacement: '[REDACTED_URI]',
  },
  {
    pattern: /\bBearer\s+[A-Za-z0-9._~+/=-]+/gi,
    replacement: 'Bearer [REDACTED]',
  },
  {
    pattern: /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g,
    replacement: '[REDACTED_JWT]',
  },
  {
    pattern: /\bAKIA[A-Z0-9]{16}\b/g,
    replacement: '[REDACTED_SECRET]',
  },
  {
    pattern: /\bAIza[A-Za-z0-9_-]{30,}\b/g,
    replacement: '[REDACTED_SECRET]',
  },
  {
    pattern: /\bxox[bpars]-[A-Za-z0-9-]{8,}\b/g,
    replacement: '[REDACTED_SECRET]',
  },
  {
    pattern: /\b(?:sk_live|pk_live|github_pat)_[A-Za-z0-9_-]{8,}\b/g,
    replacement: '[REDACTED_SECRET]',
  },
  {
    pattern: /\b(?:ghp|gho|ghu|ghs|gsk)_[A-Za-z0-9_-]{8,}\b/g,
    replacement: '[REDACTED_SECRET]',
  },
  {
    // Resend keys (re_...) contain digits/high-entropy chars; avoid matching snake_case words like `re_render_cycle`
    pattern: /\bre_(?=[A-Za-z0-9_-]*\d)[A-Za-z0-9_-]{12,}\b/g,
    replacement: '[REDACTED_SECRET]',
  },
  {
    pattern: /\bsk-[A-Za-z0-9_-]{8,}\b/g,
    replacement: '[REDACTED_SECRET]',
  },
  {
    // sk_... keys contain digits/high-entropy chars; avoid matching snake_case words like `sk_loader_view`
    pattern: /\bsk_(?=[A-Za-z0-9_-]*\d)[A-Za-z0-9_-]{12,}\b/g,
    replacement: '[REDACTED_SECRET]',
  },
  {
    pattern:
      /\b(?:password|passwd|secret|api[_-]?key|token)\s*[:=]\s*[^\s,;'"`]+/gi,
    replacement: '[REDACTED_CREDENTIAL]',
  },
];

export function redactSecrets(input: string): SecretRedactionResult {
  if (!input) return { text: '', count: 0 };

  let text = input;
  let count = 0;

  for (const { pattern, replacement } of SECRET_PATTERNS) {
    // Reset regex state defensively before global replace
    pattern.lastIndex = 0;
    text = text.replace(pattern, () => {
      count += 1;
      return replacement;
    });
  }

  return { text, count };
}
