import { extractWaveformInBrowser, renderAudioCutToWavBase64 } from '../audio/wavEncoder';
import type {
  DownloadMediaOptions,
  DownloadNotificationPayload,
  DownloadProgressEvent,
  DownloaderStatus,
  ExportAudioOptions,
  ExportAudioResult,
  GoatexAPI,
  InterfaceMode,
  LyricsData,
  MediaInspectResult,
  PersistedData,
  Track,
  UpdateStatus,
  WaveformData,
} from '../types/audio';

interface AndroidNativeBridge {
  loadData: () => string;
  saveData: (json: string) => boolean;
  getDefaultExportDir: () => string;
  scanDeviceAudio: (callbackId: string) => void;
  pickAudioFiles: (callbackId: string) => void;
  extractWaveformPeaks?: (filePath: string, buckets: number, callbackId: string) => void;
  exportAudioClipNative?: (
    sourceUriStr: string,
    fileName: string,
    title: string,
    startSec: number,
    endSec: number,
    fadeInSec: number,
    fadeOutSec: number,
    bakeSpeed: boolean,
    speed: number,
    callbackId: string
  ) => void;
  exportVideoClipNative?: (
    sourceUriStr: string,
    fileName: string,
    title: string,
    startSec: number,
    endSec: number,
    callbackId: string
  ) => void;
  saveExportedClip: (fileName: string, base64Wav: string, title: string) => string;
  getTrackLyrics: (filePath: string) => string;
  setStatusBarTheme: (isDark: boolean) => void;
  showToast: (msg: string) => void;
  updatePlaybackNotification?: (
    title: string,
    artist: string,
    album: string,
    coverDataUrl: string,
    playing: boolean
  ) => void;
  stopPlaybackService?: () => void;
  getUpdateStatus?: () => string;
  checkForUpdates?: (silent: boolean) => void;
  applyUpdate?: () => void;
  rollbackOta?: () => void;
  getDownloaderStatus?: () => string;
  inspectMediaUrl?: (url: string, callbackId: string) => void;
  startMediaDownload?: (optionsJson: string, callbackId: string) => void;
  cancelMediaDownload?: (jobId: string) => boolean;
  openDownloadedFile?: (filePath: string) => boolean;
  consumePendingDownloadClick?: () => string;
}

declare global {
  interface Window {
    GoatexAndroid?: AndroidNativeBridge;
    __goatexNativeCallback?: (callbackId: string, jsonPayload: string) => void;
    __goatexUpdateStatus?: (jsonPayload: string) => void;
    __goatexExportProgress?: (pct: number) => void;
    __goatexDownloadProgress?: (jsonPayload: string) => void;
    __goatexDownloadNotificationClick?: (jsonPayload: string) => void;
    __goatexMediaAction?: (action: string) => void;
    __goatexHandleBack?: () => boolean;
  }
}

const pendingAndroidCallbacks = new Map<string, (payload: string) => void>();
const exportProgressListeners = new Set<(pct: number) => void>();
const updateStatusListeners = new Set<(status: UpdateStatus) => void>();
const downloadProgressListeners = new Set<(ev: DownloadProgressEvent) => void>();
const downloaderStatusListeners = new Set<(st: DownloaderStatus) => void>();
const downloadNotifClickListeners = new Set<(payload: DownloadNotificationPayload) => void>();
let activeMediaHandlers: {
  onPlay: () => void;
  onPause: () => void;
  onPrev: () => void;
  onNext: () => void;
} | null = null;

export const DEFAULT_UPDATE_STATUS: UpdateStatus = {
  state: 'idle',
  currentAppVersion: '3.3.2',
  currentBundleVersion: 'v3.3.2 (intégré)',
  otaActive: false,
};

window.__goatexNativeCallback = (callbackId: string, jsonPayload: string) => {
  const resolver = pendingAndroidCallbacks.get(callbackId);
  if (resolver) {
    pendingAndroidCallbacks.delete(callbackId);
    resolver(jsonPayload);
  }
};

window.__goatexUpdateStatus = (jsonPayload: string) => {
  try {
    const parsed = JSON.parse(jsonPayload) as UpdateStatus;
    updateStatusListeners.forEach((fn) => fn(parsed));
  } catch {
    // Ignore malformed payload
  }
};

