import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import { applyWebYouTubePendingResume, registerWebYouTubeBridge, usePlayer } from '../store/player';

interface YTPlayerInstance {
  loadVideoById: (videoId: string) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  stopVideo?: () => void;
  seekTo: (seconds: number, allowSeekAhead?: boolean) => void;
  setVolume: (volume: number) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  destroy: () => void;
}

declare global {
  interface Window {
    YT?: {
      Player?: new (
        el: HTMLElement | string,
        opts: {
          height?: string | number;
          width?: string | number;
          videoId?: string;
          playerVars?: Record<string, string | number>;
          events?: {
            onReady?: (ev: { target: YTPlayerInstance }) => void;
            onStateChange?: (ev: { data: number; target: YTPlayerInstance }) => void;
            onError?: () => void;
          };
        },
      ) => YTPlayerInstance;
      PlayerState?: {
        ENDED: number;
        PLAYING: number;
        PAUSED: number;
        BUFFERING: number;
      };
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

let apiPromise: Promise<void> | null = null;

function loadYouTubeIframeApi(): Promise<void> {
  if (typeof window === 'undefined' || typeof document === 'undefined') return Promise.resolve();
  if (window.YT?.Player) return Promise.resolve();
  if (apiPromise) return apiPromise;

  apiPromise = new Promise<void>((resolve) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (typeof prev === 'function') prev();
      resolve();
    };
    if (!document.getElementById('pb-yt-iframe-api')) {
      const tag = document.createElement('script');
      tag.id = 'pb-yt-iframe-api';
      tag.src = 'https://www.youtube.com/iframe_api';
      document.head.appendChild(tag);
    }
  });
  return apiPromise;
}

/**
 * Hidden Official YouTube IFrame audio bridge for Web / Desktop (Electron)
 * when playing YouTube-only tracks (e.g. OtaaL) without a local InnerTubeX server.
 */
export function WebYouTubeBridge() {
  const ytEmbedVideoId = usePlayer((s) => s.ytEmbedVideoId);
  const volume = usePlayer((s) => s.volume);
  const playerRef = useRef<YTPlayerInstance | null>(null);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const pendingIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const host = document.createElement('div');
    host.id = 'pb-yt-bridge-host';
    Object.assign(host.style, {
      position: 'fixed',
      bottom: '0px',
      right: '0px',
      width: '1px',
      height: '1px',
      opacity: '0.001',
      pointerEvents: 'none',
      overflow: 'hidden',
      zIndex: '-1',
    });
    document.body.appendChild(host);
    hostRef.current = host;

    registerWebYouTubeBridge({
      play: () => {
        try { playerRef.current?.playVideo(); } catch {}
      },
      pause: () => {
        try { playerRef.current?.pauseVideo(); } catch {}
      },
      seekTo: (sec) => {
        try { playerRef.current?.seekTo(sec, true); } catch {}
      },
      setVolume: (vol) => {
        try { playerRef.current?.setVolume(Math.round(vol * 100)); } catch {}
      },
    });

    const tick = setInterval(() => {
      const p = playerRef.current;
      const st = usePlayer.getState();
      if (!p || !st.ytEmbedVideoId || !st.playing) return;
      try {
        const pos = Number(p.getCurrentTime());
        const dur = Number(p.getDuration());
        if (Number.isFinite(pos) && pos >= 0) {
          usePlayer.setState({
            position: pos,
            ...(Number.isFinite(dur) && dur > 0 ? { duration: dur } : {}),
            buffering: false,
          });
        }
      } catch {
        // ignore polling before ready
      }
    }, 500);

    return () => {
      clearInterval(tick);
      registerWebYouTubeBridge(null);
      try { playerRef.current?.destroy(); } catch {}
      playerRef.current = null;
      host.remove();
      hostRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    if (!ytEmbedVideoId) {
      pendingIdRef.current = null;
      try { playerRef.current?.pauseVideo(); } catch {}
      try { playerRef.current?.stopVideo?.(); } catch {}
      return;
    }

    pendingIdRef.current = ytEmbedVideoId;
    let cancelled = false;

    void loadYouTubeIframeApi().then(() => {
      if (cancelled || !hostRef.current || !window.YT?.Player) return;
      const st = usePlayer.getState();
      const targetId = pendingIdRef.current;
      if (!targetId || st.ytEmbedVideoId !== targetId) return;

      if (playerRef.current) {
        try {
          playerRef.current.setVolume(Math.round(st.volume * 100));
          playerRef.current.loadVideoById(targetId);
          if (st.playing) playerRef.current.playVideo();
          else playerRef.current.pauseVideo();
        } catch {}
        return;
      }

      const mountEl = document.createElement('div');
      hostRef.current.innerHTML = '';
      hostRef.current.appendChild(mountEl);

      playerRef.current = new window.YT.Player(mountEl, {
        height: '1',
        width: '1',
        videoId: targetId,
        playerVars: {
          autoplay: 1,
          controls: 0,
          playsinline: 1,
          rel: 0,
          origin: window.location.origin,
        },
        events: {
          onReady: (ev) => {
            if (cancelled) return;
            const st = usePlayer.getState();
            if (!st.ytEmbedVideoId || !st.playing) {
              try { ev.target.pauseVideo(); } catch {}
              return;
            }
            try {
              ev.target.setVolume(Math.round(st.volume * 100));
              ev.target.playVideo();
            } catch {}
          },
          onStateChange: (ev) => {
            const PS = window.YT?.PlayerState;
            if (!PS || !usePlayer.getState().ytEmbedVideoId) return;
            if (ev.data === PS.PLAYING) {
              const dur = Number(ev.target.getDuration?.() ?? 0);
              const st = usePlayer.getState();
              const effectiveDuration =
                Number.isFinite(dur) && dur > 0 ? dur : (st.duration || st.current?.duration || 0);
              const resumeTarget = st.current
                ? applyWebYouTubePendingResume(st.current.id, effectiveDuration)
                : null;
              if (resumeTarget !== null && resumeTarget > 0) {
                try { ev.target.seekTo(resumeTarget, true); } catch {}
              }
              usePlayer.setState({
                playing: true,
                buffering: false,
                ...(Number.isFinite(dur) && dur > 0 ? { duration: dur } : {}),
                ...(resumeTarget !== null ? { position: resumeTarget } : {}),
              });
            } else if (ev.data === PS.PAUSED) {
              usePlayer.setState({ playing: false });
            } else if (ev.data === PS.BUFFERING) {
              usePlayer.setState({ buffering: true });
            } else if (ev.data === PS.ENDED) {
              usePlayer.getState().onEnded();
            }
          },
          onError: () => {
            if (!usePlayer.getState().ytEmbedVideoId) return;
            usePlayer.setState({
              playing: false,
              buffering: false,
              error: 'YouTube track unavailable for embedded playback.',
            });
          },
        },
      });
    });

    return () => {
      cancelled = true;
    };
  }, [ytEmbedVideoId]);

  useEffect(() => {
    if (Platform.OS !== 'web' || !ytEmbedVideoId) return;
    try { playerRef.current?.setVolume(Math.round(volume * 100)); } catch {}
  }, [volume, ytEmbedVideoId]);

  return null;
}
