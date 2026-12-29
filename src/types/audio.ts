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
  format: 'mp3' | 'wav' | 'flac' | 'ogg' | 'm4a';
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
}

declare global {
  interface Window {
    goatex: GoatexAPI;
    sonicforge: GoatexAPI;
  }
}
