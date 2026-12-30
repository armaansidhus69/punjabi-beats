export interface PlaybackBridgeStatus {
  available: boolean;
  platform: 'android' | 'windows' | 'web';
  bridge: string;
  activeRequests: number;
  clients: string[];
}

export interface PlaybackBridgeTrack {
  id: string;
  title: string;
  artist: string;
  album: string;
  duration: number;
  artwork: string;
}

export interface PlaybackBridgeStream {
  url: string;
  mimeType: string;
  client: string;
}

interface ElectronBridgeApi {
  getBridgeStatus?: () => Promise<PlaybackBridgeStatus>;
  searchYouTube?: (query: string, limit?: number) => Promise<PlaybackBridgeTrack[]>;
  resolveYouTubeStream?: (videoId: string) => Promise<string | null>;
}

interface ExpoNativeBridgeApi {
  getStatus?: () => Promise<PlaybackBridgeStatus>;
  search?: (query: string, limit: number, requestId: string) => Promise<PlaybackBridgeTrack[]>;
  resolveStream?: (videoId: string, requestId: string) => Promise<PlaybackBridgeStream | null>;
  cancelRequest?: (requestId: string) => boolean;
  cancelAll?: () => number;
}

function getElectronApi(): ElectronBridgeApi | null {
  const api = (globalThis as { electronAPI?: ElectronBridgeApi }).electronAPI;
  return api ?? null;
}

function getAndroidExpoBridge(): ExpoNativeBridgeApi | null {
  try {
    const rn = require('react-native') as { Platform?: { OS?: string } };
    if (rn.Platform?.OS !== 'android') return null;
    const mod = require('../../modules/innertubex-bridge') as {
      InnerTubeXBridge?: ExpoNativeBridgeApi | null;
    };
    return mod.InnerTubeXBridge ?? null;
  } catch {
    return null;
  }
}

export async function getPlaybackBridgeStatus(): Promise<PlaybackBridgeStatus> {
  const androidBridge = getAndroidExpoBridge();
  if (androidBridge?.getStatus) {
    try {
      return await androidBridge.getStatus();
    } catch {
      // fall through
    }
  }
  const electronApi = getElectronApi();
  if (electronApi?.getBridgeStatus) {
    try {
      return await electronApi.getBridgeStatus();
    } catch {
      // fall through
    }
  }
  return {
    available: Boolean(electronApi?.resolveYouTubeStream),
    platform: electronApi ? 'windows' : 'web',
    bridge: electronApi ? 'electron-ipc' : 'js-fetch',
    activeRequests: 0,
    clients: ['VISIONOS', 'ANDROID_VR', 'IOS', 'TVHTML5_SIMPLY_EMBEDDED_PLAYER'],
  };
}

export async function searchViaPlaybackBridge(
  query: string,
  limit = 10,
  requestId = `srch_${Date.now()}`,
): Promise<PlaybackBridgeTrack[]> {
  const q = query.trim();
  if (!q) return [];
  const androidBridge = getAndroidExpoBridge();
  if (androidBridge?.search) {
    try {
      return await androidBridge.search(q, limit, requestId);
    } catch {
      return [];
    }
  }
  const electronApi = getElectronApi();
  if (electronApi?.searchYouTube) {
    try {
      return await electronApi.searchYouTube(q, limit);
    } catch {
      return [];
    }
  }
  return [];
}

export async function resolveStreamViaPlaybackBridge(
  videoId: string,
  requestId = `res_${Date.now()}`,
): Promise<PlaybackBridgeStream | null> {
  const cleanId = videoId.replace(/^yt:/, '').trim();
  if (!cleanId) return null;

  const androidBridge = getAndroidExpoBridge();
  if (androidBridge?.resolveStream) {
    try {
      return await androidBridge.resolveStream(cleanId, requestId);
    } catch {
      return null;
    }
  }

  const electronApi = getElectronApi();
  if (electronApi?.resolveYouTubeStream) {
    try {
      const url = await electronApi.resolveYouTubeStream(cleanId);
      if (url) return { url, mimeType: 'audio/mp4', client: 'electron-ipc' };
    } catch {
      return null;
    }
  }

  return null;
}

export function cancelPlaybackBridgeRequest(requestId: string): boolean {
  const androidBridge = getAndroidExpoBridge();
  if (androidBridge?.cancelRequest) {
    try {
      return androidBridge.cancelRequest(requestId);
    } catch {
      return false;
    }
  }
  return false;
}

export function cancelAllPlaybackBridgeRequests(): number {
  const androidBridge = getAndroidExpoBridge();
  if (androidBridge?.cancelAll) {
    try {
      return androidBridge.cancelAll();
    } catch {
      return 0;
    }
  }
  return 0;
}
