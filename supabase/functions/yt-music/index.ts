// Supabase Edge Function: Cloud YouTube / YouTube Music search & stream resolver
// Deploy with: npx supabase functions deploy yt-music --project-ref zlokwrnztnxwxkwdyeak --no-verify-jwt --yes

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Request-ID",
};

const YT_WEB_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

interface CloudTrack {
  id: string;
  title: string;
  artist: string;
  album: string;
  duration: number;
  artwork: string;
}

function parseDurationSec(raw: string): number {
  const parts = raw.trim().split(":").map((n) => Number.parseInt(n, 10));
  if (parts.some((n) => Number.isNaN(n))) return 0;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
}

function extractRunsText(node: unknown): string {
  if (!node || typeof node !== "object") return "";
  const n = node as { simpleText?: string; runs?: Array<{ text?: string }> };
  if (typeof n.simpleText === "string") return n.simpleText;
  if (Array.isArray(n.runs)) return n.runs.map((r) => r.text ?? "").join("");
  return "";
}

function collectVideoRenderers(obj: unknown, out: CloudTrack[], seen: Set<string>, limit: number) {
  if (!obj || typeof obj !== "object" || out.length >= limit) return;
  if (Array.isArray(obj)) {
    for (const item of obj) {
      if (out.length >= limit) break;
      collectVideoRenderers(item, out, seen, limit);
    }
    return;
  }

  const rec = obj as Record<string, unknown>;
  const vr = rec.videoRenderer as Record<string, unknown> | undefined;
  if (vr && typeof vr.videoId === "string" && !seen.has(vr.videoId)) {
    const id = vr.videoId;
    const title = extractRunsText(vr.title).trim();
    const artist = (
      extractRunsText(vr.ownerText) ||
      extractRunsText(vr.shortBylineText) ||
      extractRunsText(vr.longBylineText) ||
      "YouTube"
    ).trim();
    const durText = extractRunsText(vr.lengthText);
    const duration = parseDurationSec(durText);
    const thumbs = (vr.thumbnail as { thumbnails?: Array<{ url?: string }> } | undefined)?.thumbnails;
    const artwork = thumbs?.[thumbs.length - 1]?.url || `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;

    if (id && title && duration > 0) {
      seen.add(id);
      out.push({
        id: `yt:${id}`,
        title,
        artist: artist.replace(/\s*-\s*Topic$/i, ""),
        album: "",
        duration,
        artwork,
      });
    }
  }

  for (const val of Object.values(rec)) {
    if (out.length >= limit) break;
    if (val && typeof val === "object") {
      collectVideoRenderers(val, out, seen, limit);
    }
  }
}

async function searchYouTubeInnerTube(query: string, limit: number): Promise<CloudTrack[]> {
  const res = await fetch("https://www.youtube.com/youtubei/v1/search?prettyPrint=false", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "User-Agent": YT_WEB_UA,
      Origin: "https://www.youtube.com",
    },
    body: JSON.stringify({
      context: {
        client: {
          clientName: "WEB",
          clientVersion: "2.20241126.01.00",
          hl: "en",
          gl: "IN",
        },
      },
      query,
    }),
  });
  if (!res.ok) throw new Error(`YT search HTTP ${res.status}`);
  const data = await res.json();
  const out: CloudTrack[] = [];
  collectVideoRenderers(data, out, new Set<string>(), limit);
  return out;
}

const PIPED_INSTANCES = [
  "https://pipedapi.kavin.rocks",
  "https://pipedapi.adminforge.de",
];

async function searchPiped(query: string, limit: number): Promise<CloudTrack[]> {
  for (const base of PIPED_INSTANCES) {
    try {
      const res = await fetch(`${base}/search?q=${encodeURIComponent(query)}&filter=music_songs`, {
        headers: { "User-Agent": YT_WEB_UA },
      });
      if (!res.ok) continue;
      const json = (await res.json()) as {
        items?: Array<{
          url?: string;
          title?: string;
          uploaderName?: string;
          duration?: number;
          thumbnail?: string;
        }>;
      };
      const items = Array.isArray(json.items) ? json.items : [];
      const out: CloudTrack[] = [];
      for (const it of items) {
        const m = String(it.url || "").match(/[?&]v=([A-Za-z0-9_-]{6,})/);
        const vid = m?.[1];
        if (!vid || !it.title) continue;
        out.push({
          id: `yt:${vid}`,
          title: it.title,
          artist: (it.uploaderName || "YouTube Music").replace(/\s*-\s*Topic$/i, ""),
          album: "",
          duration: typeof it.duration === "number" && it.duration > 0 ? it.duration : 0,
          artwork: it.thumbnail || `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
        });
        if (out.length >= limit) break;
      }
      if (out.length > 0) return out;
    } catch {
      // try next mirror
    }
  }
  return [];
}

const INVIDIOUS_INSTANCES = [
  "https://inv.nadeko.net",
  "https://invidious.nerdvpn.de",
  "https://yt.artemislena.eu",
];

