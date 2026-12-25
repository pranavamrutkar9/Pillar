import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockFindUnique = vi.fn();
const mockUpdate = vi.fn();
const mockProjectFindMany = vi.fn();
const mockInvalidateProjectShowcases = vi.fn();

vi.mock('../db/client.js', () => ({
  prisma: {
    githubRepository: {
      findUnique: (...args: unknown[]) => mockFindUnique(...args),
      update: (...args: unknown[]) => mockUpdate(...args),
    },
    project: {
      findMany: (...args: unknown[]) => mockProjectFindMany(...args),
    },
  },
}));

vi.mock('../events/eventBus.js', () => ({
  emit: vi.fn(async () => true),
}));

vi.mock('../services/showcaseCache.service.js', () => ({
  showcaseCacheService: {
    invalidateProjectShowcases: (...args: unknown[]) => mockInvalidateProjectShowcases(...args),
  },
}));

import { githubService } from '../services/github.service.js';

describe('githubService repository webhook handler', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockInvalidateProjectShowcases.mockResolvedValue(true);
  });

  it('updates visibility to private and purges linked project showcases on privatized', async () => {
    mockFindUnique.mockResolvedValue({ id: 'repo_internal_1' });
    mockProjectFindMany.mockResolvedValue([{ id: 'proj_1' }, { id: 'proj_2' }]);

    await githubService.processWebhookEvent('repository', {
      action: 'privatized',
      repository: {
        id: 987654321,
        name: 'apollo',
        full_name: 'acme/apollo',
        private: true,
      },
    });

    expect(mockFindUnique).toHaveBeenCalledWith({
      where: { githubRepoId: '987654321' },
      select: { id: true },
    });
    expect(mockUpdate).toHaveBeenCalledWith({
      where: { id: 'repo_internal_1' },
      data: { visibility: 'private' },
    });
    expect(mockProjectFindMany).toHaveBeenCalledWith({
      where: { githubRepositoryId: 'repo_internal_1' },
      select: { id: true },
    });
    expect(mockInvalidateProjectShowcases).toHaveBeenCalledWith(['proj_1', 'proj_2']);
  });

  it('updates visibility to public and purges linked project showcases on publicized', async () => {
    mockFindUnique.mockResolvedValue({ id: 'repo_internal_2' });
    mockProjectFindMany.mockResolvedValue([{ id: 'proj_3' }]);

    await githubService.processWebhookEvent('repository', {
      action: 'publicized',
      repository: {
        id: 112233,
        name: 'beacon',
        full_name: 'acme/beacon',
        private: false,
      },
    });

    expect(mockUpdate).toHaveBeenCalledWith({
      where: { id: 'repo_internal_2' },
      data: { visibility: 'public' },
    });
    expect(mockInvalidateProjectShowcases).toHaveBeenCalledWith(['proj_3']);
  });

  it('updates fullName/name/owner and purges linked project showcases on renamed', async () => {
    mockFindUnique.mockResolvedValue({ id: 'repo_internal_3' });
    mockProjectFindMany.mockResolvedValue([{ id: 'proj_4' }]);

    await githubService.processWebhookEvent('repository', {
      action: 'renamed',
      repository: {
        id: 445566,
        name: 'beacon-v2',
        full_name: 'acme-org/beacon-v2',
        owner: { login: 'acme-org' },
      },
    });

    expect(mockUpdate).toHaveBeenCalledWith({
      where: { id: 'repo_internal_3' },
      data: {
        fullName: 'acme-org/beacon-v2',
        owner: 'acme-org',
        name: 'beacon-v2',
      },
    });
    expect(mockInvalidateProjectShowcases).toHaveBeenCalledWith(['proj_4']);
  });

  it('no-ops cleanly when repository is untracked or action is unhandled', async () => {
    mockFindUnique.mockResolvedValue(null);

    await githubService.processWebhookEvent('repository', {
      action: 'privatized',
      repository: { id: 999999, full_name: 'acme/untracked' },
    });

    await githubService.processWebhookEvent('repository', {
      action: 'edited',
      repository: { id: 123, full_name: 'acme/something' },
    });

    expect(mockUpdate).not.toHaveBeenCalled();
    expect(mockInvalidateProjectShowcases).not.toHaveBeenCalled();
  });
});
