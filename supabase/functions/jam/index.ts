// Supabase Edge Function: Jam WebSocket server
// Deploy with: supabase functions deploy jam --no-verify-jwt

interface JamTrack {
  id: string;
  title: string;
  artist: string;
  duration_ms: number;
  artwork?: string | null;
  stream_url?: string | null;
}

interface JamParticipant {
  user_id: string;
  name: string;
  is_host: boolean;
  is_cohost?: boolean;
}

interface JamChatMessage {
  id: string;
  user_id: string;
  user_name: string;
  is_host: boolean;
  text: string;
  timestamp: number;
  reply_to?: { id: string; user_name: string; text: string } | null;
}

interface Room {
  code: string;
  mode: "host_only" | "collaborative";
  participants: Map<string, { info: JamParticipant; ws: WebSocket }>;
  playback: {
    current_track: JamTrack | null;
    position_ms: number;
    server_time_ms: number;
    is_playing: boolean;
    queue: JamTrack[];
    revision: number;
  };
  chat_history: JamChatMessage[];
}

const rooms = new Map<string, Room>();

function makeCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return rooms.has(code) ? makeCode() : code;
}

function send(ws: WebSocket, type: string, payload?: unknown) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ type, payload }));
  }
}

function broadcast(room: Room, type: string, payload: unknown, exceptUserId?: string) {
  for (const [uid, p] of room.participants.entries()) {
    if (uid !== exceptUserId) {
      send(p.ws, type, payload);
    }
  }
}

const MAX_PARTICIPANTS_PER_ROOM = 25;
const STARTED_AT = Date.now();

function logEdge(level: "info" | "warn" | "error", event: string, context?: Record<string, unknown>) {
  const line = JSON.stringify({
    timestamp: new Date().toISOString(),
    level,
    env: Deno.env.get("DENO_DEPLOYMENT_ID") ? "production" : "development",
    service: "jam-edge",
    event,
    ...(context ?? {}),
  });
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.info(line);
}

