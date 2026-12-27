export type RadioLanguage = 'global' | 'punjabi' | 'hindi' | 'english';

const MOOD_RULES: { mood: string; pattern: RegExp }[] = [
  { mood: 'sad', pattern: /\b(sad|bewafa|dard|yaad|broken|alone|tears|judai)\b/i },
  { mood: 'romantic', pattern: /\b(love|pyar|ishq|dil|romantic|mohabbat|jaan)\b/i },
  { mood: 'party', pattern: /\b(bhangra|party|club|beat|gaddi|gedi|bass|dance)\b/i },
  { mood: 'chill', pattern: /\b(chill|lofi|slow|night|vibe|acoustic|unplugged)\b/i },
];

const ROTATING_MOODS = ['hits', 'chill', 'party', 'romantic', 'trending'];

export function inferRadioMood(seed: { title?: string; album?: string }): string {
  const haystack = `${seed.title || ''} ${seed.album || ''}`.trim();
  for (const rule of MOOD_RULES) {
    if (rule.pattern.test(haystack)) return rule.mood;
  }
  return 'hits';
}

export function buildRadioQueries(
  seed: { title?: string; artist?: string; album?: string },
  language: RadioLanguage,
  cycle = 0,
): string[] {
  const primaryArtist = (seed.artist || '').split(',')[0].trim();
  const inferredMood = inferRadioMood(seed);
  const mood = cycle === 0 ? inferredMood : ROTATING_MOODS[cycle % ROTATING_MOODS.length];

  const langQueries: Record<RadioLanguage, string[]> = {
    punjabi: [`Punjabi ${mood}`, `latest Punjabi ${mood}`, 'Punjabi trending hits'],
    hindi: [`Hindi ${mood}`, `Bollywood ${mood}`, 'Hindi trending hits'],
    english: [`English ${mood}`, `pop ${mood} hits`, 'global top hits'],
    global: [
      primaryArtist ? `${primaryArtist} ${mood}` : `trending ${mood}`,
      `trending ${mood} hits`,
      'Punjabi & Hindi hits',
    ],
  };

  const out: string[] = [];
  if (primaryArtist && cycle === 0) {
    out.push(primaryArtist);
  } else if (primaryArtist) {
    out.push(`${primaryArtist} similar songs`);
  } else if (seed.title) {
    out.push(seed.title);
  }

  const pool = langQueries[language] ?? langQueries.global;
  out.push(pool[cycle % pool.length]);

  const seen = new Set<string>();
  return out.filter((q) => {
    const key = q.trim().toLowerCase();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function normalizeTrackKey(song: { title: string; artist: string }): string {
  const title = song.title.toLowerCase().replace(/\([^)]*\)|\[[^\]]*\]/g, '').replace(/\s+/g, ' ').trim();
  const artist = (song.artist.split(',')[0] || '').toLowerCase().trim();
  return `${title}::${artist}`;
}

export function dedupeRadioTracks<T extends { id: string; title: string; artist: string }>(
  candidates: T[],
  excludeIds: Iterable<string>,
  limit = 20,
): T[] {
  const blockedIds = new Set<string>(excludeIds);
  const seenKeys = new Set<string>();
  const result: T[] = [];

  for (const song of candidates) {
    if (!song?.id || blockedIds.has(song.id)) continue;
    const key = normalizeTrackKey(song);
    if (seenKeys.has(key)) continue;
    blockedIds.add(song.id);
    seenKeys.add(key);
    result.push(song);
    if (result.length >= limit) break;
  }
  return result;
}
