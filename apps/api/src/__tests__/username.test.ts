import { describe, expect, it } from 'vitest';
import { planRename } from '../lib/username.js';

describe('planRename', () => {
  const ownRedirects = [
    { id: 'redir_old_a', previousUsername: 'old_a' },
    { id: 'redir_old_b', previousUsername: 'old_b' },
  ];

  it('returns noop when normalized target equals exact current handle', () => {
    expect(planRename('alice_dev', 'alice_dev', ownRedirects, 0)).toEqual({
      ok: true,
      kind: 'noop',
      normalized: 'alice_dev',
    });
    expect(planRename('alice_dev', '  ALICE_DEV ', ownRedirects, 2)).toEqual({
      ok: true,
      kind: 'noop',
      normalized: 'alice_dev',
    });
  });

  it('returns caseOnly with no redirect when only casing differs', () => {
    expect(planRename('Alice_Dev', 'alice_dev', ownRedirects, 0)).toEqual({
      ok: true,
      kind: 'caseOnly',
      normalized: 'alice_dev',
    });
    expect(planRename('Alice_Dev', 'ALICE_DEV', ownRedirects, 2)).toEqual({
      ok: true,
      kind: 'caseOnly',
      normalized: 'alice_dev',
    });
  });

  it('plans rename with createRedirectFor when changing to a new handle', () => {
    expect(planRename('alice_dev', 'Bob_Dev', ownRedirects, 0)).toEqual({
      ok: true,
      kind: 'rename',
      normalized: 'bob_dev',
      createRedirectFor: 'alice_dev',
    });
    expect(planRename('alice_dev', 'bob_dev', [], 1)).toEqual({
      ok: true,
      kind: 'rename',
      normalized: 'bob_dev',
      createRedirectFor: 'alice_dev',
    });
  });

  it('plans reclaim by deleting the matching own redirect and redirecting the old handle', () => {
    expect(planRename('current_handle', 'OLD_A', ownRedirects, 1)).toEqual({
      ok: true,
      kind: 'rename',
      normalized: 'old_a',
      createRedirectFor: 'current_handle',
      deleteRedirectId: 'redir_old_a',
    });
  });

  it('rejects renames when recentRenameCount >= 2 with 429 even when reclaiming own redirect', () => {
    const res = planRename('alice_dev', 'charlie_dev', ownRedirects, 2);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.status).toBe(429);
    }

    const reclaimBlocked = planRename('alice_dev', 'old_a', ownRedirects, 2);
    expect(reclaimBlocked.ok).toBe(false);
    if (!reclaimBlocked.ok) {
      expect(reclaimBlocked.status).toBe(429);
    }
  });

  it('rejects invalid handle formats with 400', () => {
    for (const bad of ['', 'ab', 'bad.handle', '-start', 'end_', 'a'.repeat(31)]) {
      const res = planRename('alice_dev', bad, ownRedirects, 0);
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.status).toBe(400);
      }
    }
  });

  it('rejects reserved handles with 400', () => {
    for (const reserved of ['admin', 'settings', 'robots.txt', 'api', 'login']) {
      const res = planRename('alice_dev', reserved, ownRedirects, 0);
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.status).toBe(400);
      }
    }
  });
});
