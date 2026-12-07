import crypto from 'node:crypto';
import { revalidateTag } from 'next/cache';
import { NextRequest, NextResponse } from 'next/server';

const HANDLE_REGEX = /^[a-z0-9](?:[a-z0-9_-]*[a-z0-9])?$/;
const MAX_USERNAMES = 100;

function isValidHandle(handle: string): boolean {
  return handle.length >= 3 && handle.length <= 30 && HANDLE_REGEX.test(handle);
}

function hasValidSecret(req: NextRequest): boolean {
  const expected = process.env.INTERNAL_API_SECRET;
  const provided = req.headers.get('x-revalidate-secret');

  if (!expected || !provided) {
    return false;
  }

  const expectedBuf = Buffer.from(expected, 'utf8');
  const providedBuf = Buffer.from(provided, 'utf8');
  if (expectedBuf.length !== providedBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

export async function POST(req: NextRequest) {
  if (!hasValidSecret(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  if (
    !body ||
    typeof body !== 'object' ||
    !Array.isArray((body as { usernames?: unknown }).usernames)
  ) {
    return NextResponse.json({ error: 'usernames array is required' }, { status: 400 });
  }

  const rawUsernames = (body as { usernames: unknown[] }).usernames;
  if (rawUsernames.length > MAX_USERNAMES) {
    return NextResponse.json(
      { error: `At most ${MAX_USERNAMES} usernames are allowed` },
      { status: 400 }
    );
  }

  const uniqueHandles = new Set<string>();
  for (const raw of rawUsernames) {
    if (typeof raw !== 'string') {
      continue;
    }
    const normalized = raw.trim().toLowerCase();
    if (isValidHandle(normalized)) {
      uniqueHandles.add(normalized);
    }
  }

  // Pass { expire: 0 } so Next 16 expires the tag immediately without stale-while-revalidate.
  for (const handle of uniqueHandles) {
    revalidateTag(`profile:${handle}`, { expire: 0 });
  }

  return NextResponse.json({ revalidated: uniqueHandles.size }, { status: 200 });
}

function methodNotAllowed() {
  return NextResponse.json({ error: 'Method Not Allowed' }, { status: 405 });
}

export const GET = methodNotAllowed;
export const PUT = methodNotAllowed;
export const PATCH = methodNotAllowed;
export const DELETE = methodNotAllowed;
export const OPTIONS = methodNotAllowed;
