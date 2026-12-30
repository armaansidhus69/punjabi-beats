import { requireOptionalNativeModule } from 'expo-modules-core';

export interface BridgeStatus {
  available: boolean;
  platform: 'android' | 'windows' | 'web' | 'unknown';
  bridge: string;
  activeRequests: number;
  clients: string[];
}

export interface BridgeSearchItem {
  id: string;
  title: string;
  artist: string;
  album: string;
  duration: number;
  artwork: string;
}

export interface BridgeStreamResult {
  url: string;
  mimeType: string;
  client: string;
}

interface NativeInnerTubeXBridge {
  getStatus: () => Promise<BridgeStatus>;
  search: (query: string, limit: number, requestId: string) => Promise<BridgeSearchItem[]>;
  resolveStream: (videoId: string, requestId: string) => Promise<BridgeStreamResult | null>;
  cancelRequest: (requestId: string) => boolean;
  cancelAll: () => number;
}

export const InnerTubeXBridge =
  requireOptionalNativeModule<NativeInnerTubeXBridge>('InnerTubeXBridge');