async function verifySupabaseJwt(req: Request): Promise<string | null> {
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  if (!supabaseUrl || !anonKey) return crypto.randomUUID();

  const authHeader = req.headers.get("authorization") || "";
  const headerToken = authHeader.toLowerCase().startsWith("bearer ")
    ? authHeader.slice(7).trim()
    : "";
  const queryToken = new URL(req.url).searchParams.get("token")?.trim() || "";
  const token = queryToken || headerToken;
  if (!token) return null;

  try {
    const res = await fetch(`${supabaseUrl}/auth/v1/user`, {
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${token}`,
      },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { id?: string };
    return typeof data.id === "string" && data.id ? data.id : null;
  } catch {
    return null;
  }
}

Deno.serve(async (req) => {
  const reqId = req.headers.get("x-request-id")?.trim() || crypto.randomUUID().slice(0, 8);
  const url = new URL(req.url);
  if (url.pathname.endsWith("/health")) {
    return new Response(
      JSON.stringify({ status: "ok", service: "jam-edge", rooms: rooms.size, uptime_ms: Date.now() - STARTED_AT }),
      { status: 200, headers: { "Content-Type": "application/json", "X-Request-ID": reqId } },
    );
  }
  if (req.headers.get("upgrade")?.toLowerCase() !== "websocket") {
    return new Response("Expected WebSocket", { status: 426, headers: { "X-Request-ID": reqId } });
  }

  const verifiedUserId = await verifySupabaseJwt(req);
  if (!verifiedUserId) {
    logEdge("warn", "auth.unauthorized", { requestId: reqId });
    return new Response("Unauthorized", { status: 401, headers: { "X-Request-ID": reqId } });
  }

  const { socket, response } = Deno.upgradeWebSocket(req);
  const userId = verifiedUserId;
  let currentRoom: Room | null = null;

  socket.onmessage = (event) => {
    let msg: { type?: string; payload?: Record<string, unknown> };
    try {
      msg = JSON.parse(String(event.data));
    } catch {
      logEdge("warn", "ws.invalid_json", { requestId: reqId, userId });
      return;
    }

    const type = msg.type;
    const payload = msg.payload ?? {};

    if (type === "ping") {
      send(socket, "pong", {
        client_time_ms: typeof msg.payload === "number" ? msg.payload : (payload.client_time_ms ?? Date.now()),
        server_time_ms: Date.now(),
      });
      return;
    }

    if (type === "create_room") {
      const requestedCode = String(payload.room_code || "").trim().toUpperCase();
      const validRequested = /^[A-Z0-9]{4,8}$/.test(requestedCode) ? requestedCode : "";
      const existingRoom = validRequested ? rooms.get(validRequested) : undefined;
      const name = String(payload.name || "Host");
      const mode = payload.room_mode === "collaborative" ? "collaborative" : "host_only";
      const participant: JamParticipant = { user_id: userId, name, is_host: true };

      if (existingRoom) {
        existingRoom.participants.set(userId, { info: participant, ws: socket });
        currentRoom = existingRoom;
        logEdge("info", "audit.room_restored", { requestId: reqId, userId, roomCode: existingRoom.code, mode: existingRoom.mode });
        send(socket, "sync_state", {
          room_code: existingRoom.code,
          user_id: userId,
          name,
          is_host: true,
          room_mode: existingRoom.mode,
          playback: existingRoom.playback,
          participants: Array.from(existingRoom.participants.values()).map((p) => p.info),
          chat_history: existingRoom.chat_history,
        });
        return;
      }

      const code = validRequested || makeCode();
      logEdge("info", "audit.room_created", { requestId: reqId, userId, roomCode: code, mode, restoredFromClient: Boolean(validRequested) });
      const seedPb = (payload.playback && typeof payload.playback === "object")
        ? (payload.playback as Partial<Room["playback"]>)
        : null;
      const room: Room = {
        code,
        mode,
        participants: new Map([[userId, { info: participant, ws: socket }]]),
        playback: {
          current_track: seedPb?.current_track ?? null,
          position_ms: typeof seedPb?.position_ms === "number" ? seedPb.position_ms : 0,
          server_time_ms: Date.now(),
          is_playing: Boolean(seedPb?.is_playing),
          queue: Array.isArray(seedPb?.queue) ? seedPb.queue : [],
          revision: 0,
        },
        chat_history: [],
      };
      rooms.set(code, room);
      currentRoom = room;

      send(socket, "sync_state", {
        room_code: code,
        user_id: userId,
        name,
        is_host: true,
        room_mode: mode,
        playback: room.playback,
        participants: [participant],
        chat_history: [],
      });
      return;
    }

    if (type === "join_room") {
      const code = String(payload.room_code || "").toUpperCase();
      const room = rooms.get(code);
      if (!room) {
        send(socket, "error", { code: "ROOM_NOT_FOUND", message: "Room not found." });
        return;
      }
      if (room.participants.size >= MAX_PARTICIPANTS_PER_ROOM) {
        send(socket, "error", { code: "ROOM_FULL", message: "Room is full." });
        return;
      }
      const name = String(payload.name || "Guest");
      const participant: JamParticipant = { user_id: userId, name, is_host: false };
      room.participants.set(userId, { info: participant, ws: socket });
      currentRoom = room;
      logEdge("info", "audit.room_joined", { requestId: reqId, userId, roomCode: room.code });

      send(socket, "sync_state", {
        room_code: room.code,
        user_id: userId,
        name,
        is_host: false,
        room_mode: room.mode,
        playback: room.playback,
        participants: Array.from(room.participants.values()).map((p) => p.info),
        chat_history: room.chat_history,
      });
      broadcast(room, "participant_joined", participant, userId);
      return;
    }

    if (!currentRoom) {
      send(socket, "error", { code: "NOT_IN_ROOM", message: "Join or create a room first." });
      return;
    }

    const me = currentRoom.participants.get(userId)?.info;
    if (!me) return;

    if (type === "send_chat") {
      const text = String(payload.text || "").trim();
      if (!text) return;
      const chatMsg: JamChatMessage = {
        id: crypto.randomUUID(),
        user_id: userId,
        user_name: me.name,
        is_host: me.is_host,
        text,
        timestamp: Date.now(),
        reply_to: null,
      };
      currentRoom.chat_history.push(chatMsg);
      if (currentRoom.chat_history.length > 100) currentRoom.chat_history.shift();
      broadcast(currentRoom, "chat_message", chatMsg);
      return;
    }

    const canControl = currentRoom.mode === "collaborative" || me.is_host || me.is_cohost;
    if (!canControl) {
      send(socket, "error", { code: "FORBIDDEN", message: "Only the host can control playback." });
      return;
    }

    if (type === "suggest_track" && payload.track) {
      currentRoom.playback.queue.push(payload.track as JamTrack);
      currentRoom.playback.server_time_ms = Date.now();
      currentRoom.playback.revision += 1;
      broadcast(currentRoom, "queue_updated", { queue: currentRoom.playback.queue });
      return;
    }

    if (type === "queue_update" && Array.isArray(payload.tracks)) {
      currentRoom.playback.queue = payload.tracks as JamTrack[];
      currentRoom.playback.server_time_ms = Date.now();
      currentRoom.playback.revision += 1;
      broadcast(currentRoom, "queue_updated", { queue: currentRoom.playback.queue });
      return;
    }

    if (type === "playback_action") {
      const action = String(payload.action || "");
      if (action === "change_track" && (payload.track || payload.current_track)) {
        currentRoom.playback.current_track = (payload.track ?? payload.current_track) as JamTrack;
        currentRoom.playback.is_playing = true;
        currentRoom.playback.position_ms = typeof payload.position_ms === "number" ? payload.position_ms : 0;
      } else if (action === "play") {
        currentRoom.playback.is_playing = true;
      } else if (action === "pause") {
        currentRoom.playback.is_playing = false;
      } else if (action === "seek") {
        // position_ms updated below
      } else if (action === "skip_next" && currentRoom.playback.queue.length > 0) {
        currentRoom.playback.current_track = currentRoom.playback.queue.shift() ?? null;
        currentRoom.playback.is_playing = true;
        currentRoom.playback.position_ms = 0;
      }
      if (typeof payload.position_ms === "number" && action !== "skip_next") {
        currentRoom.playback.position_ms = payload.position_ms;
      }
      currentRoom.playback.server_time_ms = Date.now();
      currentRoom.playback.revision += 1;
      broadcast(currentRoom, "sync_playback", { ...currentRoom.playback, action });
      return;
    }

    if (type === "sync_playback" || type === "play" || type === "pause" || type === "seek" || type === "set_track") {
      if (payload.current_track !== undefined) {
        currentRoom.playback.current_track = payload.current_track as JamTrack | null;
      }
      if (typeof payload.position_ms === "number") {
        currentRoom.playback.position_ms = payload.position_ms;
      }
      if (typeof payload.is_playing === "boolean") {
        currentRoom.playback.is_playing = payload.is_playing;
      }
      if (Array.isArray(payload.queue)) {
        currentRoom.playback.queue = payload.queue as JamTrack[];
      }
      currentRoom.playback.server_time_ms = Date.now();
      currentRoom.playback.revision += 1;
      broadcast(currentRoom, "sync_playback", { ...currentRoom.playback, action: type });
      return;
    }

    if (type === "update_queue" && Array.isArray(payload.queue)) {
      currentRoom.playback.queue = payload.queue as JamTrack[];
      broadcast(currentRoom, "queue_updated", { queue: currentRoom.playback.queue });
    }
  };

  socket.onclose = () => {
    if (!currentRoom) return;
    currentRoom.participants.delete(userId);
    logEdge("info", "audit.room_left", { requestId: reqId, userId, roomCode: currentRoom.code, remaining: currentRoom.participants.size });
    broadcast(currentRoom, "participant_left", { user_id: userId });
    if (currentRoom.participants.size === 0) {
      rooms.delete(currentRoom.code);
    }
  };

  return response;
});
