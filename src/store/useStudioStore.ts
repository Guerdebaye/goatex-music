import { create } from 'zustand';
import { audioEngine } from '../audio/AudioEngine';
import { BUILTIN_SOUND_MODES, MARKER_COLORS } from '../audio/presets';
import {
  DEFAULT_UPDATE_STATUS,
  getPlatform,
  isAndroidApp,
  syncAndroidStatusBar,
  updateMediaSessionMetadata,
} from '../platform/bridge';
import type {
  DownloadAudioFormat,
  DownloadMode,
  DownloadNotificationPayload,
  DownloadProgressEvent,
  DownloadRecord,
  DownloaderStatus,
  GhostClip,
  InterfaceMode,
  LibraryTab,
  LoopConfig,
  LyricsData,
  MediaInspectResult,
  NavEntry,
  NavSection,
  PersistedData,
  Playlist,
  PlaylistItem,
  RampConfig,
  RepeatMode,
  SoundMode,
  ThemeMode,
  ToastMessage,
  Track,
  UpdateStatus,
  WaveformData,
  WaveformMarker,
} from '../types/audio';
import { extractArtworkPalette } from '../utils/color';
import { clamp, formatTime } from '../utils/time';

export interface PlaybackQueueItem {
  kind: 'track' | 'ghost';
  trackId: string;
  ghostId?: string;
}

export type StageTab = 'lyrics' | 'queue' | 'visualizer';

interface StudioState {
  // Persisted library & listening state
  initialized: boolean;
  tracks: Track[];
  playlists: Playlist[];
  ghostClips: GhostClip[];
  markers: WaveformMarker[];
  customModes: SoundMode[];
  clipsExportDir: string;
  captureLookbackSec: number;
  theme: ThemeMode;
  resolvedTheme: 'dark' | 'light';
  recentTrackIds: string[];
  totalListenSeconds: number;
  userName: string;

  // Navigation & UI
  interfaceMode: InterfaceMode;
  navHistory: NavEntry[];
  navIndex: number;
  libraryTab: LibraryTab;
  searchQuery: string;
  sortBy: 'addedAt' | 'title' | 'artist' | 'duration';
  stageOpen: boolean;
  stageTab: StageTab;
  mobileDrawerOpen: boolean;
  exportModalOpen: boolean;
  shortcutsModalOpen: boolean;
  artworkAccent: string;
  artworkRgb: string;
  artworkSecondaryRgb: string;

  // Playback state
  currentTrackId: string | null;
  activeGhostId: string | null;
  queue: PlaybackQueueItem[];
  queueIndex: number;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  muted: boolean;
  shuffle: boolean;
  repeat: RepeatMode;

  // Speed, Pitch & Ramp
  speed: number;
  preservesPitch: boolean;
  ramp: RampConfig;

  // Precision A-B Loop
  loop: LoopConfig;

  // Waveform & Lyrics
  waveform: WaveformData | null;
  waveformLoading: boolean;
  lyrics: LyricsData;
  lyricsLoading: boolean;

  // Sound Alchemy DSP
  activeModeId: string;
  workingMode: SoundMode;
  dspBypass: boolean;

  // Notifications & Auto-Update
  toasts: ToastMessage[];
  updateStatus: UpdateStatus;

  // Persistent ClipGrab Downloader & History
  downloaderStatus: DownloaderStatus | null;
  downloadUrlInput: string;
  downloadInspecting: boolean;
  downloadInspectResult: MediaInspectResult | null;
  downloadCustomTitle: string;
  downloadCustomArtist: string;
  downloadTrimEnabled: boolean;
  downloadTrimStartSec: number;
  downloadTrimEndSec: number;
  downloadMode: DownloadMode;
  downloadVideoQuality: string;
  downloadAudioFormat: DownloadAudioFormat;
  downloadDir: string;
  downloadHistory: DownloadRecord[];
  highlightedDownloadId: string | null;

  // Actions
  init: () => Promise<void>;
  persist: () => void;
  addToast: (toast: Omit<ToastMessage, 'id'>) => void;
  dismissToast: (id: string) => void;
  checkForUpdates: (silent?: boolean) => Promise<void>;
  applyUpdate: () => Promise<void>;
  rollbackOta: () => Promise<void>;

  // Navigation
  currentNav: () => NavEntry;
  navigate: (section: NavSection, param?: string) => void;
  goBack: () => void;
  goForward: () => void;
  canGoBack: () => boolean;
  canGoForward: () => boolean;
  openAlbum: (albumKey: string) => void;
  openArtist: (artistName: string) => void;
  setLibraryTab: (tab: LibraryTab) => void;

  // Theme & Profile
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
  setUserName: (name: string) => void;
  resetListeningStats: () => void;

  // Importing
  importFiles: () => Promise<void>;
  importFolder: () => Promise<void>;
  importPaths: (paths: string[]) => Promise<void>;
  addTracks: (tracks: Track[]) => void;
  removeTrack: (trackId: string) => void;
  updateTrackMeta: (trackId: string, partial: { title?: string; artist?: string }) => void;

  // Playback
  playTrack: (trackId: string, customQueue?: PlaybackQueueItem[], startAt?: number) => Promise<void>;
  playGhostClip: (ghostId: string, chainAll?: boolean) => Promise<void>;
  playPlaylist: (playlistId: string, startIndex?: number) => Promise<void>;
  playQueueIndex: (index: number) => Promise<void>;
  togglePlay: () => void;
  seek: (time: number) => void;
  nextTrack: () => Promise<void>;
  prevTrack: () => Promise<void>;
  setVolume: (vol: number) => void;
  toggleMute: () => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;

  // Favorites
  toggleTrackFavorite: (trackId: string) => void;
  toggleGhostFavorite: (ghostId: string) => void;

  // Speed & Ramp
  setSpeed: (speed: number) => void;
  setPreservesPitch: (preserve: boolean) => void;
  updateRamp: (partial: Partial<RampConfig>) => void;

  // Precision A-B Loop
  updateLoop: (partial: Partial<LoopConfig>) => void;
  toggleLoopEnabled: () => void;
  capturePointA: () => void;
  capturePointB: () => void;
  setLoopDurationExact: (durationSec: number) => void;
  snapTimeToTransient: (time: number) => number;
  triggerInstantCapture: () => void;

  // Ghost Clips & Exported Clips
  saveCurrentAsGhostClip: (name?: string) => GhostClip | null;
  deleteGhostClip: (ghostId: string) => void;
  addExportedTrack: (track: Track) => void;
  chooseExportDir: () => Promise<void>;

  // Waveform Markers
  addMarkerAt: (time: number, label?: string) => void;
  deleteMarker: (markerId: string) => void;
  loopFromMarker: (markerId: string) => void;

  // Playlists
  createPlaylist: (name: string, description?: string) => Playlist;
  renamePlaylist: (playlistId: string, name: string, description?: string) => void;
  deletePlaylist: (playlistId: string) => void;
  addItemToPlaylist: (playlistId: string, item: PlaylistItem) => void;
  removeItemFromPlaylist: (playlistId: string, index: number) => void;

  // Sound Alchemy Modes
  selectSoundMode: (modeId: string, applyModeSpeed?: boolean) => void;
  updateWorkingMode: (partial: Partial<SoundMode>) => void;
  updateEqBand: (index: number, gainDb: number) => void;
  toggleDspBypass: () => void;
  saveWorkingAsCustomMode: (name: string, subtitle?: string) => SoundMode;
  deleteCustomMode: (modeId: string) => void;

  // UI controls
  setInterfaceMode: (mode: InterfaceMode) => Promise<void>;
  setStageOpen: (open: boolean, tab?: StageTab) => void;
  setStageTab: (tab: StageTab) => void;
  setMobileDrawerOpen: (open: boolean) => void;
  setSearchQuery: (q: string) => void;
  setSortBy: (sort: StudioState['sortBy']) => void;
  setExportModalOpen: (open: boolean) => void;
  setShortcutsModalOpen: (open: boolean) => void;
  setCaptureLookbackSec: (sec: number) => void;

