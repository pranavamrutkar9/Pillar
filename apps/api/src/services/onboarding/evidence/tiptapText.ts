const DEFAULT_MAX_DEPTH = 12;
const DEFAULT_MAX_CHARS = 2000;

export interface ExtractTiptapOptions {
  maxDepth?: number;
  maxChars?: number;
}

/**
 * Safely extracts plain text from Tiptap/ProseMirror JSON (or plain strings).
 * Depth- and size-capped, tolerant of malformed/circular inputs, never throws.
 */
export function extractTiptapText(
  value: unknown,
  options: ExtractTiptapOptions = {}
): string {
  const maxDepth = options.maxDepth ?? DEFAULT_MAX_DEPTH;
  const maxChars = options.maxChars ?? DEFAULT_MAX_CHARS;

  if (value === null || value === undefined) return '';
  if (typeof value === 'string') {
    return value.replace(/\s+/g, ' ').trim().slice(0, maxChars);
  }
  if (typeof value !== 'object') return '';

  const parts: string[] = [];
  let totalLength = 0;
  const seen = new WeakSet<object>();

  const walk = (node: unknown, depth: number): void => {
    if (totalLength >= maxChars || depth > maxDepth) return;
    if (!node || typeof node !== 'object') return;
    if (seen.has(node as object)) return;
    seen.add(node as object);

    const record = node as { text?: unknown; type?: unknown; content?: unknown };
    if (typeof record.text === 'string' && record.text.length > 0) {
      const remaining = maxChars - totalLength;
      if (remaining > 0) {
        const chunk = record.text.slice(0, remaining);
        parts.push(chunk);
        totalLength += chunk.length;
      }
    }

    if (Array.isArray(record.content)) {
      for (const child of record.content) {
        if (totalLength >= maxChars) break;
        walk(child, depth + 1);
      }
      if (
        totalLength < maxChars &&
        (record.type === 'paragraph' ||
          record.type === 'heading' ||
          record.type === 'listItem' ||
          record.type === 'blockquote')
      ) {
        parts.push(' ');
        totalLength += 1;
      }
    }
  };

  try {
    walk(value, 0);
  } catch {
    return '';
  }

  return parts.join('').replace(/\s+/g, ' ').trim().slice(0, maxChars);
}
