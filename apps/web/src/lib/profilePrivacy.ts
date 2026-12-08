export type ProjectShowcasePolicy = 'NONE' | 'ANONYMIZED_ONLY' | 'PUBLIC_ALLOWED';
export type ProfileProjectVisibility = 'PRIVATE' | 'ANONYMIZED' | 'PUBLIC';

export interface UserMeRecord {
  id: string;
  email: string;
  name: string | null;
  username: string | null;
  avatarUrl: string | null;
  githubUsername: string | null;
  isProfilePublic: boolean;
  hasValidHandle: boolean;
  handleChangesRemaining: number;
  previousHandles: string[];
  createdAt: string;
  _count?: {
    workspaceMembers: number;
    projectMembers: number;
    issuesAssigned: number;
    issuesCreated: number;
    comments: number;
  };
}

export interface ProjectPrivacyFlags {
  showRole: boolean;
  showIssues: boolean;
  showAdrs: boolean;
  showPullRequests: boolean;
  showModules: boolean;
  includeInHeatmap: boolean;
}

export interface ProjectPrivacyRecord extends ProjectPrivacyFlags {
  projectId: string;
  workspaceId: string;
  isWorkspaceAdmin: boolean;
  isProjectAdmin: boolean;
  name: string;
  slug: string;
  showcasePolicy: ProjectShowcasePolicy;
  visibility: ProfileProjectVisibility;
  effectiveVisibility: ProfileProjectVisibility;
  allowedVisibilities: ProfileProjectVisibility[];
}

export interface ProjectPrivacyUpdatePayload extends ProjectPrivacyFlags {
  visibility: ProfileProjectVisibility;
}

export const SHOWCASE_POLICY_ORDER: Record<ProjectShowcasePolicy, number> = {
  NONE: 0,
  ANONYMIZED_ONLY: 1,
  PUBLIC_ALLOWED: 2,
};

export const SHOWCASE_POLICY_OPTIONS: ReadonlyArray<{
  value: ProjectShowcasePolicy;
  label: string;
  description: string;
}> = [
  {
    value: 'NONE',
    label: 'Private only (NONE)',
    description: 'Members cannot include this project on their public profiles.',
  },
  {
    value: 'ANONYMIZED_ONLY',
    label: 'Anonymized only (ANONYMIZED_ONLY)',
    description: 'Members can show metrics and tech stack anonymously without project name or slug.',
  },
  {
    value: 'PUBLIC_ALLOWED',
    label: 'Public allowed (PUBLIC_ALLOWED)',
    description: 'Members may opt in to show the project name, slug, tech stack, and selected metrics.',
  },
];

export const VISIBILITY_LABELS: Record<ProfileProjectVisibility, string> = {
  PRIVATE: 'Private (Hidden)',
  ANONYMIZED: 'Anonymized',
  PUBLIC: 'Public',
};

export const SHOWCASE_POLICY_BADGES: Record<ProjectShowcasePolicy, string> = {
  NONE: 'Workspace policy: Private only',
  ANONYMIZED_ONLY: 'Workspace policy: Anonymized only',
  PUBLIC_ALLOWED: 'Workspace policy: Public allowed',
};

export const PRIVACY_FLAG_OPTIONS: ReadonlyArray<{
  key: keyof ProjectPrivacyFlags;
  label: string;
  previewLabel: string;
}> = [
  { key: 'showRole', label: 'Show role', previewLabel: 'your role' },
  { key: 'showIssues', label: 'Issues closed', previewLabel: 'closed issues' },
  { key: 'showAdrs', label: 'ADRs & RFCs authored', previewLabel: 'ADRs and RFCs' },
  { key: 'showPullRequests', label: 'Pull requests', previewLabel: 'pull requests' },
  { key: 'showModules', label: 'Modules owned', previewLabel: 'owned modules' },
  { key: 'includeInHeatmap', label: 'Include in heatmap', previewLabel: 'heatmap activity' },
];

export const MAX_TECH_STACK_ITEMS = 15;
export const MAX_TECH_STACK_LENGTH = 30;
export const TECH_STACK_ITEM_REGEX = /^[A-Za-z0-9][A-Za-z0-9 .+#_-]*$/;
const HANDLE_FORMAT_REGEX = /^[a-z0-9](?:[a-z0-9_-]*[a-z0-9])?$/;

export function normalizeHandleInput(raw: string): string {
  return raw.trim().toLowerCase();
}

export function validateHandleFormatClient(raw: string): {
  valid: boolean;
  normalized: string;
  error?: string;
} {
  const normalized = normalizeHandleInput(raw);
  if (normalized.length < 3 || normalized.length > 30 || !HANDLE_FORMAT_REGEX.test(normalized)) {
    return {
      valid: false,
      normalized,
      error:
        'Must be 3–30 characters, lowercase letters or numbers, with optional internal hyphens or underscores.',
    };
  }
  return { valid: true, normalized };
}

export function validateTechStackChipClient(
  raw: string,
  existing: string[]
): { valid: boolean; value: string; error?: string } {
  const value = raw.trim();
  if (!value) {
    return { valid: false, value, error: 'Enter a technology name.' };
  }
  if (value.length > MAX_TECH_STACK_LENGTH) {
    return {
      valid: false,
      value,
      error: `Must be at most ${MAX_TECH_STACK_LENGTH} characters.`,
    };
  }
  if (!TECH_STACK_ITEM_REGEX.test(value)) {
    return {
      valid: false,
      value,
      error: 'Start with a letter or number; use only letters, digits, spaces, or . + # _ -.',
    };
  }
  if (existing.some((item) => item.toLowerCase() === value.toLowerCase())) {
    return { valid: false, value, error: `"${value}" is already added.` };
  }
  if (existing.length >= MAX_TECH_STACK_ITEMS) {
    return {
      valid: false,
      value,
      error: `At most ${MAX_TECH_STACK_ITEMS} tech stack tags are allowed.`,
    };
  }
  return { valid: true, value };
}

export function isTighteningShowcasePolicy(
  current: ProjectShowcasePolicy,
  next: ProjectShowcasePolicy
): boolean {
  return SHOWCASE_POLICY_ORDER[next] < SHOWCASE_POLICY_ORDER[current];
}

function formatList(items: string[]): string {
  if (items.length === 0) return '';
  if (items.length === 1) return items[0];
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(', ')}, and ${items[items.length - 1]}`;
}

export function buildPrivacyPreviewSentence(
  params: {
    projectName: string;
    showcasePolicy: ProjectShowcasePolicy;
    visibility: ProfileProjectVisibility;
  } & ProjectPrivacyFlags
): string {
  if (params.showcasePolicy === 'NONE' || params.visibility === 'PRIVATE') {
    return 'Hidden from your public profile, activity heatmap, and skills.';
  }

  const enabled = PRIVACY_FLAG_OPTIONS.filter((opt) => params[opt.key]).map(
    (opt) => opt.previewLabel
  );

  const effective =
    params.showcasePolicy === 'ANONYMIZED_ONLY' && params.visibility === 'PUBLIC'
      ? 'ANONYMIZED'
      : params.visibility;

  const prefix =
    effective === 'ANONYMIZED'
      ? 'Shown anonymously (without project name or slug)'
      : `Shown publicly as "${params.projectName}"`;

  if (enabled.length === 0) {
    return `${prefix} with tech stack only; no metrics, role, or heatmap activity will appear.`;
  }

  return `${prefix} including ${formatList(enabled)}.`;
}