window.__goatexExportProgress = (pct: number) => {
  exportProgressListeners.forEach((fn) => fn(pct));
};

window.__goatexDownloadProgress = (jsonPayload: string) => {
  try {
    const ev = JSON.parse(jsonPayload) as DownloadProgressEvent;
    downloadProgressListeners.forEach((fn) => fn(ev));
  } catch {
    // Ignore malformed payload
  }
};

window.__goatexDownloadNotificationClick = (jsonPayload: string) => {
  try {
    const payload = JSON.parse(jsonPayload) as DownloadNotificationPayload;
    downloadNotifClickListeners.forEach((fn) => fn(payload));
  } catch {
    // Ignore malformed payload
  }
};

window.__goatexMediaAction = (action: string) => {
  if (!activeMediaHandlers) return;
  if (action === 'play') activeMediaHandlers.onPlay();
  else if (action === 'pause') activeMediaHandlers.onPause();
  else if (action === 'prev') activeMediaHandlers.onPrev();
  else if (action === 'next') activeMediaHandlers.onNext();
};

function callAndroidAsync<T>(invoker: (cbId: string) => void, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    const cbId = `cb_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    pendingAndroidCallbacks.set(cbId, (payload) => {
      try {
        resolve(JSON.parse(payload) as T);
      } catch {
        resolve(fallback);
      }
    });
    try {
      invoker(cbId);
    } catch {
      pendingAndroidCallbacks.delete(cbId);
      resolve(fallback);
    }
  });
}

function defaultData(): PersistedData {
  return {
    tracks: [],
    playlists: [],
    ghostClips: [],
    markers: [],
    customModes: [],
    clipsExportDir: 'Music/GOATEX Clips',
    volume: 0.85,
    activeModeId: 'studio-flat',
    captureLookbackSec: 15,
    lastTrackId: null,
    theme: 'dark',
    recentTrackIds: [],
    totalListenSeconds: 0,
    userName: 'Auditeur GOATEX',
    downloadHistory: [],
  };
}

export function isAndroidApp(): boolean {
  return typeof window !== 'undefined' && Boolean(window.GoatexAndroid);
}

export function isDesktopElectron(): boolean {
  return typeof window !== 'undefined' && Boolean(window.goatex);
}

export function syncAndroidStatusBar(resolvedTheme: 'dark' | 'light'): void {
  try {
    window.GoatexAndroid?.setStatusBarTheme(resolvedTheme === 'dark');
  } catch {
    // Ignore
  }
}

const androidApi: GoatexAPI = {
  loadData: async () => {
    try {
      const raw = window.GoatexAndroid?.loadData();
      if (!raw) return defaultData();
      const parsed = JSON.parse(raw) as Partial<PersistedData>;
      return { ...defaultData(), ...parsed };
    } catch {
      return defaultData();
    }
  },
  saveData: async (data: PersistedData) => {
    try {
      return Boolean(window.GoatexAndroid?.saveData(JSON.stringify(data)));
    } catch {
      return false;
    }
  },
  importFiles: async () => {
    return callAndroidAsync<Track[]>((cbId) => window.GoatexAndroid?.pickAudioFiles(cbId), []);
  },
  importFolder: async () => {
    // On Android, "Dossier / Scanner" scans all local music via MediaStore
    return callAndroidAsync<Track[]>((cbId) => window.GoatexAndroid?.scanDeviceAudio(cbId), []);
  },
  importPaths: async () => [],
  chooseExportDir: async () => null,
  getDefaultExportDir: async () =>
    window.GoatexAndroid?.getDefaultExportDir() || 'Music/GOATEX Clips',
  getPlayableUrl: async (filePath: string) => {
    return `https://goatex.local/audio?uri=${encodeURIComponent(filePath)}`;
  },
  extractWaveformPeaks: async (filePath: string, buckets?: number): Promise<WaveformData | null> => {
    const targetBuckets = buckets ?? 720;
    if (window.GoatexAndroid?.extractWaveformPeaks) {
      const nativeRes = await callAndroidAsync<WaveformData | null>(
        (cbId) => window.GoatexAndroid?.extractWaveformPeaks?.(filePath, targetBuckets, cbId),
        null
      );
      if (nativeRes && Array.isArray(nativeRes.peaks) && nativeRes.peaks.length > 0) {
        return nativeRes;
      }
    }
    const url = `https://goatex.local/audio?uri=${encodeURIComponent(filePath)}`;
    return extractWaveformInBrowser(url, targetBuckets);
  },
  getTrackLyrics: async (filePath: string): Promise<LyricsData> => {
    try {
      const raw = window.GoatexAndroid?.getTrackLyrics(filePath);
      if (raw) return JSON.parse(raw) as LyricsData;
    } catch {
      // Ignore
    }
    return { synced: false, source: 'none', lines: [] };
  },
  exportAudioClip: async (options: ExportAudioOptions): Promise<ExportAudioResult> => {
    const customArtist = options.artist?.trim();
    const attachArtist = (res: ExportAudioResult): ExportAudioResult => {
      if (res.success && res.track && customArtist) {
        return { ...res, track: { ...res.track, artist: customArtist } };
      }
      return res;
    };

    if (options.format === 'mp4' && window.GoatexAndroid?.exportVideoClipNative) {
      const vidRes = await callAndroidAsync<ExportAudioResult>(
        (cbId) =>
          window.GoatexAndroid?.exportVideoClipNative?.(
            options.sourcePath,
            options.fileName,
            options.fileName,
            options.start,
            options.end,
            cbId
          ),
        { success: false, error: 'Découpage vidéo interrompu.' }
      );
      return attachArtist(vidRes);
    }
    if (window.GoatexAndroid?.exportAudioClipNative) {
      const nativeRes = await callAndroidAsync<ExportAudioResult>(
        (cbId) =>
          window.GoatexAndroid?.exportAudioClipNative?.(
            options.sourcePath,
            options.fileName,
            options.fileName,
            options.start,
            options.end,
            options.fadeInSec,
            options.fadeOutSec,
            options.bakeSpeed,
            options.speed,
            cbId
          ),
        { success: false, error: 'Export natif interrompu.' }
      );
      return attachArtist(nativeRes);
    }
    try {
      const sourceUrl = `https://goatex.local/audio?uri=${encodeURIComponent(options.sourcePath)}`;
      const rendered = await renderAudioCutToWavBase64({
        sourceUrl,
        start: options.start,
        end: options.end,
        fadeInSec: options.fadeInSec,
        fadeOutSec: options.fadeOutSec,
        bakeSpeed: options.bakeSpeed,
        speed: options.speed,
        onProgress: (pct) => {
          exportProgressListeners.forEach((fn) => fn(pct));
        },
      });

      const raw = window.GoatexAndroid?.saveExportedClip(
        options.fileName,
        rendered.base64,
        options.fileName
      );
      exportProgressListeners.forEach((fn) => fn(100));
      if (!raw) return { success: false, error: 'Écriture sur le stockage Android échouée.' };
      const parsed = JSON.parse(raw) as ExportAudioResult;
      return attachArtist(parsed);
    } catch (err) {
      return {
        success: false,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  },
  revealInFolder: async (filePath: string) => {
    const opened = window.GoatexAndroid?.openDownloadedFile?.(filePath);
    if (!opened) {
      window.GoatexAndroid?.showToast('Fichiers enregistrés dans Download / Music (GOATEX)');
    }
  },
  setWindowMode: async (_mode: InterfaceMode) => {},
  windowMinimize: () => {},
  windowToggleMaximize: () => {},
  windowClose: () => {},
  onGlobalCapture: () => () => {},
  onGlobalPlayPause: () => () => {},
  onGlobalNextTrack: () => () => {},
  onGlobalPrevTrack: () => () => {},
  onExportProgress: (callback: (percent: number) => void) => {
    exportProgressListeners.add(callback);
    return () => {
      exportProgressListeners.delete(callback);
    };
  },
  getPathForFile: () => '',
  getUpdateStatus: async () => {
    try {
      const raw = window.GoatexAndroid?.getUpdateStatus?.();
      if (raw) return JSON.parse(raw) as UpdateStatus;
    } catch {
      // Ignore
    }
    return DEFAULT_UPDATE_STATUS;
  },
  checkForUpdates: async (silent = false) => {
    try {
      window.GoatexAndroid?.checkForUpdates?.(silent);
      const raw = window.GoatexAndroid?.getUpdateStatus?.();
      if (raw) {
        const parsed = JSON.parse(raw) as UpdateStatus;
        if (!silent && parsed.state === 'idle') {
          return { ...parsed, state: 'checking' };
        }
        return parsed;
      }
    } catch {
      // Ignore
    }
    return DEFAULT_UPDATE_STATUS;
  },
  applyUpdate: async () => {
    window.GoatexAndroid?.applyUpdate?.();
  },
  rollbackOta: async () => {
    window.GoatexAndroid?.rollbackOta?.();
  },
  onUpdateStatus: (callback: (status: UpdateStatus) => void) => {
    updateStatusListeners.add(callback);
    return () => {
      updateStatusListeners.delete(callback);
    };
  },
  getDownloaderStatus: async (): Promise<DownloaderStatus> => {
    try {
      const raw = window.GoatexAndroid?.getDownloaderStatus?.();
      if (raw) return JSON.parse(raw) as DownloaderStatus;
    } catch {
      // Ignore
    }
    return {
      supported: true,
      engineReady: true,
      engineVersion: 'Prêt',
      defaultDownloadDir: 'Download/GOATEX Téléchargements',
      detail: 'Prêt à télécharger',
    };
  },
  ensureDownloaderEngine: async (): Promise<DownloaderStatus> =>
    androidApi.getDownloaderStatus(),
  updateDownloaderEngine: async (): Promise<DownloaderStatus> =>
    androidApi.getDownloaderStatus(),
  chooseDownloadDir: async () => null,
  inspectMediaUrl: async (url: string): Promise<MediaInspectResult> => {
    if (!window.GoatexAndroid?.inspectMediaUrl) {
      return {
        success: false,
        url,
        error: 'Pont natif Android indisponible.',
      };
    }
    return callAndroidAsync<MediaInspectResult>(
      (cbId) => window.GoatexAndroid?.inspectMediaUrl?.(url, cbId),
      {
        success: false,
        url,
        error: 'Impossible d’analyser ce lien sur Android.',
      }
    );
  },
  startMediaDownload: async (opts: DownloadMediaOptions): Promise<DownloadProgressEvent> => {
    if (!window.GoatexAndroid?.startMediaDownload) {
      return {
        jobId: opts.jobId,
        status: 'error',
        percent: 0,
        error: 'Pont de téléchargement Android indisponible.',
      };
    }
    return callAndroidAsync<DownloadProgressEvent>(
      (cbId) => window.GoatexAndroid?.startMediaDownload?.(JSON.stringify(opts), cbId),
      {
        jobId: opts.jobId,
        status: 'error',
        percent: 0,
        error: 'Téléchargement Android interrompu.',
      }
    );
  },
  cancelMediaDownload: async (jobId: string) => {
    try {
      return Boolean(window.GoatexAndroid?.cancelMediaDownload?.(jobId));
    } catch {
      return false;
    }
  },
  onDownloadProgress: (callback: (ev: DownloadProgressEvent) => void) => {
    downloadProgressListeners.add(callback);
    return () => {
      downloadProgressListeners.delete(callback);
    };
  },
  onDownloaderStatus: (callback: (st: DownloaderStatus) => void) => {
    downloaderStatusListeners.add(callback);
    return () => {
      downloaderStatusListeners.delete(callback);
    };
  },
  onDownloadNotificationClick: (callback: (payload: DownloadNotificationPayload) => void) => {
    downloadNotifClickListeners.add(callback);
    try {
      const pendingRaw = window.GoatexAndroid?.consumePendingDownloadClick?.();
      if (pendingRaw) {
        const parsed = JSON.parse(pendingRaw) as DownloadNotificationPayload;
        if (parsed?.jobId) {
          setTimeout(() => callback(parsed), 50);
        }
      }
    } catch {
      // Ignore
    }
    return () => {
      downloadNotifClickListeners.delete(callback);
    };
  },
};

const fallbackWebApi: GoatexAPI = {
  loadData: async () => {
    try {
      const raw = localStorage.getItem('goatex-music-db');
      return raw ? { ...defaultData(), ...(JSON.parse(raw) as Partial<PersistedData>) } : defaultData();
    } catch {
      return defaultData();
    }
  },
  saveData: async (data: PersistedData) => {
    try {
      localStorage.setItem('goatex-music-db', JSON.stringify(data));
      return true;
    } catch {
      return false;
    }
  },
  importFiles: async () => [],
  importFolder: async () => [],
  importPaths: async () => [],
  chooseExportDir: async () => null,
  getDefaultExportDir: async () => 'Music/GOATEX Clips',
  getPlayableUrl: async (fp: string) => fp,
  extractWaveformPeaks: async () => null,
  getTrackLyrics: async () => ({ synced: false, source: 'none', lines: [] }),
  exportAudioClip: async () => ({ success: false, error: 'Non disponible en mode navigateur.' }),
  revealInFolder: async () => {},
  setWindowMode: async () => {},
  windowMinimize: () => {},
  windowToggleMaximize: () => {},
  windowClose: () => {},
  onGlobalCapture: () => () => {},
  onGlobalPlayPause: () => () => {},
  onGlobalNextTrack: () => () => {},
  onGlobalPrevTrack: () => () => {},
  onExportProgress: () => () => {},
  getPathForFile: () => '',
  getUpdateStatus: async () => DEFAULT_UPDATE_STATUS,
  checkForUpdates: async () => ({ ...DEFAULT_UPDATE_STATUS, state: 'up-to-date' }),
  applyUpdate: async () => {},
  rollbackOta: async () => {},
  onUpdateStatus: () => () => {},
  getDownloaderStatus: async () => ({
    supported: false,
    engineReady: false,
    defaultDownloadDir: '',
  }),
  ensureDownloaderEngine: async () => ({
    supported: false,
    engineReady: false,
    defaultDownloadDir: '',
  }),
  updateDownloaderEngine: async () => ({
    supported: false,
    engineReady: false,
    defaultDownloadDir: '',
  }),
  chooseDownloadDir: async () => null,
  inspectMediaUrl: async (url: string) => ({
    success: false,
    url,
    error: 'Disponible sur GOATEX MUSIC Windows PC et Android.',
  }),
  startMediaDownload: async (opts: DownloadMediaOptions) => ({
    jobId: opts.jobId,
    status: 'error',
    percent: 0,
    error: 'Disponible sur GOATEX MUSIC Windows PC et Android.',
  }),
  cancelMediaDownload: async () => false,
  onDownloadProgress: () => () => {},
  onDownloaderStatus: () => () => {},
  onDownloadNotificationClick: () => () => {},
};

export function getPlatform(): GoatexAPI {
  if (typeof window !== 'undefined') {
    if (window.goatex) return window.goatex;
    if (window.GoatexAndroid) return androidApi;
  }
  return fallbackWebApi;
}

/**
 * Syncs MediaSession metadata so Android lockscreen, notification shade & Bluetooth headsets
 * show track artwork/title and control Play/Pause/Prev/Next/Seek natively.
 */
export function updateMediaSessionMetadata(
  track: Track | null,
  isPlaying: boolean,
  handlers: {
    onPlay: () => void;
    onPause: () => void;
    onPrev: () => void;
    onNext: () => void;
    onSeek: (t: number) => void;
  }
): void {
  activeMediaHandlers = handlers;
  if (isAndroidApp()) {
    try {
      if (track) {
        window.GoatexAndroid?.updatePlaybackNotification?.(
          track.title,
          track.artist,
          track.album,
          track.coverDataUrl || '',
          isPlaying
        );
      } else if (!isPlaying) {
        window.GoatexAndroid?.stopPlaybackService?.();
      }
    } catch {
      // Ignore
    }
  }
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
  try {
    if (track) {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: track.title,
        artist: track.artist,
        album: track.album,
        artwork: track.coverDataUrl
          ? [{ src: track.coverDataUrl, sizes: '256x256', type: 'image/jpeg' }]
          : [],
      });
    }
    navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';
    navigator.mediaSession.setActionHandler('play', handlers.onPlay);
    navigator.mediaSession.setActionHandler('pause', handlers.onPause);
    navigator.mediaSession.setActionHandler('previoustrack', handlers.onPrev);
    navigator.mediaSession.setActionHandler('nexttrack', handlers.onNext);
    navigator.mediaSession.setActionHandler('seekto', (d) => {
      if (d.seekTime !== undefined) handlers.onSeek(d.seekTime);
    });
  } catch {
    // Ignore unsupported actions
  }
}
