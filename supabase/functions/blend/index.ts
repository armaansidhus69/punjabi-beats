// Supabase Edge Function: Shared Blend Playlist (multi-friend live collaborative playlist)
// Persists blends in Supabase Storage bucket "shared-blends" using auto-injected service role key.

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Request-ID",
};

const BUCKET = "shared-blends";
const MAX_MEMBERS = 10;
let bucketEnsured = false;

interface BlendSong {
  id: string;
  title: string;
  artist: string;
  album: string;
  duration: number;
  artwork: string;
  streamUrl: string;
  addedBy?: string;
  addedAt?: number;
}

interface SharedBlendDoc {
  code: string;
  name: string;
  owner?: string;
  members: string[];
  songs: BlendSong[];
  updatedAt: number;
}

function getSupabaseEnv() {
  const url = Deno.env.get("SUPABASE_URL") || "";
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  return { url, key };
}

async function ensureBucket() {
  if (bucketEnsured) return;
  const { url, key } = getSupabaseEnv();
  if (!url || !key) throw new Error("Missing Supabase env");
  const res = await fetch(`${url}/storage/v1/bucket`, {
    method: "POST",
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ id: BUCKET, name: BUCKET, public: false }),
  });
  // 200 created or 409 already exists
  if (res.ok || res.status === 409 || res.status === 400) {
    bucketEnsured = true;
  }
}

async function loadBlend(code: string): Promise<SharedBlendDoc | null> {
  const { url, key } = getSupabaseEnv();
  const res = await fetch(`${url}/storage/v1/object/${BUCKET}/${code}.json`, {
    headers: { apikey: key, Authorization: `Bearer ${key}` },
  });
  if (!res.ok) return null;
  try {
    return (await res.json()) as SharedBlendDoc;
  } catch {
    return null;
  }
}

async function saveBlend(doc: SharedBlendDoc): Promise<void> {
  await ensureBucket();
  const { url, key } = getSupabaseEnv();
  const res = await fetch(`${url}/storage/v1/object/${BUCKET}/${doc.code}.json`, {
    method: "POST",
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      "x-upsert": "true",
    },
    body: JSON.stringify(doc),
  });
  if (!res.ok) {
    throw new Error(`Storage save failed (${res.status})`);
  }
}

function makeBlendCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "";
  for (let i = 0; i < 6; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

function jsonRes(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  const url = new URL(req.url);
  const path = url.pathname;

  if (path.endsWith("/health")) {
    return jsonRes({ status: "ok", service: "blend" });
  }

  try {
    if (path.endsWith("/get") && req.method === "GET") {
      const code = (url.searchParams.get("code") || "").trim().toUpperCase();
      if (!/^[A-Z0-9]{4,10}$/.test(code)) return jsonRes({ error: "Invalid code" }, 400);
      const doc = await loadBlend(code);
      if (!doc) return jsonRes({ error: "Blend not found" }, 404);
      if (!doc.owner && doc.members.length > 0) doc.owner = doc.members[0];
      return jsonRes({ blend: doc });
    }

    if (req.method !== "POST") {
      return jsonRes({ error: "Method not allowed" }, 405);
    }

    const body = (await req.json()) as Record<string, unknown>;

    if (path.endsWith("/create")) {
      const name = String(body.name || "Friends Blend").trim().slice(0, 60) || "Friends Blend";
      const member = String(body.member || "Friend 1").trim().slice(0, 32) || "Friend 1";
      const rawSongs = Array.isArray(body.songs) ? (body.songs as BlendSong[]) : [];
      const seen = new Set<string>();
      const songs: BlendSong[] = [];
      for (const s of rawSongs) {
        if (!s?.id || seen.has(s.id)) continue;
        seen.add(s.id);
        songs.push({ ...s, addedBy: s.addedBy || member, addedAt: s.addedAt || Date.now() });
      }
      const code = makeBlendCode();
      const doc: SharedBlendDoc = {
        code,
        name,
        owner: member,
        members: [member],
        songs,
        updatedAt: Date.now(),
      };
      await saveBlend(doc);
      return jsonRes({ blend: doc });
    }

    if (path.endsWith("/join")) {
      const code = String(body.code || "").trim().toUpperCase();
      const member = String(body.member || "Friend 2").trim().slice(0, 32) || "Friend 2";
      const doc = await loadBlend(code);
      if (!doc) return jsonRes({ error: "Blend not found" }, 404);
      if (!doc.owner && doc.members.length > 0) doc.owner = doc.members[0];
      if (!doc.members.includes(member)) {
        if (doc.members.length >= MAX_MEMBERS) {
          return jsonRes({ error: `Blend is full (max ${MAX_MEMBERS} collaborators)` }, 400);
        }
        doc.members.push(member);
        doc.updatedAt = Date.now();
        await saveBlend(doc);
      }
      return jsonRes({ blend: doc });
    }

    if (path.endsWith("/add")) {
      const code = String(body.code || "").trim().toUpperCase();
      const addedBy = String(body.addedBy || "Friend").trim().slice(0, 32) || "Friend";
      const song = body.song as BlendSong | undefined;
      if (!song?.id) return jsonRes({ error: "Invalid song" }, 400);
      const doc = await loadBlend(code);
      if (!doc) return jsonRes({ error: "Blend not found" }, 404);
      if (!doc.members.includes(addedBy) && doc.members.length < MAX_MEMBERS) {
        doc.members.push(addedBy);
      }
      if (!doc.songs.some((s) => s.id === song.id)) {
        doc.songs.unshift({ ...song, addedBy, addedAt: Date.now() });
        doc.updatedAt = Date.now();
        await saveBlend(doc);
      }
      return jsonRes({ blend: doc });
    }

    if (path.endsWith("/remove")) {
      const code = String(body.code || "").trim().toUpperCase();
      const songId = String(body.songId || "").trim();
      const doc = await loadBlend(code);
      if (!doc) return jsonRes({ error: "Blend not found" }, 404);
      doc.songs = doc.songs.filter((s) => s.id !== songId);
      doc.updatedAt = Date.now();
      await saveBlend(doc);
      return jsonRes({ blend: doc });
    }

    return jsonRes({ error: "Not found" }, 404);
  } catch (err) {
    return jsonRes({ error: err instanceof Error ? err.message : "Blend error" }, 500);
  }
});