  // Downloader Controls (persisted across tab switches & restarts)
  setDownloadUrlInput: (url: string) => void;
  setDownloadCustomTitle: (title: string) => void;
  resetDownloadCustomTitle: () => void;
  setDownloadCustomArtist: (artist: string) => void;
  resetDownloadCustomArtist: () => void;
  setDownloadTrimEnabled: (enabled: boolean) => void;
  setDownloadTrimRange: (startSec: number, endSec: number) => void;
  setDownloadMode: (mode: DownloadMode) => void;
  setDownloadVideoQuality: (q: string) => void;
  setDownloadAudioFormat: (fmt: DownloadAudioFormat) => void;
  chooseDownloadDir: () => Promise<void>;
  inspectDownloadUrl: (explicitUrl?: string) => Promise<void>;
  startDownload: () => Promise<void>;
  redownloadRecord: (rec: DownloadRecord) => void;
  cancelDownload: (jobId: string) => Promise<void>;
  removeDownloadRecord: (jobId: string) => void;
  clearCompletedDownloads: () => void;
  updateDownloaderEngine: () => Promise<void>;
  openDownloadedItem: (rec: DownloadRecord) => Promise<void>;
  handleDownloadNotificationClick: (payload: DownloadNotificationPayload) => void;
  clearHighlightedDownload: () => void;
}

const waveformCache = new Map<string, WaveformData>();
const lyricsCache = new Map<string, LyricsData>();
let saveDebounceTimer: ReturnType<typeof setTimeout> | null = null;
let listenTickInterval: ReturnType<typeof setInterval> | null = null;
let updateCheckInterval: ReturnType<typeof setInterval> | null = null;
let listenTicksSincePersist = 0;
let syncRequestSeq = 0;
let pendingSilentOtaReload = false;
const shuffleVisitedIndices = new Set<number>();

function trySilentOtaReload(get: () => StudioState): void {
  if (!pendingSilentOtaReload) return;
  const s = get();
  const hasActiveDownloads = s.downloadHistory.some(
    (d) => d.status === 'preparing' || d.status === 'downloading' || d.status === 'processing'
  );
  if (s.isPlaying || hasActiveDownloads || s.downloadInspecting || s.exportModalOpen) {
    return;
  }
  pendingSilentOtaReload = false;
  void getPlatform().applyUpdate();
}

function flushPersistNow(get: () => StudioState): void {
  if (saveDebounceTimer) {
    clearTimeout(saveDebounceTimer);
    saveDebounceTimer = null;
  }
  const s = get();
  if (!s.initialized) return;
  listenTicksSincePersist = 0;
  const payload: PersistedData = {
    tracks: s.tracks,
    playlists: s.playlists,
    ghostClips: s.ghostClips,
    markers: s.markers,
    customModes: s.customModes,
    clipsExportDir: s.clipsExportDir,
    volume: s.volume,
    activeModeId: s.activeModeId,
    captureLookbackSec: s.captureLookbackSec,
    lastTrackId: s.currentTrackId,
    theme: s.theme,
    recentTrackIds: s.recentTrackIds.slice(0, 30),
    totalListenSeconds: s.totalListenSeconds,
    userName: s.userName,
    downloadHistory: s.downloadHistory.slice(0, 200).map((d) => ({
      ...d,
      // Avoid storing duplicate base64 cover when the track itself already carries coverDataUrl
      thumbnailDataUrl:
        d.trackId && s.tracks.some((t) => t.id === d.trackId && t.coverDataUrl)
          ? undefined
          : d.thumbnailDataUrl,
    })),
  };
  void getPlatform().saveData(payload);
}

function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function findModeById(customModes: SoundMode[], id: string): SoundMode {
  return (
    BUILTIN_SOUND_MODES.find((m) => m.id === id) ||
    customModes.find((m) => m.id === id) ||
    BUILTIN_SOUND_MODES[0]
  );
}

function resolveThemeMode(mode: ThemeMode): 'dark' | 'light' {
  if (mode === 'system') {
    return window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  }
  return mode;
}

function applyThemeToDom(resolved: 'dark' | 'light'): void {
  document.documentElement.dataset.theme = resolved;
  syncAndroidStatusBar(resolved);
}

function applyPaletteToDom(rgb: string): void {
  document.documentElement.style.setProperty('--artwork-rgb', rgb);
}

const EMPTY_LYRICS: LyricsData = { synced: false, source: 'none', lines: [] };

