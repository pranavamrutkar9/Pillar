import { ProfileProjectVisibility, ProjectShowcasePolicy } from '@prisma/client';

export function maxVisibilityForPolicy(
  showcasePolicy: ProjectShowcasePolicy
): ProfileProjectVisibility {
  switch (showcasePolicy) {
    case ProjectShowcasePolicy.NONE:
      return ProfileProjectVisibility.PRIVATE;
    case ProjectShowcasePolicy.ANONYMIZED_ONLY:
      return ProfileProjectVisibility.ANONYMIZED;
    case ProjectShowcasePolicy.PUBLIC_ALLOWED:
      return ProfileProjectVisibility.PUBLIC;
  }
}

export function clampVisibility(
  showcasePolicy: ProjectShowcasePolicy,
  visibility: ProfileProjectVisibility
): ProfileProjectVisibility {
  switch (showcasePolicy) {
    case ProjectShowcasePolicy.NONE:
      return ProfileProjectVisibility.PRIVATE;
    case ProjectShowcasePolicy.ANONYMIZED_ONLY:
      return visibility === ProfileProjectVisibility.PUBLIC
        ? ProfileProjectVisibility.ANONYMIZED
        : visibility;
    case ProjectShowcasePolicy.PUBLIC_ALLOWED:
      return visibility;
  }
}

export function allowedVisibilitiesForPolicy(
  showcasePolicy: ProjectShowcasePolicy
): ProfileProjectVisibility[] {
  switch (showcasePolicy) {
    case ProjectShowcasePolicy.NONE:
      return [ProfileProjectVisibility.PRIVATE];
    case ProjectShowcasePolicy.ANONYMIZED_ONLY:
      return [ProfileProjectVisibility.PRIVATE, ProfileProjectVisibility.ANONYMIZED];
    case ProjectShowcasePolicy.PUBLIC_ALLOWED:
      return [
        ProfileProjectVisibility.PRIVATE,
        ProfileProjectVisibility.ANONYMIZED,
        ProfileProjectVisibility.PUBLIC,
      ];
  }
}

export function resolveEffectiveVisibility(
  showcasePolicy: ProjectShowcasePolicy,
  userVisibility?: ProfileProjectVisibility
): ProfileProjectVisibility {
  return clampVisibility(showcasePolicy, userVisibility ?? ProfileProjectVisibility.PRIVATE);
}
