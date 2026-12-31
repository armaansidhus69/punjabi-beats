export type ShareCardKind = 'song' | 'lyrics' | 'album' | 'playlist' | 'stats';

export const SHARE_CARD_PALETTES = [
  '#7A0E0E', // Maroon (default like Zoozy screenshot)
  '#161618', // Dark
  '#193A8A', // Royal Blue
  '#0D5230', // Forest Green
  '#5B21B6', // Purple
  '#F2EFE9', // Cream
] as const;

export interface ShareCardPayload {
  kind: ShareCardKind;
  title: string;
  subtitle: string;
  artwork?: string;
  lyrics?: string;
  url?: string;
}

function escXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function isLightCardBg(bgColor: string): boolean {
  return bgColor.toUpperCase() === '#F2EFE9';
}

export function buildShareCardSvg(
  card: ShareCardPayload,
  bgColor: string = SHARE_CARD_PALETTES[0],
): string {
  const light = isLightCardBg(bgColor);
  const fg = light ? '#111111' : '#FFFFFF';
  const muted = light ? 'rgba(17,17,17,0.68)' : 'rgba(255,255,255,0.75)';
  const artBg = light ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.12)';

  if (card.kind === 'lyrics' && card.lyrics) {
    const lines = card.lyrics
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .slice(0, 8);
    const tspans = lines
      .map((line, i) => `<tspan x="64" dy="${i === 0 ? 0 : 62}">${escXml(line)}</tspan>`)
      .join('');
    return `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1000" viewBox="0 0 800 1000">
  <rect width="800" height="1000" rx="44" fill="${escXml(bgColor)}" />
  <rect x="64" y="64" width="96" height="96" rx="18" fill="${artBg}" />
  <text x="180" y="108" fill="${fg}" font-family="sans-serif" font-size="34" font-weight="800">${escXml(card.title)}</text>
  <text x="180" y="148" fill="${muted}" font-family="sans-serif" font-size="24" font-weight="600">Song · ${escXml(card.subtitle)}</text>
  <text x="64" y="290" fill="${fg}" font-family="sans-serif" font-size="48" font-weight="800">${tspans}</text>
  <text x="64" y="936" fill="${fg}" font-family="sans-serif" font-size="28" font-weight="800" opacity="0.9">Punjabi Beats</text>
</svg>`;
  }

  const badge = card.kind.toUpperCase();
  return `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1000" viewBox="0 0 800 1000">
  <rect width="800" height="1000" rx="44" fill="${escXml(bgColor)}" />
  <rect x="56" y="56" width="688" height="650" rx="32" fill="${artBg}" />
  ${card.artwork ? `<image href="${escXml(card.artwork)}" x="56" y="56" width="688" height="650" preserveAspectRatio="xMidYMid slice" />` : ''}
  <text x="64" y="758" fill="${muted}" font-family="sans-serif" font-size="22" font-weight="700" letter-spacing="3">${escXml(badge)}</text>
  <text x="64" y="814" fill="${fg}" font-family="sans-serif" font-size="46" font-weight="800">${escXml(card.title)}</text>
  <text x="64" y="862" fill="${muted}" font-family="sans-serif" font-size="28" font-weight="600">${escXml(card.subtitle)}</text>
  <text x="64" y="942" fill="${fg}" font-family="sans-serif" font-size="28" font-weight="800" opacity="0.9">Punjabi Beats</text>
</svg>`;
}
