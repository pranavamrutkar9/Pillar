import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockUserFindFirst = vi.fn();
const mockRedirectFindFirst = vi.fn();

vi.mock('../db/client.js', () => ({
  prisma: {
    user: {
      findFirst: (...args: unknown[]) => mockUserFindFirst(...args),
    },
    usernameRedirect: {
      findFirst: (...args: unknown[]) => mockRedirectFindFirst(...args),
    },
  },
}));

import { profileService } from '../services/profile.service.js';

describe('profileService redirect lookup', () => {
  beforeEach(() => {
    mockUserFindFirst.mockReset();
    mockRedirectFindFirst.mockReset();
  });

  it('returns REDIRECT with target handle when redirect points to a public valid user', async () => {
    mockUserFindFirst.mockResolvedValue(null);
    mockRedirectFindFirst.mockResolvedValue({
      user: {
        username: 'new_handle',
        isProfilePublic: true,
      },
    });

    const profileRes = await profileService.getPublicProfile('OLD_Handle');
    const activityRes = await profileService.getPublicActivity('OLD_Handle', 2025);

    expect(profileRes).toEqual({ status: 'REDIRECT', username: 'new_handle' });
    expect(activityRes).toEqual({ status: 'REDIRECT', username: 'new_handle' });
    expect(mockRedirectFindFirst).toHaveBeenCalledWith({
      where: {
        previousUsername: { equals: 'old_handle', mode: 'insensitive' },
      },
      select: {
        user: {
          select: {
            username: true,
            isProfilePublic: true,
          },
        },
      },
    });
  });

  it('returns null (404) when redirect points to a private user so new handle is never leaked', async () => {
    mockUserFindFirst.mockResolvedValue(null);
    mockRedirectFindFirst.mockResolvedValue({
      user: {
        username: 'secret_new_handle',
        isProfilePublic: false,
      },
    });

    await expect(profileService.getPublicProfile('old_handle')).resolves.toBeNull();
    await expect(profileService.getPublicActivity('old_handle')).resolves.toBeNull();
  });

  it('returns null (404) when redirect target has invalid username or redirect does not exist', async () => {
    mockUserFindFirst.mockResolvedValue(null);
    mockRedirectFindFirst
      .mockResolvedValueOnce({
        user: { username: 'bad.handle', isProfilePublic: true },
      })
      .mockResolvedValueOnce(null);

    await expect(profileService.getPublicProfile('old_handle')).resolves.toBeNull();
    await expect(profileService.getPublicActivity('unknown_old')).resolves.toBeNull();
  });
});
