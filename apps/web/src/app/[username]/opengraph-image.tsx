import { ImageResponse } from 'next/og';
import { getProfile } from '@/lib/profileApi';

export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';
export const alt = 'Pillar Developer Profile';

const HANDLE_REGEX = /^[a-z0-9](?:[a-z0-9_-]*[a-z0-9])?$/;

function parseValidHandle(raw: string): string | null {
  const normalized = raw.trim().toLowerCase();
  if (normalized.length < 3 || normalized.length > 30 || !HANDLE_REGEX.test(normalized)) {
    return null;
  }
  return normalized;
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
            Engineering Proof of Work
          </div>
          <div style={{ fontSize: '28px', color: '#a1a1aa', lineHeight: 1.4 }}>
            Verified contributions, architectural decisions, and inferred developer skills.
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
  params: Promise<{ username: string }>;
}) {
  const { username } = await params;
  const handle = parseValidHandle(username);
  if (!handle) {
    return renderGenericCard();
  }

  const profile = await getProfile(handle);
  if (profile.kind !== 'ok') {
    return renderGenericCard();
  }

  const { user, totals, skills } = profile.data;
  const adrsAndRfcs = totals.adrsAuthored + totals.rfcsAuthored;
  const topSkills = skills.slice(0, 3).map((s) => s.name);
  const showSeparateHandle = user.displayName.trim() !== user.username;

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
          <span style={{ fontSize: '22px', color: '#71717a' }}>Engineering Profile</span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {showSeparateHandle ? (
            <>
              <div style={{ display: 'flex', fontSize: '56px', fontWeight: 700, lineHeight: 1.1 }}>
                {user.displayName}
              </div>
              <div style={{ display: 'flex', fontSize: '30px', color: '#a1a1aa' }}>
                {`@${user.username}`}
              </div>
            </>
          ) : (
            <div style={{ display: 'flex', fontSize: '56px', fontWeight: 700, lineHeight: 1.1 }}>
              {`@${user.username}`}
            </div>
          )}
        </div>

        <div style={{ display: 'flex', gap: '24px' }}>
          <div
            style={{
              flex: 1,
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
              backgroundColor: '#18181b',
              border: '1px solid #27272a',
              borderRadius: '16px',
              padding: '24px 28px',
            }}
          >
            <span style={{ fontSize: '44px', fontWeight: 700, color: '#fafafa' }}>
              {String(totals.issuesClosed)}
            </span>
            <span style={{ fontSize: '22px', color: '#a1a1aa' }}>Issues closed</span>
          </div>

          <div
            style={{
              flex: 1,
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
              backgroundColor: '#18181b',
              border: '1px solid #27272a',
              borderRadius: '16px',
              padding: '24px 28px',
            }}
          >
            <span style={{ fontSize: '44px', fontWeight: 700, color: '#fafafa' }}>
              {String(adrsAndRfcs)}
            </span>
            <span style={{ fontSize: '22px', color: '#a1a1aa' }}>ADRs &amp; RFCs</span>
          </div>

          <div
            style={{
              flex: 1,
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
              backgroundColor: '#18181b',
              border: '1px solid #27272a',
              borderRadius: '16px',
              padding: '24px 28px',
            }}
          >
            <span style={{ fontSize: '44px', fontWeight: 700, color: '#fafafa' }}>
              {String(totals.prsMerged)}
            </span>
            <span style={{ fontSize: '22px', color: '#a1a1aa' }}>PRs merged</span>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '14px', minHeight: '46px', alignItems: 'center' }}>
          {topSkills.map((skillName) => (
            <div
              key={skillName}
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
              {skillName}
            </div>
          ))}
        </div>
      </div>
    ),
    { ...size }
  );
}
