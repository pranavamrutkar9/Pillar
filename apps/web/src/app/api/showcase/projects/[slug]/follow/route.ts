import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';
import { isValidProjectSlugFormat, normalizeProjectSlug } from '@/lib/projectSlug';

const getApiUrl = () => (process.env.API_URL || 'http://localhost:4000').replace(/\/+$/, '');

async function getSessionToken(): Promise<string | null> {
  const cookieStore = await cookies();
  return (
    cookieStore.get('next-auth.session-token')?.value ||
    cookieStore.get('__Secure-next-auth.session-token')?.value ||
    null
  );
}

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug: rawSlug } = await context.params;
  const slug = normalizeProjectSlug(rawSlug);
  if (!isValidProjectSlugFormat(slug)) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  const sessionToken = await getSessionToken();
  const internalSecret = process.env.INTERNAL_API_SECRET;
  const apiUrl = getApiUrl();

  if (!sessionToken) {
    try {
      const res = await fetch(`${apiUrl}/api/showcase/projects/${encodeURIComponent(slug)}`, {
        cache: 'no-store',
        headers: {
          Accept: 'application/json',
          ...(internalSecret ? { 'x-internal-secret': internalSecret } : {}),
        },
      });
      if (!res.ok) {
        return NextResponse.json({ authenticated: false, isFollowing: false, followerCount: 0 });
      }
      const json = (await res.json()) as { data?: { followerCount?: number } };
      return NextResponse.json({
        authenticated: false,
        isFollowing: false,
        followerCount: Number(json?.data?.followerCount ?? 0),
      });
    } catch {
      return NextResponse.json({ authenticated: false, isFollowing: false, followerCount: 0 });
    }
  }

  try {
    const res = await fetch(
      `${apiUrl}/api/showcase/projects/${encodeURIComponent(slug)}/follow`,
      {
        cache: 'no-store',
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${sessionToken}`,
          ...(internalSecret ? { 'x-internal-secret': internalSecret } : {}),
        },
      }
    );

    if (res.status === 401) {
      return NextResponse.json({ authenticated: false, isFollowing: false, followerCount: 0 });
    }

    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.success) {
      return NextResponse.json(
        { error: json?.error?.message || 'Failed to load follow status' },
        { status: res.status }
      );
    }

    return NextResponse.json({
      authenticated: true,
      isFollowing: Boolean(json.data?.isFollowing),
      followerCount: Number(json.data?.followerCount ?? 0),
    });
  } catch {
    return NextResponse.json({ error: 'Unable to reach server' }, { status: 503 });
  }
}

async function handleFollowMutation(
  method: 'POST' | 'DELETE',
  rawSlug: string
) {
  const slug = normalizeProjectSlug(rawSlug);
  if (!isValidProjectSlugFormat(slug)) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  const sessionToken = await getSessionToken();
  if (!sessionToken) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  }

  try {
    const res = await fetch(
      `${getApiUrl()}/api/showcase/projects/${encodeURIComponent(slug)}/follow`,
      {
        method,
        cache: 'no-store',
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${sessionToken}`,
        },
      }
    );
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.success) {
      return NextResponse.json(
        { error: json?.error?.message || 'Failed to update follow status' },
        { status: res.status }
      );
    }

    return NextResponse.json({
      authenticated: true,
      isFollowing: Boolean(json.data?.isFollowing),
      followerCount: Number(json.data?.followerCount ?? 0),
    });
  } catch {
    return NextResponse.json({ error: 'Unable to reach server' }, { status: 503 });
  }
}

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  return handleFollowMutation('POST', slug);
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  return handleFollowMutation('DELETE', slug);
}
