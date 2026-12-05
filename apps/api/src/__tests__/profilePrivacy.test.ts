import { describe, expect, it } from 'vitest';
import { ProfileProjectVisibility, ProjectShowcasePolicy } from '@prisma/client';
import { resolveEffectiveVisibility } from '../services/profilePrivacy.service.js';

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
