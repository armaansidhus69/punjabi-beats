export type ShareCardKind = 'song' | 'album' | 'playlist' | 'stats';

export interface ShareCardPayload {
  kind: ShareCardKind;
  title: string;
  subtitle: string;
  artwork?: string;
  url?: string;
}

function escXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildShareCardSvg(card: ShareCardPayload, bgColor = '#16161B'): string {
  const badge = card.kind.toUpperCase();
  return `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1000" viewBox="0 0 800 1000">
  <rect width="800" height="1000" rx="40" fill="${escXml(bgColor)}" />
  <rect x="80" y="90" width="640" height="560" rx="28" fill="rgba(255,255,255,0.08)" />
  <text x="80" y="720" fill="#FA243C" font-family="sans-serif" font-size="22" font-weight="700" letter-spacing="3">${escXml(badge)}</text>
  <text x="80" y="780" fill="#FFFFFF" font-family="sans-serif" font-size="44" font-weight="800">${escXml(card.title)}</text>
  <text x="80" y="835" fill="#C8C8D2" font-family="sans-serif" font-size="28" font-weight="500">${escXml(card.subtitle)}</text>
  <text x="80" y="930" fill="#FFFFFF" font-family="sans-serif" font-size="22" opacity="0.65">Punjabi Beats</text>
</svg>`;
}