async function resolveAudioStreamUrl(videoId: string): Promise<string | null> {
  const clients = [
    {
      clientName: "ANDROID_TESTSUITE",
      clientVersion: "1.9",
      androidSdkVersion: 30,
      userAgent: "com.google.android.youtube/1.9 (Linux; U; Android 11) gzip",
    },
    {
      clientName: "TVHTML5_SIMPLY_EMBEDDED_PLAYER",
      clientVersion: "2.0",
      userAgent: YT_WEB_UA,
    },
    {
      clientName: "ANDROID_VR",
      clientVersion: "1.56.21",
      androidSdkVersion: 32,
      userAgent: "com.google.android.apps.youtube.vr.oculus/1.56.21 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip",
    },
    {
      clientName: "IOS",
      clientVersion: "19.29.1",
      deviceMake: "Apple",
      deviceModel: "iPhone16,2",
      osVersion: "17.5.1.21F90",
      userAgent: "com.google.ios.youtube/19.29.1 (iPhone16,2; U; CPU iOS 17_5_1 like Mac OS X)",
    },
  ];

  for (const client of clients) {
    try {
      const res = await fetch("https://www.youtube.com/youtubei/v1/player?prettyPrint=false", {
        method: "POST",
        signal: AbortSignal.timeout(3500),
        headers: {
          "Content-Type": "application/json",
          "User-Agent": client.userAgent,
        },
        body: JSON.stringify({
          context: {
            client,
            thirdParty: { embedUrl: "https://www.youtube.com/" },
          },
          videoId,
          contentCheckOk: true,
          racyCheckOk: true,
        }),
      });
      if (!res.ok) continue;
      const data = (await res.json()) as {
        streamingData?: {
          adaptiveFormats?: Array<{ mimeType?: string; url?: string; bitrate?: number }>;
          formats?: Array<{ mimeType?: string; url?: string; bitrate?: number }>;
        };
      };
      const adaptive = data?.streamingData?.adaptiveFormats ?? [];
      const audioFormats = adaptive
        .filter((f) => f.url && String(f.mimeType || "").startsWith("audio/"))
        .sort((a, b) => (b.bitrate ?? 0) - (a.bitrate ?? 0));
      if (audioFormats[0]?.url) return audioFormats[0].url;
      const fallback = (data?.streamingData?.formats ?? []).find((f) => f.url);
      if (fallback?.url) return fallback.url;
    } catch {
      // try next client
    }
  }

  for (const base of INVIDIOUS_INSTANCES) {
    try {
      const res = await fetch(`${base}/api/v1/videos/${encodeURIComponent(videoId)}`, {
        headers: { "User-Agent": YT_WEB_UA },
      });
      if (!res.ok) continue;
      const data = (await res.json()) as {
        adaptiveFormats?: Array<{ type?: string; url?: string; bitrate?: string | number }>;
      };
      const streams = (data.adaptiveFormats ?? [])
        .filter((f) => f.url && String(f.type || "").startsWith("audio/"))
        .sort((a, b) => Number(b.bitrate ?? 0) - Number(a.bitrate ?? 0));
      if (streams[0]?.url) return streams[0].url;
    } catch {
      // try next
    }
  }

  for (const base of PIPED_INSTANCES) {
    try {
      const res = await fetch(`${base}/streams/${encodeURIComponent(videoId)}`, {
        headers: { "User-Agent": YT_WEB_UA },
      });
      if (!res.ok) continue;
      const data = (await res.json()) as {
        audioStreams?: Array<{ url?: string; bitrate?: number; mimeType?: string }>;
      };
      const streams = (data.audioStreams ?? [])
        .filter((s) => s.url)
        .sort((a, b) => (b.bitrate ?? 0) - (a.bitrate ?? 0));
      if (streams[0]?.url) return streams[0].url;
    } catch {
      // try next
    }
  }

  return null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  const url = new URL(req.url);
  const path = url.pathname;

  if (path.endsWith("/health")) {
    return new Response(JSON.stringify({ status: "ok", service: "yt-music" }), {
      status: 200,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
    });
  }

  if (path.endsWith("/stream")) {
    const rawId = (url.searchParams.get("id") || "").replace(/^yt:/, "").trim();
    if (!/^[A-Za-z0-9_-]{6,20}$/.test(rawId)) {
      return new Response(JSON.stringify({ error: "Invalid video id" }), {
        status: 400,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      });
    }
    const streamUrl = await resolveAudioStreamUrl(rawId);
    if (!streamUrl) {
      return new Response(JSON.stringify({ error: "Stream unavailable" }), {
        status: 502,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      });
    }
    if (url.searchParams.get("format") === "json") {
      return new Response(JSON.stringify({ streamUrl }), {
        status: 200,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      });
    }
    return new Response(null, {
      status: 302,
      headers: { ...CORS_HEADERS, Location: streamUrl },
    });
  }

  // Default: /search or root
  const q = (url.searchParams.get("q") || "").trim();
  const limit = Math.min(30, Math.max(1, Number.parseInt(url.searchParams.get("limit") || "20", 10) || 20));
  if (!q) {
    return new Response(JSON.stringify({ items: [] }), {
      status: 200,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
    });
  }

  try {
    let items = await searchYouTubeInnerTube(q, limit);
    if (items.length === 0) {
      items = await searchPiped(q, limit);
    }
    return new Response(JSON.stringify({ items }), {
      status: 200,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
    });
  } catch (err) {
    const items = await searchPiped(q, limit);
    if (items.length > 0) {
      return new Response(JSON.stringify({ items }), {
        status: 200,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      });
    }
    return new Response(JSON.stringify({ items: [], error: err instanceof Error ? err.message : "Search failed" }), {
      status: 502,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
    });
  }
});
