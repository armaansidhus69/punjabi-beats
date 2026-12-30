export interface LocalAudioCandidate {
  uri: string;
  name: string;
  mimeType?: string;
  durationSec?: number;
}

const NON_MUSIC_PATH_RE =
  /(?:^|[\\/])(ringtones?|alarms?|notifications?|voice[\s_-]*notes?|recordings?|call[\s_-]*recordings?|whatsapp[\s_-]*(?:audio|voice)|system[\s_-]*sounds?)(?:[\\/]|$)/i;

const AUDIO_EXT_RE = /\.(mp3|m4a|flac|aac|ogg|opus|wav)$/i;

export function isMusicAudioFile(
  file: LocalAudioCandidate,
  filterNonMusicAudio: boolean,
): boolean {
  const mime = (file.mimeType ?? '').toLowerCase();
  const hasAudioMime = mime ? mime.startsWith('audio/') : AUDIO_EXT_RE.test(file.name || file.uri);
  if (!hasAudioMime) return false;

  if (!filterNonMusicAudio) return true;

  if (typeof file.durationSec === 'number' && file.durationSec > 0 && file.durationSec < 30) {
    return false;
  }
  const combined = `${file.uri} ${file.name}`;
  if (NON_MUSIC_PATH_RE.test(combined)) return false;
  if (/\.wav$/i.test(file.name || file.uri)) return false;

  return true;
}

export function formatFolderName(uri: string | null): string {
  if (!uri) return 'Not set';
  try {
    const decoded = decodeURIComponent(uri);
    const seg = decoded.split(/[/:]/).filter(Boolean).pop();
    return seg || decoded;
  } catch {
    return uri;
  }
}
