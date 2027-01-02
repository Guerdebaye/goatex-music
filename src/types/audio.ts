export interface Track {
  id: string;
  filePath: string;
  title: string;
  artist: string;
  album: string;
  duration: number;
  format: string;
  bitrate?: number;
  sampleRate?: number;
  fileSize: number;
  coverDataUrl?: string;
  addedAt: number;
  isFavorite: boolean;
  isVideo?: boolean;
  isExportedClip?: boolean;
  sourceTrackTitle?: string;
  needsTranscode?: boolean;
  playCount?: number;
  lastPlayedAt?: number;
}

export interface GhostClip {
  id: string;
  trackId: string;
  name: string;
  start: number;
  end: number;
  speed: number;
  preservesPitch: boolean;
  soundModeId: string;
  color: string;
  isFavorite: boolean;
  createdAt: number;
}

export interface WaveformMarker {
  id: string;
  trackId: string;
  time: number;
  label: string;
  color: string;
}

export type PlaylistItem =
  | { kind: 'track'; trackId: string }
  | { kind: 'ghost'; ghostId: string };

export interface Playlist {
  id: string;
  name: string;
  description?: string;
  items: PlaylistItem[];
  createdAt: number;
}

export type ReverbSize = 'room' | 'studio' | 'hall' | 'cathedral';

export interface SoundMode {
  id: string;
  name: string;
  subtitle: string;
  accentColor: string;
  isBuiltIn: boolean;
  eq: number[]; // 10 bands, -12 to +12 dB
  reverbMix: number; // 0..1
  reverbSize: ReverbSize;
  lofiAmount: number; // 0..1
  vinylCrackle: number; // 0..1
  compressorAmount: number; // 0..1
  spatial8D: number; // 0..1
  spatial8DRate: number; // Hz
  defaultSpeed?: number;
  defaultPreservesPitch?: boolean;
}

export type LoopModeType = 'infinite' | 'count' | 'timer';

export interface LoopConfig {
  enabled: boolean;
  start: number;
  end: number;
  mode: LoopModeType;
  targetCount: number;
  currentCount: number;
  timerMinutes: number;
  timerEndsAt: number | null;
  seamlessCrossfadeMs: number;
  beatSnap: boolean;
}

export interface RampConfig {
  enabled: boolean;
  startSpeed: number;
  targetSpeed: number;
  stepPerLoop: number;
}

export interface LyricsLine {
  time?: number; // seconds if synced
  text: string;
}

export interface LyricsData {
  synced: boolean;
  source: 'lrc' | 'embedded' | 'txt' | 'none';
  lines: LyricsLine[];
}

export type ThemeMode = 'dark' | 'light' | 'system';
export type InterfaceMode = 'studio' | 'immersion' | 'capsule';
export type RepeatMode = 'off' | 'all' | 'one';

export type NavSection =
  | 'home'
  | 'search'
  | 'library'
  | 'favorites'
  | 'playlists'
  | 'studio'
  | 'clips'
  | 'alchemy'
  | 'download'
  | 'guide'
  | 'settings'
  | 'album'
  | 'artist';

export interface NavEntry {
  section: NavSection;
  param?: string; // playlistId, albumKey, artistName, or library tab
}

export type LibraryTab = 'tracks' | 'albums' | 'artists';

export interface ExportAudioOptions {
  sourcePath: string;
  outputDir: string;
  fileName: string;
  artist?: string;
  format: 'mp3' | 'wav' | 'flac' | 'ogg' | 'm4a' | 'mp4';
  start: number;
  end: number;
  fadeInSec: number;
  fadeOutSec: number;
  bakeSpeed: boolean;
  speed: number;
  preservesPitch: boolean;
}

export interface ExportAudioResult {
  success: boolean;
  outputPath?: string;
  track?: Track;
  error?: string;
}

export interface WaveformData {
  peaks: number[];
  transients: number[];
  duration: number;
}

export interface PersistedData {
  tracks: Track[];
  playlists: Playlist[];
  ghostClips: GhostClip[];
  markers: WaveformMarker[];
  customModes: SoundMode[];
  clipsExportDir: string;
  volume: number;
  activeModeId: string;
  captureLookbackSec: number;
  lastTrackId: string | null;
  theme: ThemeMode;
  recentTrackIds: string[];
  totalListenSeconds: number;
  userName: string;
  downloadHistory?: DownloadRecord[];
}

export interface ToastMessage {
  id: string;
  title: string;
  detail?: string;
  tone: 'info' | 'success' | 'warning' | 'capture';
  actionLabel?: string;
  onAction?: () => void;
}

export type UpdateStateKind =
  | 'idle'
  | 'checking'
  | 'downloading'
  | 'ready'
  | 'up-to-date'
  | 'offline'
  | 'error';

export interface UpdateStatus {
  state: UpdateStateKind;
  kind?: 'ota' | 'native';
  currentAppVersion: string;
  currentBundleVersion: string;
  availableVersion?: string;
  notes?: string;
  progress?: number;
  otaActive?: boolean;
  justUpdated?: boolean;
  error?: string;
}

