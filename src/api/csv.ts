import type { SpotifyTrack } from './spotify';

export class CsvParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CsvParseError';
  }
}

export interface CsvTrackRow {
  index: number;
  track: SpotifyTrack;
  issue?: string;
}

/** RFC-4180 CSV parser supporting BOM, CRLF, quoted commas/newlines, and escaped quotes (`""`). */
function parseCsvRecords(raw: string): string[][] {
  const text = raw.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (inQuotes) {
    throw new CsvParseError('CSV has an unclosed quote.');
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows.filter((r) => r.some((cell) => cell.trim().length > 0));
}

function splitExportifyArtists(raw: string): string[] {
  const normalized = raw.replace(/\u00a0/g, ' ').trim();
  if (!normalized) return [];
  const sep = normalized.includes(',') ? ',' : ';';
  return normalized.split(sep).map((a) => a.trim()).filter(Boolean);
}

/** Parses an Exportify CSV string into ordered `CsvTrackRow` items without silently skipping rows. */
export function parseExportifyCsv(raw: string): CsvTrackRow[] {
  const records = parseCsvRecords(raw);
  if (records.length === 0) {
    throw new CsvParseError('CSV file is empty.');
  }

  const headers = records[0].map((h) => h.trim().toLowerCase());
  const titleIdx = headers.findIndex((h) => h === 'track name');
  const artistIdx = headers.findIndex((h) => h === 'artist name(s)' || h === 'artist names' || h === 'artist name');
  const durationIdx = headers.findIndex((h) => h === 'duration (ms)' || h === 'duration_ms');

  if (titleIdx === -1 || artistIdx === -1) {
    throw new CsvParseError(
      'Missing required Exportify columns: "Track Name" and "Artist Name(s)".',
    );
  }

  const dataRows = records.slice(1);
  if (dataRows.length === 0) {
    throw new CsvParseError('CSV has headers but no song rows.');
  }

  return dataRows.map((cols, index) => {
    const title = (cols[titleIdx] ?? '').replace(/\u00a0/g, ' ').trim();
    const artistRaw = (cols[artistIdx] ?? '').replace(/\u00a0/g, ' ').trim();
    const artists = splitExportifyArtists(artistRaw);
    const durationMs = durationIdx >= 0 ? Number(cols[durationIdx] ?? 0) : 0;
    const durationSec = Number.isFinite(durationMs) && durationMs > 0 ? Math.round(durationMs / 1000) : 0;

    if (!title) {
      return {
        index,
        track: { title: '', artist: artistRaw, artists, durationSec },
        issue: `Missing Track Name on row ${index + 2}`,
      };
    }

    return {
      index,
      track: { title, artist: artistRaw, artists, durationSec },
    };
  });
}
