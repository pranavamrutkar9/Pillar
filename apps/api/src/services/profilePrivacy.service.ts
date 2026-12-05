import { ProfileProjectVisibility, ProjectShowcasePolicy } from '@prisma/client';

export function resolveEffectiveVisibility(
  showcasePolicy: ProjectShowcasePolicy,
  userVisibility?: ProfileProjectVisibility
): ProfileProjectVisibility {
  const preference = userVisibility ?? ProfileProjectVisibility.PRIVATE;

  switch (showcasePolicy) {
    case ProjectShowcasePolicy.NONE:
      return ProfileProjectVisibility.PRIVATE;
    case ProjectShowcasePolicy.ANONYMIZED_ONLY:
      return preference === ProfileProjectVisibility.PUBLIC
        ? ProfileProjectVisibility.ANONYMIZED
        : preference;
    case ProjectShowcasePolicy.PUBLIC_ALLOWED:
      return preference;
  }
}
