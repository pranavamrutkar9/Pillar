import { ImageResponse } from 'next/og';
import {
  isCuid,
  isValidProjectSlugFormat,
  normalizeProjectSlug,
  RESERVED_PROJECT_SLUGS,
} from '@/lib/projectSlug';
import { getPublicShowcase } from '@/lib/showcaseApi';

export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';
export const alt = 'Pillar Project Showcase';

function truncateText(text: string, maxLen: number): string {
  const trimmed = text.trim();
  if (trimmed.length <= maxLen) return trimmed;
  return `${trimmed.slice(0, maxLen - 3).trimEnd()}...`;
}

function renderGenericCard() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          backgroundColor: '#09090b',
          color: '#fafafa',
          padding: '64px',
          fontFamily: 'sans-serif',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '12px',
            fontSize: '28px',
            fontWeight: 700,
            color: '#10b981',
          }}
        >
          <span>Pillar</span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <div style={{ fontSize: '58px', fontWeight: 700, lineHeight: 1.1 }}>
            Project Showcase
          </div>
          <div style={{ fontSize: '28px', color: '#a1a1aa', lineHeight: 1.4 }}>
            Verified engineering milestones, tech stack, and shipped project progress.
          </div>
        </div>

        <div style={{ fontSize: '22px', color: '#71717a' }}>pillar</div>
      </div>
    ),
    { ...size }
  );
}

export default async function OpenGraphImage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const { projectId: rawParam } = await params;

  if (isCuid(rawParam)) {
    return renderGenericCard();
  }

  const normalized = normalizeProjectSlug(rawParam);
  if (!isValidProjectSlugFormat(normalized) || RESERVED_PROJECT_SLUGS.has(normalized)) {
    return renderGenericCard();
  }

  const result = await getPublicShowcase(normalized);
  if (result.kind !== 'ok') {
    return renderGenericCard();
  }

  const { overview, techStack, milestones } = result.data;
  const projectName = truncateText(overview.name, 52);
  const topTech = techStack.slice(0, 3);
  const milestoneCount = milestones.visible ? milestones.items.length : null;

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          backgroundColor: '#09090b',
          color: '#fafafa',
          padding: '60px 64px',
          fontFamily: 'sans-serif',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <span style={{ fontSize: '26px', fontWeight: 700, color: '#10b981' }}>Pillar</span>
          <span
            style={{
              fontSize: '20px',
              fontWeight: 600,
              color: '#34d399',
              backgroundColor: '#064e3b',
              border: '1px solid #065f46',
              borderRadius: '9999px',
              padding: '6px 18px',
            }}
          >
            {overview.status}
          </span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <div style={{ display: 'flex', fontSize: '60px', fontWeight: 700, lineHeight: 1.1 }}>
            {projectName}
          </div>
          {milestoneCount !== null && (
            <div style={{ display: 'flex', fontSize: '26px', color: '#a1a1aa' }}>
              {`${milestoneCount} verified ${milestoneCount === 1 ? 'milestone' : 'milestones'} shipped`}
            </div>
          )}
        </div>

        <div style={{ display: 'flex', gap: '14px', minHeight: '46px', alignItems: 'center' }}>
          {topTech.map((tech) => (
            <div
              key={tech}
              style={{
                display: 'flex',
                padding: '10px 20px',
                borderRadius: '9999px',
                backgroundColor: '#18181b',
                border: '1px solid #27272a',
                fontSize: '22px',
                color: '#e4e4e7',
              }}
            >
              {truncateText(tech, 24)}
            </div>
          ))}
        </div>
      </div>
    ),
    { ...size }
  );
}
