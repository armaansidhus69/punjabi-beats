import { create } from 'zustand';

export interface FeatureFlags {
  playlist_collaboration_invite_enabled: boolean;
  custom_playlist_cover_enabled: boolean;
  track_credits_sheet_enabled: boolean;
  listening_stats_wrapped_enabled: boolean;
}

interface FeatureFlagState {
  flags: FeatureFlags;
  setFlag: <K extends keyof FeatureFlags>(key: K, value: FeatureFlags[K]) => void;
  setRemoteFlags: (partial: Partial<FeatureFlags>) => void;
}

export const DEFAULT_FEATURE_FLAGS: FeatureFlags = {
  playlist_collaboration_invite_enabled: true,
  custom_playlist_cover_enabled: true,
  track_credits_sheet_enabled: true,
  listening_stats_wrapped_enabled: true,
};

export const useFeatureFlags = create<FeatureFlagState>((set) => ({
  flags: { ...DEFAULT_FEATURE_FLAGS },
  setFlag: (key, value) =>
    set((state) => ({
      flags: { ...state.flags, [key]: value },
    })),
  setRemoteFlags: (partial) =>
    set((state) => ({
      flags: { ...state.flags, ...partial },
    })),
}));

export function isFeatureEnabled(
  flags: Partial<FeatureFlags>,
  key: keyof FeatureFlags,
): boolean {
  return Boolean(flags[key]);
}