export const useStudioStore = create<StudioState>((set, get) => ({
  initialized: false,
  tracks: [],
  playlists: [],
  ghostClips: [],
  markers: [],
  customModes: [],
  clipsExportDir: '',
  captureLookbackSec: 15,
  theme: 'dark',
  resolvedTheme: 'dark',
  recentTrackIds: [],
  totalListenSeconds: 0,
  userName: 'Auditeur GOATEX',

  interfaceMode: 'studio',
  navHistory: [{ section: 'home' }],
  navIndex: 0,
  libraryTab: 'tracks',
  searchQuery: '',
  sortBy: 'addedAt',
  stageOpen: false,
  stageTab: 'lyrics',
  mobileDrawerOpen: false,
  exportModalOpen: false,
  shortcutsModalOpen: false,
  artworkAccent: '#2F7BFF',
  artworkRgb: '47, 123, 255',
  artworkSecondaryRgb: '56, 232, 255',

  currentTrackId: null,
  activeGhostId: null,
  queue: [],
  queueIndex: -1,
  isPlaying: false,
  currentTime: 0,
  duration: 0,
  volume: 0.85,
  muted: false,
  shuffle: false,
  repeat: 'all',

  speed: 1.0,
  preservesPitch: true,
  ramp: {
    enabled: false,
    startSpeed: 0.75,
    targetSpeed: 1.15,
    stepPerLoop: 0.05,
  },

  loop: {
    enabled: false,
    start: 0,
    end: 15,
    mode: 'infinite',
    targetCount: 4,
    currentCount: 0,
    timerMinutes: 3,
    timerEndsAt: null,
    seamlessCrossfadeMs: 45,
    beatSnap: true,
  },

  waveform: null,
  waveformLoading: false,
  lyrics: EMPTY_LYRICS,
  lyricsLoading: false,

  activeModeId: 'studio-flat',
  workingMode: { ...BUILTIN_SOUND_MODES[0] },
  dspBypass: false,

  toasts: [],
  updateStatus: DEFAULT_UPDATE_STATUS,

  downloaderStatus: null,
  downloadUrlInput: '',
  downloadInspecting: false,
  downloadInspectResult: null,
  downloadCustomTitle: '',
  downloadCustomArtist: '',
  downloadTrimEnabled: false,
  downloadTrimStartSec: 0,
  downloadTrimEndSec: 30,
  downloadMode: 'video',
  downloadVideoQuality: '1080',
  downloadAudioFormat: typeof window !== 'undefined' && Boolean(window.GoatexAndroid) ? 'm4a' : 'mp3',
  downloadDir: '',
  downloadHistory: [],
  highlightedDownloadId: null,

  init: async () => {
    if (get().initialized) return;

    audioEngine.setCallbacks({
      onTimeUpdate: (time, dur) => {
        set((s) => ({
          currentTime: time,
          duration: dur > 0 ? dur : s.duration,
        }));
      },
      onPlayStateChange: (playing) => {
        set({ isPlaying: playing });
        const st = get();
        const curTr = st.tracks.find((t) => t.id === st.currentTrackId) || null;
        updateMediaSessionMetadata(curTr, playing, {
          onPlay: () => void audioEngine.play(),
          onPause: () => audioEngine.pause(),
          onPrev: () => void st.prevTrack(),
          onNext: () => void st.nextTrack(),
          onSeek: (t) => st.seek(t),
        });
        if (!playing) {
          trySilentOtaReload(get);
        }
      },
      onTrackEnded: () => {
        const s = get();
        if (s.repeat === 'one' && !s.activeGhostId) {
          audioEngine.seek(0);
          void audioEngine.play();
          return;
        }
        void s.nextTrack();
      },
      onLoopWrapped: (newCount, newSpeed) => {
        set((s) => ({
          loop: { ...s.loop, currentCount: newCount },
          speed: newSpeed !== undefined ? newSpeed : s.speed,
        }));
      },
      onLoopCompleted: (reason) => {
        set((s) => ({
          loop: { ...s.loop, enabled: false, timerEndsAt: null },
        }));
        get().addToast({
          title: reason === 'count' ? 'Tours de boucle terminés' : 'Chrono de boucle écoulé',
          detail: 'La lecture poursuit le morceau normalement.',
          tone: 'info',
        });
      },
      onDecodeError: () => {
        if (isAndroidApp()) return;
        const s = get();
        const cur = s.tracks.find((t) => t.id === s.currentTrackId);
        if (cur && !cur.needsTranscode) {
          set((st) => ({
            tracks: st.tracks.map((t) => (t.id === cur.id ? { ...t, needsTranscode: true } : t)),
          }));
          void get().playTrack(cur.id, s.queue, s.currentTime);
        }
      },
    });

    // Track real listening time while playing; persist every 30s or on hide/unload to avoid I/O stalls
    if (!listenTickInterval) {
      listenTickInterval = setInterval(() => {
        const s = get();
        if (s.isPlaying && s.currentTrackId) {
          listenTicksSincePersist++;
          set((st) => ({ totalListenSeconds: st.totalListenSeconds + 5 }));
          if (listenTicksSincePersist >= 6) {
            get().persist();
          }
        }
      }, 5000);

      document.addEventListener('visibilitychange', () => {
        if (document.hidden && listenTicksSincePersist > 0) {
          flushPersistNow(get);
        }
      });
      window.addEventListener('beforeunload', () => {
        if (listenTicksSincePersist > 0) {
          flushPersistNow(get);
        }
      });
    }

    // Listen to OS theme changes when set to 'system'
    window.matchMedia?.('(prefers-color-scheme: light)').addEventListener('change', () => {
      if (get().theme === 'system') {
        const res = resolveThemeMode('system');
        applyThemeToDom(res);
        set({ resolvedTheme: res });
      }
    });

    // Subscribe to silent OTA auto-updater events
    getPlatform().onUpdateStatus((status) => {
      set({ updateStatus: status });
      if (status.justUpdated) {
        pendingSilentOtaReload = true;
        trySilentOtaReload(get);
      }
    });
    void getPlatform()
      .getUpdateStatus()
      .then((status) => set({ updateStatus: status }))
      .catch(() => {});

    // Global downloader listeners (stay alive across tab switches & playback)
    const plat = getPlatform();
    plat.onDownloaderStatus((st) => {
      set((s) => ({
        downloaderStatus: st,
        downloadDir: s.downloadDir || st.defaultDownloadDir || '',
      }));
    });
    void plat
      .getDownloaderStatus()
      .then((st) =>
        set((s) => ({
          downloaderStatus: st,
          downloadDir: s.downloadDir || st.defaultDownloadDir || '',
        }))
      )
      .catch(() => {});

    plat.onDownloadProgress((ev) => {
      applyDownloadProgressEvent(ev, get, set);
    });

    plat.onDownloadNotificationClick((payload) => {
      get().handleDownloadNotificationClick(payload);
    });

    // Automatically check for new updates when network reconnects or periodically while app stays open
    if (!updateCheckInterval) {
      window.addEventListener('online', () => {
        void get().checkForUpdates(true);
      });
      updateCheckInterval = setInterval(() => {
        if (typeof navigator === 'undefined' || navigator.onLine) {
          void get().checkForUpdates(true);
        }
      }, 15 * 60_000);
    }

    const data = await getPlatform().loadData();
    const activeMode = findModeById(data.customModes || [], data.activeModeId || 'studio-flat');
    const theme = data.theme || 'dark';
    const resolvedTheme = resolveThemeMode(theme);
    applyThemeToDom(resolvedTheme);

    audioEngine.setVolume(data.volume ?? 0.85, false);
    audioEngine.applySoundMode(activeMode, false);

    const restoredHistory: DownloadRecord[] = Array.isArray(data.downloadHistory)
      ? data.downloadHistory.map((d) =>
          d.status === 'preparing' || d.status === 'downloading' || d.status === 'processing'
            ? {
                ...d,
                status: 'canceled',
                percent: 0,
                detail: 'Interrompu lors de la fermeture précédente',
              }
            : d
        )
      : [];

    set({
      initialized: true,
      tracks: data.tracks || [],
      playlists: data.playlists || [],
      ghostClips: data.ghostClips || [],
      markers: data.markers || [],
      customModes: data.customModes || [],
      clipsExportDir: data.clipsExportDir || (await getPlatform().getDefaultExportDir()),
      volume: data.volume ?? 0.85,
      activeModeId: activeMode.id,
      workingMode: { ...activeMode, eq: [...activeMode.eq] },
      captureLookbackSec: data.captureLookbackSec ?? 15,
      theme,
      resolvedTheme,
      recentTrackIds: data.recentTrackIds || [],
      totalListenSeconds: data.totalListenSeconds || 0,
      userName: data.userName || 'Auditeur GOATEX',
      downloadHistory: restoredHistory,
    });

    if (data.lastTrackId && data.tracks?.some((t) => t.id === data.lastTrackId)) {
      const track = data.tracks.find((t) => t.id === data.lastTrackId)!;
      const defaultEnd = Math.min(track.duration || 15, 15);
      set({
        currentTrackId: track.id,
        duration: track.duration || 0,
        loop: { ...get().loop, start: 0, end: defaultEnd },
      });
      void syncTrackAssets(track, get, set, false);
    }
  },

  persist: () => {
    if (saveDebounceTimer) clearTimeout(saveDebounceTimer);
    saveDebounceTimer = setTimeout(() => {
      flushPersistNow(get);
    }, 1100);
  },

  addToast: (toast) => {
    const id = uid('toast');
    set((s) => ({ toasts: [...s.toasts.slice(-3), { ...toast, id }] }));
    setTimeout(() => {
      get().dismissToast(id);
    }, toast.actionLabel ? 6500 : 3600);
  },

  dismissToast: (id) => {
    set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
  },

  checkForUpdates: async (silent = false) => {
    const status = await getPlatform().checkForUpdates(silent);
    set({ updateStatus: status });
  },

  applyUpdate: async () => {
    await getPlatform().applyUpdate();
  },

  rollbackOta: async () => {
    await getPlatform().rollbackOta();
    get().addToast({
      title: 'Version intégrée restaurée',
      detail: 'GOATEX MUSIC recharge la version d’origine.',
      tone: 'info',
    });
  },

  // Navigation stack
  currentNav: () => {
    const s = get();
    return s.navHistory[s.navIndex] || { section: 'home' };
  },

  navigate: (section, param) => {
    const s = get();
    const cur = s.navHistory[s.navIndex];
    if (cur && cur.section === section && cur.param === param) {
      if (s.stageOpen) set({ stageOpen: false });
      return;
    }
    const nextHistory = [...s.navHistory.slice(0, s.navIndex + 1), { section, param }].slice(-40);
    set({
      navHistory: nextHistory,
      navIndex: nextHistory.length - 1,
      stageOpen: false,
    });
  },

  goBack: () => {
    const s = get();
    if (s.stageOpen) {
      set({ stageOpen: false });
      return;
    }
    if (s.navIndex > 0) {
      set({ navIndex: s.navIndex - 1 });
    }
  },

  goForward: () => {
    const s = get();
    if (s.navIndex < s.navHistory.length - 1) {
      set({ navIndex: s.navIndex + 1 });
    }
  },

  canGoBack: () => get().navIndex > 0,
  canGoForward: () => get().navIndex < get().navHistory.length - 1,

  openAlbum: (albumKey) => get().navigate('album', albumKey),
  openArtist: (artistName) => get().navigate('artist', artistName),
  setLibraryTab: (tab) => set({ libraryTab: tab }),

  // Theme & Profile
  setTheme: (theme) => {
    const resolved = resolveThemeMode(theme);
    applyThemeToDom(resolved);
    set({ theme, resolvedTheme: resolved });
    get().persist();
  },

  toggleTheme: () => {
    const next: ThemeMode = get().resolvedTheme === 'dark' ? 'light' : 'dark';
    get().setTheme(next);
  },

  setUserName: (name) => {
    set({ userName: name.trim() || 'Auditeur GOATEX' });
    get().persist();
  },

  resetListeningStats: () => {
    set((s) => ({
      recentTrackIds: [],
      totalListenSeconds: 0,
      tracks: s.tracks.map((t) => ({ ...t, playCount: 0, lastPlayedAt: undefined })),
    }));
    get().persist();
    get().addToast({ title: 'Statistiques d’écoute réinitialisées', tone: 'info' });
  },

  importFiles: async () => {
    const imported = await getPlatform().importFiles();
    if (!imported.length) return;
    mergeImportedTracks(imported, get, set);
  },

  importFolder: async () => {
    const imported = await getPlatform().importFolder();
    if (!imported.length) return;
    mergeImportedTracks(imported, get, set);
  },

  importPaths: async (paths) => {
    const imported = await getPlatform().importPaths(paths);
    if (!imported.length) return;
    mergeImportedTracks(imported, get, set);
  },

  addTracks: (imported) => {
    if (!imported.length) return;
    mergeImportedTracks(imported, get, set);
  },

  removeTrack: (trackId) => {
    const wasCurrent = get().currentTrackId === trackId;
    const prevQueue = get().queue;
    const prevIdx = get().queueIndex;
    const nextQueue = prevQueue.filter((q) => q.trackId !== trackId);
    const removedGhostIds = new Set(
      get()
        .ghostClips.filter((g) => g.trackId === trackId)
        .map((g) => g.id)
    );

    set((s) => ({
      tracks: s.tracks.filter((t) => t.id !== trackId),
      recentTrackIds: s.recentTrackIds.filter((id) => id !== trackId),
      ghostClips: s.ghostClips.filter((g) => g.trackId !== trackId),
      markers: s.markers.filter((m) => m.trackId !== trackId),
      playlists: s.playlists.map((p) => ({
        ...p,
        items: p.items.filter((it) =>
          it.kind === 'track' ? it.trackId !== trackId : !removedGhostIds.has(it.ghostId)
        ),
      })),
      queue: nextQueue,
      queueIndex: wasCurrent
        ? -1
        : nextQueue.length === 0
          ? -1
          : Math.min(prevIdx, nextQueue.length - 1),
    }));
    get().persist();

    if (wasCurrent) {
      if (nextQueue.length > 0 && get().isPlaying) {
        const nextIdx = clamp(prevIdx, 0, nextQueue.length - 1);
        void playQueueItemAt(nextQueue, nextIdx, get, set);
      } else {
        audioEngine.stop();
        set({
          currentTrackId: null,
          activeGhostId: null,
          isPlaying: false,
          currentTime: 0,
          duration: 0,
          waveform: null,
          lyrics: EMPTY_LYRICS,
        });
      }
    }
  },

  updateTrackMeta: (trackId, partial) => {
    const cleanTitle = partial.title?.trim();
    const cleanArtist = partial.artist?.trim();
    if (!cleanTitle && !cleanArtist) return;

    set((s) => ({
      tracks: s.tracks.map((t) =>
        t.id === trackId
          ? {
              ...t,
              ...(cleanTitle ? { title: cleanTitle } : {}),
              ...(cleanArtist ? { artist: cleanArtist } : {}),
            }
          : t
      ),
      downloadHistory: s.downloadHistory.map((d) =>
        d.trackId === trackId
          ? {
              ...d,
              ...(cleanTitle ? { title: cleanTitle } : {}),
              ...(cleanArtist ? { uploader: cleanArtist } : {}),
            }
          : d
      ),
    }));

    const st = get();
    if (st.currentTrackId === trackId) {
      const updated = st.tracks.find((t) => t.id === trackId) || null;
      updateMediaSessionMetadata(updated, st.isPlaying, {
        onPlay: () => void audioEngine.play(),
        onPause: () => audioEngine.pause(),
        onPrev: () => void st.prevTrack(),
        onNext: () => void st.nextTrack(),
        onSeek: (t) => st.seek(t),
      });
    }
    st.persist();
    st.addToast({
      title: 'Informations modifiées',
      detail: cleanArtist ? `${cleanTitle || ''} • ${cleanArtist}`.replace(/^ • /, '') : cleanTitle,
      tone: 'success',
    });
  },

  playTrack: async (trackId, customQueue, startAt = 0, explicitQueueIndex?: number) => {
    const s = get();
    const track = s.tracks.find((t) => t.id === trackId);
    if (!track) return;

    const queue: PlaybackQueueItem[] =
      customQueue && customQueue.length > 0
        ? customQueue
        : s.tracks.map((t) => ({ kind: 'track', trackId: t.id }));
    const queueIndex =
      explicitQueueIndex !== undefined
        ? clamp(explicitQueueIndex, 0, queue.length - 1)
        : Math.max(
            0,
            queue.findIndex((q) => q.kind === 'track' && q.trackId === trackId)
          );
    if (customQueue !== s.queue) {
      shuffleVisitedIndices.clear();
    }
    shuffleVisitedIndices.add(queueIndex);

    const sameTrack = s.currentTrackId === track.id;
    const dur = track.duration || 0;
    const nextLoop: LoopConfig = sameTrack
      ? { ...s.loop, currentCount: 0 }
      : {
          ...s.loop,
          enabled: false,
          start: 0,
          end: dur > 0 ? Math.min(dur, Math.max(4, Math.min(15, dur * 0.25))) : 15,
          currentCount: 0,
          timerEndsAt: null,
        };

    audioEngine.setGhostBounds(null);
    audioEngine.setLoopConfig(nextLoop);

    const now = Date.now();
    const nextRecent = [track.id, ...s.recentTrackIds.filter((id) => id !== track.id)].slice(0, 30);

    set((st) => ({
      currentTrackId: track.id,
      activeGhostId: null,
      queue,
      queueIndex,
      duration: dur,
      currentTime: startAt,
      loop: nextLoop,
      recentTrackIds: nextRecent,
      tracks: st.tracks.map((t) =>
        t.id === track.id
          ? { ...t, playCount: (t.playCount || 0) + 1, lastPlayedAt: now }
          : t
      ),
    }));
    get().persist();

    await syncTrackAssets(track, get, set, true, startAt);
  },

  playGhostClip: async (ghostId, chainAll = false) => {
    const s = get();
    const ghost = s.ghostClips.find((g) => g.id === ghostId);
    if (!ghost) return;
    const track = s.tracks.find((t) => t.id === ghost.trackId);
    if (!track) {
      get().addToast({
        title: 'Source introuvable',
        detail: 'Le morceau original de ce Clip Fantôme a été supprimé.',
        tone: 'warning',
      });
      return;
    }

    const queue: PlaybackQueueItem[] = chainAll
      ? s.ghostClips.map((g) => ({ kind: 'ghost', trackId: g.trackId, ghostId: g.id }))
      : [{ kind: 'ghost', trackId: ghost.trackId, ghostId: ghost.id }];
    const queueIndex = Math.max(0, queue.findIndex((q) => q.ghostId === ghost.id));
    shuffleVisitedIndices.clear();
    shuffleVisitedIndices.add(queueIndex);

    const mode = findModeById(s.customModes, ghost.soundModeId);
    audioEngine.applySoundMode(mode, s.dspBypass);
    audioEngine.setPlaybackSpeed(ghost.speed, ghost.preservesPitch);

    const nextLoop: LoopConfig = {
      ...s.loop,
      enabled: !chainAll,
      mode: 'infinite',
      start: ghost.start,
      end: ghost.end,
      currentCount: 0,
      timerEndsAt: null,
    };

    audioEngine.setLoopConfig(nextLoop);
    audioEngine.setGhostBounds(chainAll ? { start: ghost.start, end: ghost.end } : null);

    set({
      currentTrackId: track.id,
      activeGhostId: ghost.id,
      queue,
      queueIndex,
      duration: track.duration || 0,
      currentTime: ghost.start,
      speed: ghost.speed,
      preservesPitch: ghost.preservesPitch,
      activeModeId: mode.id,
      workingMode: { ...mode, eq: [...mode.eq] },
      loop: nextLoop,
    });

    await syncTrackAssets(track, get, set, true, ghost.start);
  },

  playPlaylist: async (playlistId, startIndex = 0) => {
    const s = get();
    const pl = s.playlists.find((p) => p.id === playlistId);
    if (!pl || pl.items.length === 0) return;

    const queue: PlaybackQueueItem[] = [];
    for (const item of pl.items) {
      if (item.kind === 'track') {
        if (s.tracks.some((t) => t.id === item.trackId)) {
          queue.push({ kind: 'track', trackId: item.trackId });
        }
      } else {
        const g = s.ghostClips.find((c) => c.id === item.ghostId);
        if (g && s.tracks.some((t) => t.id === g.trackId)) {
          queue.push({ kind: 'ghost', trackId: g.trackId, ghostId: g.id });
        }
      }
    }
    if (queue.length === 0) return;

    shuffleVisitedIndices.clear();
    const idx = clamp(startIndex, 0, queue.length - 1);
    await playQueueItemAt(queue, idx, get, set);
  },

  playQueueIndex: async (index) => {
    const s = get();
    if (index < 0 || index >= s.queue.length) return;
    await playQueueItemAt(s.queue, index, get, set);
  },

  togglePlay: () => {
    const s = get();
    if (!s.currentTrackId && s.tracks.length > 0) {
      void s.playTrack(s.tracks[0].id);
      return;
    }
    audioEngine.togglePlay();
  },

  seek: (time) => {
    audioEngine.seek(time);
  },

  nextTrack: async () => {
    const s = get();
    if (s.queue.length === 0) {
      if (s.tracks.length > 0) await s.playTrack(s.tracks[0].id);
      return;
    }
    let nextIdx: number;
    if (s.shuffle && s.queue.length > 1) {
      const unvisited: number[] = [];
      for (let i = 0; i < s.queue.length; i++) {
        if (i !== s.queueIndex && !shuffleVisitedIndices.has(i)) {
          unvisited.push(i);
        }
      }
      if (unvisited.length === 0) {
        if (s.repeat === 'off') {
          shuffleVisitedIndices.clear();
          return;
        }
        shuffleVisitedIndices.clear();
        for (let i = 0; i < s.queue.length; i++) {
          if (i !== s.queueIndex) unvisited.push(i);
        }
      }
      nextIdx = unvisited[Math.floor(Math.random() * unvisited.length)];
    } else {
      nextIdx = s.queueIndex + 1;
      if (nextIdx >= s.queue.length) {
        if (s.repeat === 'all') nextIdx = 0;
        else return;
      }
    }
    await playQueueItemAt(s.queue, nextIdx, get, set);
  },

  prevTrack: async () => {
    const s = get();
    if (s.currentTime > 3 && !s.activeGhostId) {
      audioEngine.seek(0);
      return;
    }
    if (s.queue.length === 0) return;
    let prevIdx = s.queueIndex - 1;
    if (prevIdx < 0) prevIdx = s.queue.length - 1;
    await playQueueItemAt(s.queue, prevIdx, get, set);
  },

  setVolume: (vol) => {
    const clamped = clamp(vol, 0, 1);
    audioEngine.setVolume(clamped, false);
    set({ volume: clamped, muted: false });
    get().persist();
  },

  toggleMute: () => {
    const nextMuted = !get().muted;
    audioEngine.setVolume(get().volume, nextMuted);
    set({ muted: nextMuted });
  },

  toggleShuffle: () => set((s) => ({ shuffle: !s.shuffle })),

  cycleRepeat: () =>
    set((s) => ({
      repeat: s.repeat === 'off' ? 'all' : s.repeat === 'all' ? 'one' : 'off',
    })),

  toggleTrackFavorite: (trackId) => {
    set((s) => ({
      tracks: s.tracks.map((t) => (t.id === trackId ? { ...t, isFavorite: !t.isFavorite } : t)),
    }));
    get().persist();
  },

  toggleGhostFavorite: (ghostId) => {
    set((s) => ({
      ghostClips: s.ghostClips.map((g) => (g.id === ghostId ? { ...g, isFavorite: !g.isFavorite } : g)),
    }));
    get().persist();
  },

  setSpeed: (speed) => {
    const clamped = Number(clamp(speed, 0.25, 3.0).toFixed(2));
    audioEngine.setPlaybackSpeed(clamped, get().preservesPitch);
    set({ speed: clamped });
  },

  setPreservesPitch: (preserve) => {
    audioEngine.setPlaybackSpeed(get().speed, preserve);
    set({ preservesPitch: preserve });
  },

  updateRamp: (partial) => {
    const next = { ...get().ramp, ...partial };
    audioEngine.setRampConfig(next);
    set({ ramp: next });
    if (partial.enabled) {
      get().setSpeed(next.startSpeed);
      if (!get().loop.enabled) {
        get().toggleLoopEnabled();
      }
    }
  },

  updateLoop: (partial) => {
    const s = get();
    const dur = Math.max(0.2, s.duration || 600);
    let start = partial.start !== undefined ? clamp(partial.start, 0, Math.max(0, dur - 0.2)) : s.loop.start;
    let end = partial.end !== undefined ? clamp(partial.end, 0.2, dur) : s.loop.end;
    if (end <= start + 0.15) {
      if (partial.start !== undefined) {
        end = Math.min(dur, start + Math.max(0.5, s.loop.end - s.loop.start));
      } else {
        start = Math.max(0, end - 0.5);
      }
    }

    const nextMode = partial.mode ?? s.loop.mode;
    const nextEnabled = partial.enabled ?? s.loop.enabled;
    const nextTimerMin = partial.timerMinutes ?? s.loop.timerMinutes;

    let timerEndsAt = partial.timerEndsAt !== undefined ? partial.timerEndsAt : s.loop.timerEndsAt;
    if (
      nextEnabled &&
      nextMode === 'timer' &&
      (!s.loop.enabled || partial.mode === 'timer' || partial.timerMinutes !== undefined)
    ) {
      timerEndsAt = Date.now() + nextTimerMin * 60_000;
    } else if (!nextEnabled || nextMode !== 'timer') {
      timerEndsAt = null;
    }

    const nextLoop: LoopConfig = {
      ...s.loop,
      ...partial,
      start: Number(start.toFixed(3)),
      end: Number(end.toFixed(3)),
      timerEndsAt,
      currentCount:
        partial.enabled === true && !s.loop.enabled ? 0 : partial.currentCount ?? s.loop.currentCount,
    };

    audioEngine.setLoopConfig(nextLoop);
    set({ loop: nextLoop });
  },

  toggleLoopEnabled: () => {
    const s = get();
    const nextEnabled = !s.loop.enabled;
    s.updateLoop({ enabled: nextEnabled, currentCount: 0 });
    if (nextEnabled) {
      if (s.ramp.enabled) {
        s.setSpeed(s.ramp.startSpeed);
      }
      if (s.currentTime < s.loop.start || s.currentTime > s.loop.end) {
        audioEngine.seek(s.loop.start);
      }
      if (!s.isPlaying && s.currentTrackId) {
        void audioEngine.play();
      }
    }
  },

  capturePointA: () => {
    const s = get();
    const t = s.snapTimeToTransient(s.currentTime);
    const keepDur = Math.max(1, s.loop.end - s.loop.start);
    const newEnd = Math.min(s.duration || t + keepDur, t + keepDur);
    s.updateLoop({ start: t, end: newEnd });
  },

  capturePointB: () => {
    const s = get();
    const t = s.snapTimeToTransient(s.currentTime);
    if (t > s.loop.start + 0.2) {
      s.updateLoop({ end: t });
    } else {
      s.updateLoop({ start: Math.max(0, t - 4), end: t });
    }
  },

  setLoopDurationExact: (durationSec) => {
    const s = get();
    if (!Number.isFinite(durationSec) || durationSec < 0.2) return;
    const dur = s.duration || s.loop.start + durationSec;
    const end = Math.min(dur, s.loop.start + durationSec);
    const start = end - durationSec < 0 ? 0 : Math.min(s.loop.start, end - durationSec);
    s.updateLoop({ start, end });
  },

  snapTimeToTransient: (time) => {
    const s = get();
    if (!s.loop.beatSnap || !s.waveform?.transients?.length) return time;
    let best = time;
    let bestDist = 0.16;
    for (const tr of s.waveform.transients) {
      const dist = Math.abs(tr - time);
      if (dist < bestDist) {
        bestDist = dist;
        best = tr;
      }
    }
    return best;
  },

  triggerInstantCapture: () => {
    const s = get();
    if (!s.currentTrackId) {
      s.addToast({
        title: 'Aucune lecture en cours',
        detail: 'Lance un morceau pour utiliser la capture rétroactive.',
        tone: 'info',
      });
      return;
    }
    const end = Math.max(0.5, s.currentTime);
    const start = Math.max(0, end - s.captureLookbackSec);
    s.updateLoop({ start, end, enabled: true, currentCount: 0 });
    audioEngine.seek(start);
    s.addToast({
      title: `Capture -${s.captureLookbackSec}s prête en boucle`,
      detail: `${formatTime(start, true)} → ${formatTime(end, true)}`,
      tone: 'capture',
      actionLabel: 'Sauver Clip Fantôme',
      onAction: () => {
        get().saveCurrentAsGhostClip();
      },
    });
  },

  saveCurrentAsGhostClip: (customName) => {
    const s = get();
    const track = s.tracks.find((t) => t.id === s.currentTrackId);
    if (!track) return null;
    const { start, end } = s.loop;
    if (end <= start + 0.15) return null;

    const clip: GhostClip = {
      id: uid('ghost'),
      trackId: track.id,
      name: customName?.trim() || `${track.title} (${formatTime(start)}–${formatTime(end)})`,
      start,
      end,
      speed: s.speed,
      preservesPitch: s.preservesPitch,
      soundModeId: s.activeModeId,
      color: MARKER_COLORS[s.ghostClips.length % MARKER_COLORS.length],
      isFavorite: false,
      createdAt: Date.now(),
    };
    set((st) => ({ ghostClips: [clip, ...st.ghostClips] }));
    get().persist();
    get().addToast({
      title: 'Clip Fantôme sauvegardé',
      detail: `${clip.name} • 0 Ko utilisés sur le disque`,
      tone: 'success',
    });
    return clip;
  },

  deleteGhostClip: (ghostId) => {
    set((s) => ({
      ghostClips: s.ghostClips.filter((g) => g.id !== ghostId),
      playlists: s.playlists.map((p) => ({
        ...p,
        items: p.items.filter((it) => !(it.kind === 'ghost' && it.ghostId === ghostId)),
      })),
    }));
    get().persist();
  },

  addExportedTrack: (track) => {
    set((s) => ({
      tracks: [track, ...s.tracks.filter((t) => t.id !== track.id)],
    }));
    get().persist();
  },

  chooseExportDir: async () => {
    const dir = await getPlatform().chooseExportDir();
    if (dir) {
      set({ clipsExportDir: dir });
      get().persist();
    }
  },

  addMarkerAt: (time, label) => {
    const s = get();
    if (!s.currentTrackId) return;
    const existing = s.markers.filter((m) => m.trackId === s.currentTrackId);
    const marker: WaveformMarker = {
      id: uid('mk'),
      trackId: s.currentTrackId,
      time: Number(clamp(time, 0, s.duration || time).toFixed(3)),
      label: label?.trim() || `Repère ${existing.length + 1}`,
      color: MARKER_COLORS[existing.length % MARKER_COLORS.length],
    };
    set((st) => ({
      markers: [...st.markers, marker].sort((a, b) => a.time - b.time),
    }));
    get().persist();
  },

  deleteMarker: (markerId) => {
    set((s) => ({ markers: s.markers.filter((m) => m.id !== markerId) }));
    get().persist();
  },

  loopFromMarker: (markerId) => {
    const s = get();
    const trackMarkers = s.markers
      .filter((m) => m.trackId === s.currentTrackId)
      .sort((a, b) => a.time - b.time);
    const idx = trackMarkers.findIndex((m) => m.id === markerId);
    if (idx === -1) return;
    const start = trackMarkers[idx].time;
    const next = trackMarkers[idx + 1];
    const end = next ? next.time : Math.min(s.duration || start + 15, start + 15);
    s.updateLoop({ start, end, enabled: true, currentCount: 0 });
    audioEngine.seek(start);
    if (!s.isPlaying) void audioEngine.play();
  },

  createPlaylist: (name, description) => {
    const pl: Playlist = {
      id: uid('pl'),
      name: name.trim() || 'Nouvelle Playlist',
      description: description?.trim() || '',
      items: [],
      createdAt: Date.now(),
    };
    set((s) => ({ playlists: [pl, ...s.playlists] }));
    get().persist();
    get().navigate('playlists', pl.id);
    return pl;
  },

  renamePlaylist: (playlistId, name, description) => {
    set((s) => ({
      playlists: s.playlists.map((p) =>
        p.id === playlistId
          ? {
              ...p,
              name: name.trim() || p.name,
              description: description !== undefined ? description.trim() : p.description,
            }
          : p
      ),
    }));
    get().persist();
  },

  deletePlaylist: (playlistId) => {
    set((s) => ({
      playlists: s.playlists.filter((p) => p.id !== playlistId),
    }));
    get().persist();
    if (get().currentNav().section === 'playlists' && get().currentNav().param === playlistId) {
      get().navigate('playlists');
    }
  },

  addItemToPlaylist: (playlistId, item) => {
    set((s) => ({
      playlists: s.playlists.map((p) =>
        p.id === playlistId ? { ...p, items: [...p.items, item] } : p
      ),
    }));
    get().persist();
    const pl = get().playlists.find((p) => p.id === playlistId);
    get().addToast({
      title: `Ajouté à « ${pl?.name || 'Playlist'} »`,
      tone: 'success',
    });
  },

  removeItemFromPlaylist: (playlistId, index) => {
    set((s) => ({
      playlists: s.playlists.map((p) =>
        p.id === playlistId ? { ...p, items: p.items.filter((_, idx) => idx !== index) } : p
      ),
    }));
    get().persist();
  },

  selectSoundMode: (modeId, applyModeSpeed = true) => {
    const s = get();
    const mode = findModeById(s.customModes, modeId);
    const clone: SoundMode = { ...mode, eq: [...mode.eq] };
    audioEngine.applySoundMode(clone, s.dspBypass);

    let nextSpeed = s.speed;
    let nextPreserve = s.preservesPitch;
    if (applyModeSpeed && mode.defaultSpeed !== undefined) {
      nextSpeed = mode.defaultSpeed;
      nextPreserve = mode.defaultPreservesPitch ?? true;
      audioEngine.setPlaybackSpeed(nextSpeed, nextPreserve);
    }

    set({
      activeModeId: mode.id,
      workingMode: clone,
      speed: nextSpeed,
      preservesPitch: nextPreserve,
    });
    get().persist();
  },

  updateWorkingMode: (partial) => {
    const s = get();
    const next: SoundMode = {
      ...s.workingMode,
      ...partial,
      eq: partial.eq ? [...partial.eq] : [...s.workingMode.eq],
    };
    audioEngine.applySoundMode(next, s.dspBypass);
    set({ workingMode: next });
  },

  updateEqBand: (index, gainDb) => {
    const s = get();
    const eq = [...s.workingMode.eq];
    eq[index] = clamp(gainDb, -12, 12);
    s.updateWorkingMode({ eq });
  },

  toggleDspBypass: () => {
    const nextBypass = !get().dspBypass;
    audioEngine.applySoundMode(get().workingMode, nextBypass);
    set({ dspBypass: nextBypass });
  },

  saveWorkingAsCustomMode: (name, subtitle) => {
    const s = get();
    const mode: SoundMode = {
      ...s.workingMode,
      id: uid('mode'),
      name: name.trim() || 'Mode Perso',
      subtitle: subtitle?.trim() || 'Réglage Alchimie Sonore personnalisé',
      accentColor: MARKER_COLORS[s.customModes.length % MARKER_COLORS.length],
      isBuiltIn: false,
      eq: [...s.workingMode.eq],
      defaultSpeed: s.speed,
      defaultPreservesPitch: s.preservesPitch,
    };
    set((st) => ({
      customModes: [mode, ...st.customModes],
      activeModeId: mode.id,
      workingMode: { ...mode, eq: [...mode.eq] },
    }));
    get().persist();
    get().addToast({
      title: `Mode « ${mode.name} » sauvegardé`,
      detail: 'Disponible hors ligne à tout moment.',
      tone: 'success',
    });
    return mode;
  },

  deleteCustomMode: (modeId) => {
    set((s) => ({
      customModes: s.customModes.filter((m) => m.id !== modeId),
      activeModeId: s.activeModeId === modeId ? 'studio-flat' : s.activeModeId,
    }));
    get().persist();
  },

  setInterfaceMode: async (mode) => {
    if (mode === 'immersion') {
      set({ interfaceMode: 'studio', stageOpen: true });
      await getPlatform().setWindowMode('studio');
      return;
    }
    set({ interfaceMode: mode, stageOpen: false });
    await getPlatform().setWindowMode(mode);
  },

  setStageOpen: (open, tab) =>
    set((s) => ({
      stageOpen: open,
      stageTab: tab ?? s.stageTab,
    })),

  setStageTab: (tab) => set({ stageTab: tab }),
  setMobileDrawerOpen: (open) => set({ mobileDrawerOpen: open }),
  setSearchQuery: (q) => set({ searchQuery: q }),
  setSortBy: (sort) => set({ sortBy: sort }),
  setExportModalOpen: (open) => set({ exportModalOpen: open }),
  setShortcutsModalOpen: (open) => set({ shortcutsModalOpen: open }),
  setCaptureLookbackSec: (sec) => {
    set({ captureLookbackSec: clamp(sec, 5, 60) });
    get().persist();
  },

  // Downloader Actions
  setDownloadUrlInput: (url) => set({ downloadUrlInput: url }),
  setDownloadCustomTitle: (title) => set({ downloadCustomTitle: title }),
  resetDownloadCustomTitle: () =>
    set((s) => ({
      downloadCustomTitle: s.downloadInspectResult?.title || '',
    })),
  setDownloadCustomArtist: (artist) => set({ downloadCustomArtist: artist }),
  resetDownloadCustomArtist: () =>
    set((s) => ({
      downloadCustomArtist: s.downloadInspectResult?.uploader || '',
    })),
  setDownloadTrimEnabled: (enabled) => set({ downloadTrimEnabled: enabled }),
  setDownloadTrimRange: (startSec, endSec) =>
    set((s) => {
      const maxDur =
        s.downloadInspectResult?.duration && s.downloadInspectResult.duration > 0
          ? s.downloadInspectResult.duration
          : Number.POSITIVE_INFINITY;
      const safeStart = clamp(Number.isFinite(startSec) ? startSec : 0, 0, Math.max(0, maxDur - 1));
      const safeEnd = clamp(
        Number.isFinite(endSec) ? endSec : safeStart + 10,
        safeStart + 1,
        maxDur
      );
      return {
        downloadTrimStartSec: safeStart,
        downloadTrimEndSec: safeEnd,
      };
    }),
  setDownloadMode: (mode) => set({ downloadMode: mode }),
  setDownloadVideoQuality: (q) => set({ downloadVideoQuality: q }),
  setDownloadAudioFormat: (fmt) => set({ downloadAudioFormat: fmt }),

  chooseDownloadDir: async () => {
    const dir = await getPlatform().chooseDownloadDir();
    if (dir) set({ downloadDir: dir });
  },

  inspectDownloadUrl: async (explicitUrl?: string) => {
    const s = get();
    const cleaned = (explicitUrl ?? s.downloadUrlInput).trim();
    if (!cleaned || s.downloadInspecting) return;
    set({
      downloadInspecting: true,
      downloadInspectResult: null,
      downloadCustomTitle: '',
      downloadCustomArtist: '',
      downloadTrimEnabled: false,
      downloadTrimStartSec: 0,
      downloadTrimEndSec: 30,
    });
    const res = await getPlatform().inspectMediaUrl(cleaned);
    let nextQuality = get().downloadVideoQuality;
    if (res.success && res.videoHeights && res.videoHeights.length > 0) {
      nextQuality = res.videoHeights.includes(1080)
        ? '1080'
        : String(res.videoHeights[0]);
    }
    const maxSec = res.success && res.duration && res.duration > 0 ? Math.max(1, Math.floor(res.duration)) : 30;
    set({
      downloadInspecting: false,
      downloadInspectResult: res,
      downloadVideoQuality: nextQuality,
      downloadCustomTitle: res.success ? res.title || '' : '',
      downloadCustomArtist: res.success ? res.uploader || '' : '',
      downloadTrimEnabled: false,
      downloadTrimStartSec: 0,
      downloadTrimEndSec: maxSec,
    });
  },

  startDownload: async () => {
    const s = get();
    const inspect = s.downloadInspectResult;
    if (!inspect?.success) return;

    const jobId = `dl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const customTitle = s.downloadCustomTitle.trim() || inspect.title || 'Téléchargement GOATEX';
    const customArtist = s.downloadCustomArtist.trim() || inspect.uploader || 'GOATEX';
    const maxDur =
      inspect.duration && inspect.duration > 0 ? inspect.duration : Number.POSITIVE_INFINITY;
    const trimStart = Math.max(
      0,
      Number.isFinite(s.downloadTrimStartSec) ? s.downloadTrimStartSec : 0
    );
    const rawEnd = Number.isFinite(s.downloadTrimEndSec) ? s.downloadTrimEndSec : trimStart + 30;
    const trimEnd = Math.min(maxDur, Math.max(trimStart + 1, rawEnd));
    const trimActive = Boolean(s.downloadTrimEnabled && trimEnd > trimStart + 0.5);

    const baseBadge =
      s.downloadMode === 'video'
        ? s.downloadVideoQuality === 'best'
          ? 'MP4 Max'
          : `MP4 ${s.downloadVideoQuality}p`
        : s.downloadAudioFormat.toUpperCase();
    const badge = trimActive
      ? `${baseBadge} • ${formatTime(trimStart)}–${formatTime(trimEnd)}`
      : baseBadge;

    const newRecord: DownloadRecord = {
      jobId,
      url: inspect.url,
      title: customTitle,
      uploader: customArtist,
      extractor: inspect.extractor,
      mode: s.downloadMode,
      badge,
      status: 'preparing',
      percent: 1,
      detail: 'Démarrage du téléchargement…',
      duration: trimActive ? Math.max(1, trimEnd - trimStart) : inspect.duration,
      thumbnailDataUrl: inspect.thumbnailDataUrl,
      trimEnabled: trimActive,
      trimStartSec: trimActive ? trimStart : undefined,
      trimEndSec: trimActive ? trimEnd : undefined,
      createdAt: Date.now(),
    };

    set((st) => ({
      downloadHistory: [newRecord, ...st.downloadHistory].slice(0, 200),
    }));
    get().persist();

    const res = await getPlatform().startMediaDownload({
      jobId,
      url: inspect.url,
      mode: s.downloadMode,
      videoQuality: s.downloadVideoQuality,
      audioFormat: s.downloadAudioFormat,
      outputDir: s.downloadDir || undefined,
      title: customTitle,
      artist: customArtist,
      thumbnailDataUrl: inspect.thumbnailDataUrl,
      badge,
      trimEnabled: trimActive,
      trimStartSec: trimActive ? trimStart : undefined,
      trimEndSec: trimActive ? trimEnd : undefined,
    });
    applyDownloadProgressEvent(res, get, set);
  },

  redownloadRecord: (rec) => {
    set({
      downloadUrlInput: rec.url,
      downloadMode: rec.mode,
    });
    void get().inspectDownloadUrl(rec.url);
  },

  cancelDownload: async (jobId) => {
    await getPlatform().cancelMediaDownload(jobId);
  },

  removeDownloadRecord: (jobId) => {
    set((s) => ({
      downloadHistory: s.downloadHistory.filter((d) => d.jobId !== jobId),
    }));
    get().persist();
  },

  clearCompletedDownloads: () => {
    set((s) => ({
      downloadHistory: s.downloadHistory.filter(
        (d) => d.status === 'preparing' || d.status === 'downloading' || d.status === 'processing'
      ),
    }));
    get().persist();
  },

  updateDownloaderEngine: async () => {
    await getPlatform().updateDownloaderEngine();
  },

  openDownloadedItem: async (rec) => {
    const s = get();
    const track =
      (rec.trackId ? s.tracks.find((t) => t.id === rec.trackId) : undefined) ||
      (rec.outputPath ? s.tracks.find((t) => t.filePath === rec.outputPath) : undefined);

    if (track) {
      await s.playTrack(track.id);
      if (track.isVideo || rec.mode === 'video') {
        s.setStageOpen(true);
      }
      return;
    }

    if (rec.outputPath) {
      await getPlatform().revealInFolder(rec.outputPath);
    }
  },

  handleDownloadNotificationClick: (payload) => {
    const s = get();
    if (s.interfaceMode === 'capsule') {
      void s.setInterfaceMode('studio');
    }
    set({
      mobileDrawerOpen: false,
      exportModalOpen: false,
      shortcutsModalOpen: false,
      highlightedDownloadId: payload.jobId,
    });
    s.navigate('download');

    const rec = s.downloadHistory.find(
      (d) => d.jobId === payload.jobId || (payload.trackId && d.trackId === payload.trackId)
    );
    const trackId = payload.trackId || rec?.trackId;
    if (trackId && s.tracks.some((t) => t.id === trackId)) {
      void s.playTrack(trackId).then(() => {
        if (payload.isVideo || rec?.mode === 'video') {
          set({ stageOpen: true });
        }
      });
    }
  },

  clearHighlightedDownload: () => set({ highlightedDownloadId: null }),
}));

async function syncTrackAssets(
  track: Track,
  get: () => StudioState,
  set: (partial: Partial<StudioState>) => void,
  autoPlay: boolean,
  startAt = 0
): Promise<void> {
  const reqSeq = ++syncRequestSeq;

  // 1. Dynamic artwork palette (100% offline)
  void extractArtworkPalette(track.coverDataUrl).then((pal) => {
    if (reqSeq === syncRequestSeq && get().currentTrackId === track.id) {
      applyPaletteToDom(pal.rgb);
      set({
        artworkAccent: pal.accent,
        artworkRgb: pal.rgb,
        artworkSecondaryRgb: pal.secondaryRgb,
      });
    }
  });

  // 2. Audio source playback
  try {
    const url = await getPlatform().getPlayableUrl(track.filePath, track.needsTranscode);
    if (reqSeq !== syncRequestSeq || get().currentTrackId !== track.id) return;
    await audioEngine.loadSource(url, startAt, autoPlay);
  } catch (err) {
    if (autoPlay && reqSeq === syncRequestSeq) {
      get().addToast({
        title: 'Erreur de lecture',
        detail: err instanceof Error ? err.message : 'Impossible de lire ce fichier audio.',
        tone: 'warning',
      });
    }
  }

  if (reqSeq !== syncRequestSeq || get().currentTrackId !== track.id) return;

  // 3. Waveform PCM peaks (cached)
  const cachedWf = waveformCache.get(track.id);
  if (cachedWf) {
    set({ waveform: cachedWf, waveformLoading: false });
  } else {
    set({ waveform: null, waveformLoading: true });
    void getPlatform().extractWaveformPeaks(track.filePath, 900).then((wf) => {
      if (wf) waveformCache.set(track.id, wf);
      if (reqSeq === syncRequestSeq && get().currentTrackId === track.id) {
        set({
          waveform: wf,
          waveformLoading: false,
          duration: wf?.duration || get().duration,
        });
      }
    });
  }

  // 4. Local lyrics (.lrc / embedded / .txt, cached)
  const cachedLyrics = lyricsCache.get(track.id);
  if (cachedLyrics) {
    set({ lyrics: cachedLyrics, lyricsLoading: false });
  } else {
    set({ lyrics: EMPTY_LYRICS, lyricsLoading: true });
    void getPlatform().getTrackLyrics(track.filePath).then((lyr) => {
      lyricsCache.set(track.id, lyr);
      if (reqSeq === syncRequestSeq && get().currentTrackId === track.id) {
        set({ lyrics: lyr, lyricsLoading: false });
      }
    });
  }
}

const notifiedDoneJobs = new Set<string>();

function applyDownloadProgressEvent(
  ev: DownloadProgressEvent,
  get: () => StudioState,
  set: (fn: (s: StudioState) => Partial<StudioState>) => void
): void {
  const existing = get().downloadHistory.find((d) => d.jobId === ev.jobId);
  const prevStatus = existing?.status;
  const terminal = ev.status === 'done' || ev.status === 'error' || ev.status === 'canceled';

  set((s) => ({
    downloadHistory: s.downloadHistory.map((d) =>
      d.jobId === ev.jobId
        ? {
            ...d,
            status: ev.status,
            percent: ev.percent,
            speed: ev.speed ?? d.speed,
            eta: ev.eta ?? d.eta,
            detail: ev.detail ?? d.detail,
            outputPath: ev.outputPath ?? d.outputPath,
            trackId: ev.track?.id ?? d.trackId,
            title: ev.track?.title || d.title,
            uploader: ev.track?.artist || d.uploader,
            fileSize: ev.track?.fileSize ?? d.fileSize,
            duration: ev.track?.duration ?? d.duration,
            thumbnailDataUrl: ev.track?.coverDataUrl || d.thumbnailDataUrl,
            badge:
              d.mode === 'audio' && ev.track?.format
                ? d.trimEnabled && d.trimStartSec !== undefined && d.trimEndSec !== undefined
                  ? `${ev.track.format} • ${formatTime(d.trimStartSec)}–${formatTime(d.trimEndSec)}`
                  : ev.track.format
                : d.badge,
            error: ev.error,
            completedAt: terminal ? d.completedAt || Date.now() : d.completedAt,
          }
        : d
    ),
  }));

  if (ev.status === 'done' && prevStatus !== 'done' && !notifiedDoneJobs.has(ev.jobId)) {
    notifiedDoneJobs.add(ev.jobId);
    if (ev.track) {
      mergeImportedTracks([ev.track], get, set, { autoPlayIfEmpty: false, silentToast: true });
    } else {
      get().persist();
    }

    const updatedRec = get().downloadHistory.find((d) => d.jobId === ev.jobId);
    const title = ev.track?.title || updatedRec?.title || 'Média téléchargé';
    get().addToast({
      title: `Téléchargement terminé : ${title}`,
      detail: 'Clique pour voir et lire directement dans GOATEX MUSIC.',
      tone: 'success',
      actionLabel: 'Voir',
      onAction: () => {
        get().handleDownloadNotificationClick({
          jobId: ev.jobId,
          trackId: ev.track?.id || updatedRec?.trackId,
          outputPath: ev.outputPath || updatedRec?.outputPath,
          isVideo: Boolean(ev.track?.isVideo || updatedRec?.mode === 'video'),
        });
      },
    });
  } else if (ev.status === 'error' && prevStatus !== 'error' && !notifiedDoneJobs.has(ev.jobId)) {
    notifiedDoneJobs.add(ev.jobId);
    get().persist();
    get().addToast({
      title: 'Échec du téléchargement',
      detail: ev.error || 'Vérifie ta connexion ou essaie un autre format.',
      tone: 'warning',
    });
  } else if (ev.status === 'canceled' && prevStatus !== 'canceled') {
    get().persist();
  }
  if (terminal) {
    trySilentOtaReload(get);
  }
}

function mergeImportedTracks(
  imported: Track[],
  get: () => StudioState,
  set: (fn: (s: StudioState) => Partial<StudioState>) => void,
  opts: { autoPlayIfEmpty?: boolean; silentToast?: boolean } = {}
): void {
  const existingMap = new Map(get().tracks.map((t) => [t.id, t]));
  let addedCount = 0;
  for (const t of imported) {
    if (!existingMap.has(t.id)) {
      existingMap.set(t.id, t);
      addedCount++;
    }
  }
  const merged = Array.from(existingMap.values()).sort((a, b) => b.addedAt - a.addedAt);
  set(() => ({ tracks: merged }));
  get().persist();

  if (!opts.silentToast) {
    get().addToast({
      title:
        addedCount > 0
          ? `${addedCount} morceau${addedCount > 1 ? 'x' : ''} importé${addedCount > 1 ? 's' : ''}`
          : 'Fichiers déjà présents dans GOATEX MUSIC',
      tone: addedCount > 0 ? 'success' : 'info',
    });
  }

  if (opts.autoPlayIfEmpty !== false && !get().currentTrackId && imported.length > 0) {
    void get().playTrack(imported[0].id);
  }
}

async function playQueueItemAt(
  queue: PlaybackQueueItem[],
  startIdx: number,
  get: () => StudioState,
  set: (partial: Partial<StudioState>) => void
): Promise<void> {
  const s = get();
  for (let offset = 0; offset < queue.length; offset++) {
    const idx = (startIdx + offset) % queue.length;
    if (offset > 0 && idx < startIdx && s.repeat !== 'all') break;
    const item = queue[idx];
    if (!item) continue;

    if (item.kind === 'ghost' && item.ghostId) {
      const ghost = s.ghostClips.find((g) => g.id === item.ghostId);
      const track = ghost ? s.tracks.find((t) => t.id === ghost.trackId) : undefined;
      if (!ghost || !track) continue;

      shuffleVisitedIndices.add(idx);
      const mode = findModeById(s.customModes, ghost.soundModeId);
      audioEngine.applySoundMode(mode, s.dspBypass);
      audioEngine.setPlaybackSpeed(ghost.speed, ghost.preservesPitch);

      const nextLoop: LoopConfig = {
        ...s.loop,
        enabled: false,
        mode: 'infinite',
        start: ghost.start,
        end: ghost.end,
        currentCount: 0,
        timerEndsAt: null,
      };
      audioEngine.setLoopConfig(nextLoop);
      audioEngine.setGhostBounds({ start: ghost.start, end: ghost.end });

      set({
        currentTrackId: track.id,
        activeGhostId: ghost.id,
        queue,
        queueIndex: idx,
        duration: track.duration || 0,
        currentTime: ghost.start,
        speed: ghost.speed,
        preservesPitch: ghost.preservesPitch,
        activeModeId: mode.id,
        workingMode: { ...mode, eq: [...mode.eq] },
        loop: nextLoop,
      });

      await syncTrackAssets(track, get, set, true, ghost.start);
      return;
    }

    const track = s.tracks.find((t) => t.id === item.trackId);
    if (!track) continue;

    shuffleVisitedIndices.add(idx);
    await (get().playTrack as (
      id: string,
      q?: PlaybackQueueItem[],
      startAt?: number,
      idx?: number
    ) => Promise<void>)(item.trackId, queue, 0, idx);
    return;
  }
}
