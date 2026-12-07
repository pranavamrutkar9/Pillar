import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { profileCacheService } from '../services/profileCache.service.js';

describe('profileCacheService', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.stubEnv('FRONTEND_URL', 'http://localhost:3000');
    vi.stubEnv('INTERNAL_API_SECRET', 'super-secret-value-123');
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('lowercases, filters invalid handles, dedupes, and POSTs to the revalidate endpoint', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ revalidated: 2 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await profileCacheService.invalidateHandles([
      '  Alice_Dev ',
      'alice_dev',
      'bad.handle',
      '-leading',
      'ab',
      'BOB-1',
      null,
      undefined,
      '',
    ]);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://localhost:3000/api/revalidate/profile');
    expect(init.method).toBe('POST');
    expect(init.headers['x-revalidate-secret']).toBe('super-secret-value-123');
    expect(JSON.parse(init.body as string)).toEqual({
      usernames: ['alice_dev', 'bob-1'],
    });
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it('skips fetch when no valid handles remain', async () => {
    const fetchMock = vi.fn();
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await profileCacheService.invalidateHandles(['bad.handle', 'x', '', null]);

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('does not throw on fetch rejection and logs a warning without payload or secret', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error('connect ECONNREFUSED'));
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    await expect(
      profileCacheService.invalidateHandles(['alice_dev'])
    ).resolves.toBeUndefined();

    expect(warnSpy).toHaveBeenCalledTimes(1);
    const msg = String(warnSpy.mock.calls[0][0]);
    expect(msg).not.toContain('alice_dev');
    expect(msg).not.toContain('super-secret-value-123');
  });

  it('does not throw on AbortSignal timeout or non-OK response and omits secret/payload from warning', async () => {
    const timeoutErr = Object.assign(new Error('The operation was aborted due to timeout'), {
      name: 'TimeoutError',
    });
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(timeoutErr)
      .mockResolvedValueOnce(new Response('Unauthorized', { status: 401 }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    await expect(
      profileCacheService.invalidateHandles(['alice_dev'])
    ).resolves.toBeUndefined();
    await expect(
      profileCacheService.invalidateHandles(['bob_dev'])
    ).resolves.toBeUndefined();

    expect(warnSpy).toHaveBeenCalledTimes(2);
    for (const call of warnSpy.mock.calls) {
      const msg = String(call[0]);
      expect(msg).not.toContain('alice_dev');
      expect(msg).not.toContain('bob_dev');
      expect(msg).not.toContain('super-secret-value-123');
    }
  });
});
