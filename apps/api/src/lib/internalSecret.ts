import crypto from 'node:crypto';
import { Request } from 'express';
import { env } from '../config/env.js';

export function hasValidInternalSecret(req: Request): boolean {
  const secret =
    process.env.INTERNAL_API_SECRET !== undefined
      ? process.env.INTERNAL_API_SECRET
      : env.INTERNAL_API_SECRET;
  if (!secret) {
    return false;
  }

  const rawHeader = req.headers['x-internal-secret'];
  const provided = Array.isArray(rawHeader) ? rawHeader[0] : rawHeader;
  if (typeof provided !== 'string' || provided.length === 0) {
    return false;
  }

  const expectedBuf = Buffer.from(secret, 'utf8');
  const providedBuf = Buffer.from(provided, 'utf8');
  if (expectedBuf.length !== providedBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}