export type DownloadMode = 'video' | 'audio';
export type DownloadAudioFormat = 'mp3' | 'm4a' | 'wav' | 'flac';

export interface MediaInspectResult {
  success: boolean;
  url: string;
  title?: string;
  uploader?: string;
  duration?: number;
  thumbnailDataUrl?: string;
  extractor?: string;
  videoHeights?: number[];
  formatSizes?: Record<string, number>;
  audioEstimatedBytes?: number;
  error?: string;
}

export interface DownloadMediaOptions {
  jobId: string;
  url: string;
  mode: DownloadMode;
  videoQuality: string; // 'best' | '2160' | '1440' | '1080' | '720' | '480' | '360'
  audioFormat: DownloadAudioFormat;
  outputDir?: string;
  title?: string;
  artist?: string;
  thumbnailDataUrl?: string;
  badge?: string;
  trimEnabled?: boolean;
  trimStartSec?: number;
  trimEndSec?: number;
}

export interface DownloadProgressEvent {
  jobId: string;
  status: 'preparing' | 'downloading' | 'processing' | 'done' | 'error' | 'canceled';
  percent: number;
  speed?: string;
  eta?: string;
  detail?: string;
  outputPath?: string;
  track?: Track;
  error?: string;
}

export interface DownloadRecord {
  jobId: string;
  url: string;
  title: string;
  uploader?: string;
  extractor?: string;
  mode: DownloadMode;
  badge: string;
  status: 'preparing' | 'downloading' | 'processing' | 'done' | 'error' | 'canceled';
  percent: number;
  speed?: string;
  eta?: string;
  detail?: string;
  outputPath?: string;
  trackId?: string;
  fileSize?: number;
  duration?: number;
  thumbnailDataUrl?: string;
  error?: string;
  createdAt: number;
  completedAt?: number;
  trimEnabled?: boolean;
  trimStartSec?: number;
  trimEndSec?: number;
}

export interface DownloadNotificationPayload {
  jobId: string;
  trackId?: string;
  outputPath?: string;
  isVideo?: boolean;
}

export interface DownloaderStatus {
  supported: boolean;
  engineReady: boolean;
  engineVersion?: string;
  updating?: boolean;
  progress?: number;
  defaultDownloadDir: string;
  detail?: string;
  error?: string;
}

export interface GoatexAPI {
  loadData: () => Promise<PersistedData>;
  saveData: (data: PersistedData) => Promise<boolean>;
  importFiles: () => Promise<Track[]>;
  importFolder: () => Promise<Track[]>;
  importPaths: (paths: string[]) => Promise<Track[]>;
  chooseExportDir: () => Promise<string | null>;
  getDefaultExportDir: () => Promise<string>;
  getPlayableUrl: (filePath: string, needsTranscode?: boolean) => Promise<string>;
  extractWaveformPeaks: (filePath: string, buckets?: number) => Promise<WaveformData | null>;
  getTrackLyrics: (filePath: string) => Promise<LyricsData>;
  exportAudioClip: (options: ExportAudioOptions) => Promise<ExportAudioResult>;
  revealInFolder: (filePath: string) => Promise<void>;
  setWindowMode: (mode: InterfaceMode) => Promise<void>;
  windowMinimize: () => void;
  windowToggleMaximize: () => void;
  windowClose: () => void;
  onGlobalCapture: (callback: () => void) => () => void;
  onGlobalPlayPause: (callback: () => void) => () => void;
  onGlobalNextTrack: (callback: () => void) => () => void;
  onGlobalPrevTrack: (callback: () => void) => () => void;
  onExportProgress: (callback: (percent: number) => void) => () => void;
  getPathForFile: (file: File) => string;
  getUpdateStatus: () => Promise<UpdateStatus>;
  checkForUpdates: (silent?: boolean) => Promise<UpdateStatus>;
  applyUpdate: () => Promise<void>;
  rollbackOta: () => Promise<void>;
  onUpdateStatus: (callback: (status: UpdateStatus) => void) => () => void;
  getDownloaderStatus: () => Promise<DownloaderStatus>;
  ensureDownloaderEngine: () => Promise<DownloaderStatus>;
  updateDownloaderEngine: () => Promise<DownloaderStatus>;
  chooseDownloadDir: () => Promise<string | null>;
  inspectMediaUrl: (url: string) => Promise<MediaInspectResult>;
  startMediaDownload: (options: DownloadMediaOptions) => Promise<DownloadProgressEvent>;
  cancelMediaDownload: (jobId: string) => Promise<boolean>;
  onDownloadProgress: (callback: (ev: DownloadProgressEvent) => void) => () => void;
  onDownloaderStatus: (callback: (st: DownloaderStatus) => void) => () => void;
  onDownloadNotificationClick: (callback: (payload: DownloadNotificationPayload) => void) => () => void;
}

declare global {
  interface Window {
    goatex: GoatexAPI;
    sonicforge: GoatexAPI;
  }
}
