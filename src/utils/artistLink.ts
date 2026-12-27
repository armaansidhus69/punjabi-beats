/** Extracts the primary artist name for `/artist` navigation. */
export function extractPrimaryArtist(artist: string | null | undefined): string {
  if (!artist || typeof artist !== 'string') return '';
  const first = artist.split(',')[0]?.trim() ?? '';
  return first || artist.trim();
}
