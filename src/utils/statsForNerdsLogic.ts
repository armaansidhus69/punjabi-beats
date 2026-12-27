export interface TrackNerdsStats {
  source: string;
  format: string;
  bitrate: string;
  duration: string;
  host: string;
}

function formatSeconds(sec: number | undefined): string {
  if (typeof sec !== 'number' || !Number.isFinite(sec) || sec <= 0) {
    return 'Unavailable';
  }
  const whole = Math.round(sec);
  const m = Math.floor(whole / 60);
  const s = whole % 60;
  return `${m}:${String(s).padStart(2, '0')} (${whole}s)`;
}

function parseSource(id: string, streamUrl: string): string {
  const lowId = id.toLowerCase();
  const lowUrl = streamUrl.toLowerCase();
  if (lowId.startsWith('yt_') || lowUrl.includes('youtube') || lowUrl.includes('innertube') || lowUrl.includes('googlevideo')) {
    return 'YouTube';
  }
  if (lowUrl.includes('audius')) return 'Audius';
  if (lowUrl.startsWith('file://')) return 'Local';
  if (lowUrl.includes('saavn') || lowUrl.includes('jiosaavn') || lowUrl.includes('aac.saavncdn')) {
    return 'Saavn';
  }
  if (lowUrl) return 'Stream';
  return 'Unavailable';
}

function parseFormat(streamUrl: string): string {
  if (!streamUrl) return 'Unavailable';
  try {
    const u = new URL(streamUrl);
    const mime = u.searchParams.get('mime');
    if (mime) {
      const sub = mime.split('/')[1]?.split(';')[0]?.trim();
      if (sub) return sub.toUpperCase();
    }
    const extMatch = u.pathname.match(/\.([a-z0-9]{2,5})$/i);
    if (extMatch) return extMatch[1].toUpperCase();
  } catch {
    const extMatch = streamUrl.match(/\.([a-z0-9]{2,5})(?:\?|$)/i);
    if (extMatch) return extMatch[1].toUpperCase();
  }
  return 'Unavailable';
}

function parseBitrate(streamUrl: string): string {
  if (!streamUrl) return 'Unavailable';
  try {
    const u = new URL(streamUrl);
    const qpRate = u.searchParams.get('abr') || u.searchParams.get('bitrate');
    if (qpRate && /^\d+$/.test(qpRate)) {
      return `${qpRate} kbps`;
    }
    const pathMatch = u.pathname.match(/_(\d{2,3})\.[a-z0-9]{2,5}$/i);
    if (pathMatch) {
      return `${pathMatch[1]} kbps`;
    }
  } catch {
    const rawMatch = streamUrl.match(/_(\d{2,3})\.[a-z0-9]{2,5}(?:\?|$)/i);
    if (rawMatch) return `${rawMatch[1]} kbps`;
  }
  return 'Unavailable';
}

function parseHost(streamUrl: string): string {
  if (!streamUrl) return 'Unavailable';
  if (streamUrl.startsWith('file://')) return 'Device storage';
  try {
    return new URL(streamUrl).host || 'Unavailable';
  } catch {
    return 'Unavailable';
  }
}

export function extractTrackNerdsStats(song: {
  id?: string;
  streamUrl?: string;
  duration?: number;
}): TrackNerdsStats {
  const id = (song.id || '').trim();
  const streamUrl = (song.streamUrl || '').trim();
  return {
    source: parseSource(id, streamUrl),
    format: parseFormat(streamUrl),
    bitrate: parseBitrate(streamUrl),
    duration: formatSeconds(song.duration),
    host: parseHost(streamUrl),
  };
}
