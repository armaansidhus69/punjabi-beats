import type { Song } from './saavn';

export interface PodcastEpisode {
  id: string;
  title: string;
  description: string;
  pubDate: string;
  durationSec: number;
  audioUrl: string;
  artwork?: string;
}

export interface PodcastShow {
  id: string;
  title: string;
  author: string;
  description: string;
  artwork: string;
  feedUrl: string;
  episodes: PodcastEpisode[];
}

export interface PodcastFeedSeed {
  id: string;
  title: string;
  author: string;
  artwork: string;
  feedUrl: string;
  color: string;
}

export const PODCAST_FEEDS: PodcastFeedSeed[] = [
  {
    id: 'pod-npr-music',
    title: 'All Songs Considered',
    author: 'NPR Music',
    artwork: 'https://media.npr.org/assets/img/2024/01/11/all-songs-considered_sq-4e2c2f1b7b7c6d7a9c8e2a1b3c4d5e6f7a8b9c0d.jpg',
    feedUrl: 'https://feeds.npr.org/510019/podcast.xml',
    color: '#1D4ED8',
  },
  {
    id: 'pod-song-exploder',
    title: 'Song Exploder',
    author: 'Hrishikesh Hirway',
    artwork: 'https://f.prxu.org/song-exploder/images/5b8e3e1c-4a6b-4b2e-9c1a-2e3f4a5b6c7d/SongExploder_Cover.jpg',
    feedUrl: 'https://feed.songexploder.net/SongExploder',
    color: '#7C3AED',
  },
  {
    id: 'pod-bbc-music',
    title: 'BBC Music Introducing',
    author: 'BBC Radio',
    artwork: 'https://ichef.bbci.co.uk/images/ic/1200x1200/p08b4f2h.jpg',
    feedUrl: 'https://podcasts.files.bbci.co.uk/p02nrw76.rss',
    color: '#B91C1C',
  },
];

function stripCdataAndTags(raw: string): string {
  return raw
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function extractTag(block: string, tag: string): string {
  const re = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i');
  const m = block.match(re);
  return m ? stripCdataAndTags(m[1]) : '';
}

function parseDurationSec(raw: string): number {
  const trimmed = raw.trim();
  if (!trimmed) return 0;
  if (/^\d+$/.test(trimmed)) return Number(trimmed);
  const parts = trimmed.split(':').map((p) => Number(p));
  if (parts.some((n) => !Number.isFinite(n))) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return 0;
}

export function parsePodcastRss(
  xml: string,
  feedUrl: string,
  fallbackTitle = 'Podcast',
  fallbackAuthor = 'Podcast Show',
  fallbackArtwork = '',
): PodcastShow {
  const channelMatch = xml.match(/<channel[^>]*>([\s\S]*?)<\/channel>/i);
  const channelBody = channelMatch ? channelMatch[1] : xml;
  const headerPart = channelBody.split(/<item[\s>]/i)[0] ?? channelBody;

  const title = extractTag(headerPart, 'title') || fallbackTitle;
  const author = extractTag(headerPart, 'itunes:author') || fallbackAuthor;
  const description = extractTag(headerPart, 'description') || extractTag(headerPart, 'itunes:summary');
  const imageMatch =
    headerPart.match(/<itunes:image[^>]+href=["']([^"']+)["']/i) ||
    headerPart.match(/<image[^>]*>[\s\S]*?<url[^>]*>([^<]+)<\/url>/i);
  const artwork = imageMatch?.[1]?.trim() || fallbackArtwork;

  const itemMatches = channelBody.match(/<item[\s>][\s\S]*?<\/item>/gi) ?? [];
  const episodes: PodcastEpisode[] = [];

  for (let i = 0; i < itemMatches.length && episodes.length < 25; i++) {
    const item = itemMatches[i];
    const encMatch = item.match(/<enclosure[^>]+url=["']([^"']+)["']/i);
    const audioUrl = encMatch?.[1]?.trim() ?? '';
    if (!audioUrl) continue;

    const epTitle = extractTag(item, 'title') || `Episode ${i + 1}`;
    const epDesc = extractTag(item, 'description') || extractTag(item, 'itunes:summary');
    const pubDate = extractTag(item, 'pubDate');
    const durationSec = parseDurationSec(extractTag(item, 'itunes:duration'));
    const epImgMatch = item.match(/<itunes:image[^>]+href=["']([^"']+)["']/i);
    const guid = extractTag(item, 'guid') || `${feedUrl}#${i}`;

    episodes.push({
      id: `pod:${guid}`,
      title: epTitle,
      description: epDesc,
      pubDate,
      durationSec,
      audioUrl,
      artwork: epImgMatch?.[1]?.trim() || artwork,
    });
  }

  return {
    id: feedUrl,
    title,
    author,
    description,
    artwork,
    feedUrl,
    episodes,
  };
}

export function episodeToSong(ep: PodcastEpisode, show: Pick<PodcastShow, 'title' | 'author' | 'artwork'>): Song {
  return {
    id: ep.id,
    title: ep.title,
    artist: show.author || show.title,
    album: show.title,
    duration: ep.durationSec || 1800,
    artwork: ep.artwork || show.artwork || '',
    streamUrl: ep.audioUrl,
  };
}

export async function fetchPodcastShow(seed: PodcastFeedSeed): Promise<PodcastShow> {
  const res = await fetch(seed.feedUrl);
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  const xml = await res.text();
  return parsePodcastRss(xml, seed.feedUrl, seed.title, seed.author, seed.artwork);
}
