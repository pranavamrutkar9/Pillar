import { describe, expect, it } from 'vitest';
import { ProfileProjectVisibility, ProjectShowcasePolicy } from '@prisma/client';
import {
  allowedVisibilitiesForPolicy,
  clampVisibility,
  maxVisibilityForPolicy,
  resolveEffectiveVisibility,
} from '../services/profilePrivacy.service.js';

describe('resolveEffectiveVisibility', () => {
  const cases: Array<{
    policy: ProjectShowcasePolicy;
    preference: ProfileProjectVisibility | undefined;
    expected: ProfileProjectVisibility;
  }> = [
    // PUBLIC_ALLOWED
    {
      policy: ProjectShowcasePolicy.PUBLIC_ALLOWED,
      preference: ProfileProjectVisibility.PUBLIC,
      expected: ProfileProjectVisibility.PUBLIC,
    },
    {
      policy: ProjectShowcasePolicy.PUBLIC_ALLOWED,
      preference: ProfileProjectVisibility.ANONYMIZED,
      expected: ProfileProjectVisibility.ANONYMIZED,
    },
    {
      policy: ProjectShowcasePolicy.PUBLIC_ALLOWED,
      preference: ProfileProjectVisibility.PRIVATE,
      expected: ProfileProjectVisibility.PRIVATE,
    },
    {
      policy: ProjectShowcasePolicy.PUBLIC_ALLOWED,
      preference: undefined,
      expected: ProfileProjectVisibility.PRIVATE,
    },

    // ANONYMIZED_ONLY
    {
      policy: ProjectShowcasePolicy.ANONYMIZED_ONLY,
      preference: ProfileProjectVisibility.PUBLIC,
      expected: ProfileProjectVisibility.ANONYMIZED,
    },
    {
      policy: ProjectShowcasePolicy.ANONYMIZED_ONLY,
      preference: ProfileProjectVisibility.ANONYMIZED,
      expected: ProfileProjectVisibility.ANONYMIZED,
    },
    {
      policy: ProjectShowcasePolicy.ANONYMIZED_ONLY,
      preference: ProfileProjectVisibility.PRIVATE,
      expected: ProfileProjectVisibility.PRIVATE,
    },
    {
      policy: ProjectShowcasePolicy.ANONYMIZED_ONLY,
      preference: undefined,
      expected: ProfileProjectVisibility.PRIVATE,
    },

    // NONE
    {
      policy: ProjectShowcasePolicy.NONE,
      preference: ProfileProjectVisibility.PUBLIC,
      expected: ProfileProjectVisibility.PRIVATE,
    },
    {
      policy: ProjectShowcasePolicy.NONE,
      preference: ProfileProjectVisibility.ANONYMIZED,
      expected: ProfileProjectVisibility.PRIVATE,
    },
    {
      policy: ProjectShowcasePolicy.NONE,
      preference: ProfileProjectVisibility.PRIVATE,
      expected: ProfileProjectVisibility.PRIVATE,
    },
    {
      policy: ProjectShowcasePolicy.NONE,
      preference: undefined,
      expected: ProfileProjectVisibility.PRIVATE,
    },
  ];

  it.each(cases)(
    'resolves ($policy, $preference) -> $expected',
    ({ policy, preference, expected }) => {
      expect(resolveEffectiveVisibility(policy, preference)).toBe(expected);
    }
  );
});

describe('clampVisibility', () => {
  const table: Array<{
    policy: ProjectShowcasePolicy;
    visibility: ProfileProjectVisibility;
    expected: ProfileProjectVisibility;
  }> = [
    { policy: ProjectShowcasePolicy.NONE, visibility: ProfileProjectVisibility.PUBLIC, expected: ProfileProjectVisibility.PRIVATE },
    { policy: ProjectShowcasePolicy.NONE, visibility: ProfileProjectVisibility.ANONYMIZED, expected: ProfileProjectVisibility.PRIVATE },
    { policy: ProjectShowcasePolicy.NONE, visibility: ProfileProjectVisibility.PRIVATE, expected: ProfileProjectVisibility.PRIVATE },
    { policy: ProjectShowcasePolicy.ANONYMIZED_ONLY, visibility: ProfileProjectVisibility.PUBLIC, expected: ProfileProjectVisibility.ANONYMIZED },
    { policy: ProjectShowcasePolicy.ANONYMIZED_ONLY, visibility: ProfileProjectVisibility.ANONYMIZED, expected: ProfileProjectVisibility.ANONYMIZED },
    { policy: ProjectShowcasePolicy.ANONYMIZED_ONLY, visibility: ProfileProjectVisibility.PRIVATE, expected: ProfileProjectVisibility.PRIVATE },
    { policy: ProjectShowcasePolicy.PUBLIC_ALLOWED, visibility: ProfileProjectVisibility.PUBLIC, expected: ProfileProjectVisibility.PUBLIC },
    { policy: ProjectShowcasePolicy.PUBLIC_ALLOWED, visibility: ProfileProjectVisibility.ANONYMIZED, expected: ProfileProjectVisibility.ANONYMIZED },
    { policy: ProjectShowcasePolicy.PUBLIC_ALLOWED, visibility: ProfileProjectVisibility.PRIVATE, expected: ProfileProjectVisibility.PRIVATE },
  ];

  it.each(table)(
    'clamps ($policy, $visibility) -> $expected',
    ({ policy, visibility, expected }) => {
      expect(clampVisibility(policy, visibility)).toBe(expected);
    }
  );
});

describe('maxVisibilityForPolicy & allowedVisibilitiesForPolicy', () => {
  it('returns max and allowed visibilities for each showcase policy', () => {
    expect(maxVisibilityForPolicy(ProjectShowcasePolicy.NONE)).toBe(ProfileProjectVisibility.PRIVATE);
    expect(allowedVisibilitiesForPolicy(ProjectShowcasePolicy.NONE)).toEqual([
      ProfileProjectVisibility.PRIVATE,
    ]);

    expect(maxVisibilityForPolicy(ProjectShowcasePolicy.ANONYMIZED_ONLY)).toBe(
      ProfileProjectVisibility.ANONYMIZED
    );
    expect(allowedVisibilitiesForPolicy(ProjectShowcasePolicy.ANONYMIZED_ONLY)).toEqual([
      ProfileProjectVisibility.PRIVATE,
      ProfileProjectVisibility.ANONYMIZED,
    ]);

    expect(maxVisibilityForPolicy(ProjectShowcasePolicy.PUBLIC_ALLOWED)).toBe(
      ProfileProjectVisibility.PUBLIC
    );
    expect(allowedVisibilitiesForPolicy(ProjectShowcasePolicy.PUBLIC_ALLOWED)).toEqual([
      ProfileProjectVisibility.PRIVATE,
      ProfileProjectVisibility.ANONYMIZED,
      ProfileProjectVisibility.PUBLIC,
    ]);
  });
});
