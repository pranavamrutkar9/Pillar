import { describe, expect, it } from 'vitest';
import { ProfileProjectVisibility } from '@prisma/client';
import {
  updateTechStackSchema,
  updateUserMeSchema,
  upsertProjectPrivacySchema,
} from '../validators/profile.schema.js';

describe('updateUserMeSchema', () => {
  it('trims valid name within 1..60 characters', () => {
    const res = updateUserMeSchema.safeParse({ name: '  Pranav Amrutkar  ' });
    expect(res.success).toBe(true);
    if (res.success) {
      expect(res.data.name).toBe('Pranav Amrutkar');
    }

    expect(updateUserMeSchema.safeParse({ name: 'A' }).success).toBe(true);
    expect(updateUserMeSchema.safeParse({ name: 'a'.repeat(60) }).success).toBe(true);
  });

  it('rejects empty/whitespace-only, >60 char, and control-character names', () => {
    expect(updateUserMeSchema.safeParse({ name: '' }).success).toBe(false);
    expect(updateUserMeSchema.safeParse({ name: '   ' }).success).toBe(false);
    expect(updateUserMeSchema.safeParse({ name: 'a'.repeat(61) }).success).toBe(false);
    expect(updateUserMeSchema.safeParse({ name: 'Bad\nName' }).success).toBe(false);
    expect(updateUserMeSchema.safeParse({ name: 'Bad\x00Name' }).success).toBe(false);
  });

  it('accepts https avatarUrl and null, rejects http, javascript:, data:, and >500 chars', () => {
    expect(
      updateUserMeSchema.safeParse({ avatarUrl: 'https://avatars.githubusercontent.com/u/1?v=4' })
        .success
    ).toBe(true);
    expect(updateUserMeSchema.safeParse({ avatarUrl: null }).success).toBe(true);

    expect(updateUserMeSchema.safeParse({ avatarUrl: 'http://example.com/a.png' }).success).toBe(
      false
    );
    expect(updateUserMeSchema.safeParse({ avatarUrl: 'javascript:alert(1)' }).success).toBe(false);
    expect(
      updateUserMeSchema.safeParse({ avatarUrl: 'data:image/png;base64,iVBORw0=' }).success
    ).toBe(false);
    expect(
      updateUserMeSchema.safeParse({ avatarUrl: `https://example.com/${'a'.repeat(490)}` }).success
    ).toBe(false);
  });

  it('rejects a body containing username', () => {
    const res = updateUserMeSchema.safeParse({ name: 'Pranav', username: 'other' });
    expect(res.success).toBe(false);
  });
});

describe('updateTechStackSchema', () => {
  it('trims items and dedupes case-insensitively keeping first spelling', () => {
    const res = updateTechStackSchema.safeParse({
      techStack: [
        '  TypeScript  ',
        'typescript',
        'Node.js',
        'NODE.JS',
        'C++',
        'C#',
        'PostgreSQL',
      ],
    });
    expect(res.success).toBe(true);
    if (res.success) {
      expect(res.data.techStack).toEqual(['TypeScript', 'Node.js', 'C++', 'C#', 'PostgreSQL']);
    }
  });

  it('enforces max 15 items, length 1..30, and allowed character regex', () => {
    expect(
      updateTechStackSchema.safeParse({
        techStack: Array.from({ length: 16 }, (_, i) => `Tech${i}`),
      }).success
    ).toBe(false);
    expect(updateTechStackSchema.safeParse({ techStack: ['   '] }).success).toBe(false);
    expect(updateTechStackSchema.safeParse({ techStack: ['a'.repeat(31)] }).success).toBe(false);
    expect(updateTechStackSchema.safeParse({ techStack: ['.hidden'] }).success).toBe(false);
    expect(updateTechStackSchema.safeParse({ techStack: ['React<script>'] }).success).toBe(false);
  });
});

describe('upsertProjectPrivacySchema', () => {
  it('requires all 7 fields', () => {
    expect(
      upsertProjectPrivacySchema.safeParse({
        visibility: ProfileProjectVisibility.PUBLIC,
        showRole: true,
        showIssues: true,
        showAdrs: true,
        showPullRequests: true,
        showModules: true,
        includeInHeatmap: true,
      }).success
    ).toBe(true);

    expect(
      upsertProjectPrivacySchema.safeParse({
        visibility: ProfileProjectVisibility.PUBLIC,
        showRole: true,
      }).success
    ).toBe(false);
  });
});
