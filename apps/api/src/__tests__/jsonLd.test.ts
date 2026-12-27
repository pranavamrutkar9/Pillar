import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';

describe('safeJsonLdStringify', () => {
  it('escapes HTML script tags, ampersands, and unicode line separators', async () => {
    const jsonLdUrl = pathToFileURL(
      path.resolve(__dirname, '../../../web/src/lib/jsonLd.ts')
    ).href;
    const { safeJsonLdStringify } = (await import(jsonLdUrl)) as {
      safeJsonLdStringify: (value: unknown) => string;
    };

    const payload = {
      '@context': 'https://schema.org',
      '@type': 'CreativeWork',
      name: 'XSS & Co',
      description: '</script><script>alert(1)</script>',
      extra: 'line\u2028break\u2029here',
    };

    const serialized = safeJsonLdStringify(payload);

    expect(serialized).not.toContain('<');
    expect(serialized).not.toContain('>');
    expect(serialized).not.toContain('&');
    expect(serialized).not.toContain('\u2028');
    expect(serialized).not.toContain('\u2029');
    expect(serialized).toContain('\\u003c/script\\u003e\\u003cscript\\u003ealert(1)\\u003c/script\\u003e');
    expect(serialized).toContain('\\u0026');
    expect(serialized).toContain('\\u2028');
    expect(serialized).toContain('\\u2029');
    expect(JSON.parse(serialized)).toEqual(payload);
  });
});
