import {
  app,
  BrowserWindow,
  dialog,
  globalShortcut,
  ipcMain,
  nativeImage,
  protocol,
  screen,
  shell,
} from 'electron';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import {
  applyUpdate,
  checkForUpdates,
  getActiveIndexHtmlPath,
  getUpdateStatus,
  onUpdaterStatus,
  rollbackOta,
} from './updater';
import { registerDownloaderIpc } from './downloader';
import type {
  ExportAudioOptions,
  ExportAudioResult,
  InterfaceMode,
  LyricsData,
  LyricsLine,
  PersistedData,
  Track,
  WaveformData,
} from '../src/types/audio';

// Register custom local media scheme BEFORE app ready (supports Range streaming offline)
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'sonicmedia',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true,
      bypassCSP: true,
      corsEnabled: true,
    },
  },
]);

const NATIVE_AUDIO_EXTENSIONS = new Set([
  '.mp3',
  '.wav',
  '.flac',
  '.ogg',
  '.oga',
  '.m4a',
  '.aac',
  '.opus',
  '.m4b',
  '.m4r',
]);

const VIDEO_NATIVE_EXTENSIONS = new Set(['.mp4', '.webm', '.mov', '.m4v']);

const AUDIO_TRANSCODE_EXTENSIONS = new Set([
  '.wma',
  '.aiff',
  '.aif',
  '.alac',
  '.ape',
  '.wv',
  '.ac3',
  '.amr',
  '.mka',
  '.caf',
  '.au',
  '.dts',
  '.spx',
  '.mp2',
]);

const VIDEO_TRANSCODE_EXTENSIONS = new Set(['.mkv', '.avi', '.flv', '.wmv', '.ts', '.3gp']);

const ALL_AUDIO_EXTENSIONS = new Set([
  ...NATIVE_AUDIO_EXTENSIONS,
  ...AUDIO_TRANSCODE_EXTENSIONS,
]);

const ALL_VIDEO_EXTENSIONS = new Set([
  ...VIDEO_NATIVE_EXTENSIONS,
  ...VIDEO_TRANSCODE_EXTENSIONS,
]);

const ALL_MEDIA_EXTENSIONS = new Set([
  ...ALL_AUDIO_EXTENSIONS,
  ...ALL_VIDEO_EXTENSIONS,
]);

const MIME_BY_EXT: Record<string, string> = {
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.flac': 'audio/flac',
  '.ogg': 'audio/ogg',
  '.oga': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.m4b': 'audio/mp4',
  '.m4r': 'audio/mp4',
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.mov': 'video/mp4',
  '.webm': 'video/webm',
  '.aac': 'audio/aac',
  '.opus': 'audio/opus',
};

let mainWindow: BrowserWindow | null = null;
let savedNormalBounds: Electron.Rectangle | null = null;
let savedWasMaximized = false;
let currentMode: InterfaceMode = 'studio';

function getFfmpegPath(): string {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const rawPath = require('ffmpeg-static') as string;
  if (!rawPath) throw new Error('ffmpeg-static introuvable');
  return rawPath.replace('app.asar', 'app.asar.unpacked');
}

function getDbPath(): string {
  return path.join(app.getPath('userData'), 'goatex-music-db.json');
}

function getLegacyDbPath(): string {
  return path.join(app.getPath('userData'), 'sonicforge-studio-db.json');
}

function getDefaultExportDir(): string {
  const dir = path.join(app.getPath('documents'), 'GOATEX Music Clips');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function getTranscodeCacheDir(): string {
  const dir = path.join(os.tmpdir(), 'goatex-music-cache');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function defaultPersistedData(): PersistedData {
  return {
    tracks: [],
    playlists: [],
    ghostClips: [],
    markers: [],
    customModes: [],
    clipsExportDir: getDefaultExportDir(),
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

let pendingDbSave: PersistedData | null = null;
let dbWriteQueue: Promise<boolean> = Promise.resolve(true);

function compressCoverBuffer(raw: Buffer): string | undefined {
  try {
    const img = nativeImage.createFromBuffer(raw);
    if (!img.isEmpty()) {
      const size = img.getSize();
      const maxSide = 320;
      const resized =
        size.width > maxSide || size.height > maxSide
          ? size.width >= size.height
            ? img.resize({ width: maxSide, quality: 'good' })
            : img.resize({ height: maxSide, quality: 'good' })
          : img;
      const jpg = resized.toJPEG(82);
      if (jpg.byteLength > 0) {
        return `data:image/jpeg;base64,${jpg.toString('base64')}`;
      }
    }
  } catch {
    // Fallback below if codec unsupported by nativeImage
  }
  if (raw.byteLength <= 150_000) {
    return `data:image/jpeg;base64,${raw.toString('base64')}`;
  }
  return undefined;
}

function shrinkCoverDataUrlIfNeeded(dataUrl?: string): { url?: string; changed: boolean } {
  if (!dataUrl || dataUrl.length <= 160_000) {
    return { url: dataUrl, changed: false };
  }
  try {
    const img = nativeImage.createFromDataURL(dataUrl);
    if (!img.isEmpty()) {
      const size = img.getSize();
      const maxSide = 320;
      const resized =
        size.width > maxSide || size.height > maxSide
          ? size.width >= size.height
            ? img.resize({ width: maxSide, quality: 'good' })
            : img.resize({ height: maxSide, quality: 'good' })
          : img;
      const jpg = resized.toJPEG(82);
      if (jpg.byteLength > 0) {
        return { url: `data:image/jpeg;base64,${jpg.toString('base64')}`, changed: true };
      }
    }
  } catch {
    // Ignore
  }
  return { url: dataUrl, changed: false };
}

function loadPersistedData(): PersistedData {
  const dbPath = getDbPath();
  const legacyPath = getLegacyDbPath();
  const sourcePath = fs.existsSync(dbPath) ? dbPath : fs.existsSync(legacyPath) ? legacyPath : null;

  try {
    if (!sourcePath) return defaultPersistedData();
    const raw = fs.readFileSync(sourcePath, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<PersistedData>;
    const defaults = defaultPersistedData();
    let migratedCovers = false;
    const rawTracks = Array.isArray(parsed.tracks) ? parsed.tracks : [];
    const tracks = rawTracks.map((t) => {
      const shrunk = shrinkCoverDataUrlIfNeeded(t.coverDataUrl);
      if (shrunk.changed) {
        migratedCovers = true;
        return { ...t, coverDataUrl: shrunk.url };
      }
      return t;
    });
    const merged: PersistedData = {
      ...defaults,
      ...parsed,
      tracks,
      clipsExportDir: parsed.clipsExportDir || defaults.clipsExportDir,
      theme: parsed.theme || 'dark',
      recentTrackIds: Array.isArray(parsed.recentTrackIds) ? parsed.recentTrackIds : [],
      totalListenSeconds: typeof parsed.totalListenSeconds === 'number' ? parsed.totalListenSeconds : 0,
      userName: parsed.userName || defaults.userName,
      downloadHistory: Array.isArray(parsed.downloadHistory) ? parsed.downloadHistory : [],
    };
    // Seamlessly persist migrated DB or shrunk covers
    if (sourcePath === legacyPath || migratedCovers) {
      savePersistedDataSync(merged);
    }
    return merged;
  } catch {
    return defaultPersistedData();
  }
}

function savePersistedDataSync(data: PersistedData): boolean {
  try {
    const dbPath = getDbPath();
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    const tmpPath = `${dbPath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(data), 'utf-8');
    fs.renameSync(tmpPath, dbPath);
    return true;
  } catch {
    return false;
  }
}

function savePersistedDataAsync(data: PersistedData): Promise<boolean> {
  pendingDbSave = data;
  dbWriteQueue = dbWriteQueue.then(async () => {
    const snapshot = pendingDbSave;
    pendingDbSave = null;
    if (!snapshot) return true;
    try {
      const dbPath = getDbPath();
      await fs.promises.mkdir(path.dirname(dbPath), { recursive: true });
      const tmpPath = `${dbPath}.tmp`;
      await fs.promises.writeFile(tmpPath, JSON.stringify(snapshot), 'utf-8');
      await fs.promises.rename(tmpPath, dbPath);
      return true;
    } catch {
      return false;
    }
  });
  return dbWriteQueue;
}

function probeMediaWithFfmpeg(filePath: string): Promise<{
  duration: number;
  hasVideo: boolean;
  videoCodec: string;
}> {
  return new Promise((resolve) => {
    try {
      const proc = spawn(getFfmpegPath(), ['-i', filePath], { windowsHide: true });
      let stderr = '';
      proc.stderr.on('data', (chunk: Buffer) => {
        stderr += chunk.toString('utf-8');
      });
      proc.on('close', () => {
        const match = stderr.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
        const duration = match
          ? Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3])
          : 0;
        const vidMatch = stderr.match(/Stream\s+#\d+:\d+(?:\[[^\]]*\])?(?:\([^)]*\))?:\s*Video:\s*([a-zA-Z0-9_]+)/i);
        const videoCodec = vidMatch ? vidMatch[1].toLowerCase() : '';
        // Ignore attached image album covers marked as mjpeg/png/webp
        const isCoverArtStream =
          vidMatch != null &&
          /^(mjpeg|png|webp|bmp|gif)$/i.test(videoCodec) &&
          /attached pic/i.test(stderr);
        resolve({
          duration,
          hasVideo: Boolean(vidMatch && !isCoverArtStream),
          videoCodec,
        });
      });
      proc.on('error', () => resolve({ duration: 0, hasVideo: false, videoCodec: '' }));
    } catch {
      resolve({ duration: 0, hasVideo: false, videoCodec: '' });
    }
  });
}

function extractVideoThumbnail(filePath: string, durationSec: number): Promise<string | undefined> {
  return new Promise((resolve) => {
    try {
      const seekSec =
        durationSec > 4 ? Math.min(8, Math.max(1.2, durationSec * 0.12)) : Math.max(0, durationSec * 0.25);
      const proc = spawn(
        getFfmpegPath(),
        [
          '-v',
          'error',
          '-ss',
          seekSec.toFixed(2),
          '-i',
          filePath,
          '-frames:v',
          '1',
          '-vf',
          'scale=360:-2',
          '-f',
          'image2',
          '-vcodec',
          'mjpeg',
          'pipe:1',
        ],
        { windowsHide: true }
      );
      const chunks: Buffer[] = [];
      let total = 0;
      proc.stdout.on('data', (c: Buffer) => {
        if (total < 1_000_000) {
          chunks.push(c);
          total += c.byteLength;
        }
      });
      proc.on('close', (code) => {
        if (code === 0 && chunks.length > 0) {
          resolve(compressCoverBuffer(Buffer.concat(chunks)));
        } else {
          resolve(undefined);
        }
      });
      proc.on('error', () => resolve(undefined));
    } catch {
      resolve(undefined);
    }
  });
}

async function parseAudioTrack(filePath: string, extra?: Partial<Track>): Promise<Track | null> {
  try {
    if (!fs.existsSync(filePath)) return null;
    const stat = fs.statSync(filePath);
    if (!stat.isFile()) return null;

    const ext = path.extname(filePath).toLowerCase();
    if (!ALL_MEDIA_EXTENSIONS.has(ext)) return null;

    const baseName = path.basename(filePath, ext);
    let title = baseName;
    let artist = 'Artiste inconnu';
    let album = 'Bibliothèque locale';
    let duration = 0;
    let bitrate: number | undefined;
    let sampleRate: number | undefined;
    let coverDataUrl: string | undefined;
    let isVideo = VIDEO_TRANSCODE_EXTENSIONS.has(ext) || ext === '.mov' || ext === '.m4v';
    let needsTranscode = AUDIO_TRANSCODE_EXTENSIONS.has(ext) || VIDEO_TRANSCODE_EXTENSIONS.has(ext);

    try {
      const mm = (await import('music-metadata')) as typeof import('music-metadata') & {
        parseFile: (
          p: string,
          opts?: { duration?: boolean }
        ) => Promise<import('music-metadata').IAudioMetadata>;
      };
      const meta = await mm.parseFile(filePath, { duration: true });
      if (meta.common.title) title = meta.common.title;
      if (meta.common.artist) artist = meta.common.artist;
      if (meta.common.album) album = meta.common.album;
      if (meta.format.duration && Number.isFinite(meta.format.duration)) {
        duration = meta.format.duration;
      }
      if (meta.format.bitrate) bitrate = Math.round(meta.format.bitrate / 1000);
      if (meta.format.sampleRate) sampleRate = meta.format.sampleRate;
      if (meta.format.codec && /alac/i.test(meta.format.codec)) {
        needsTranscode = true;
      }
      if (Array.isArray(meta.format.trackInfo) && meta.format.trackInfo.some((ti) => ti.type === 2)) {
        isVideo = true;
      }

      const pic = meta.common.picture?.[0];
      if (pic && pic.data && pic.data.byteLength <= 5_000_000) {
        coverDataUrl = compressCoverBuffer(Buffer.from(pic.data));
      }
    } catch {
      // Fallback to ffmpeg duration probe
    }

    if (!duration || duration <= 0 || isVideo || ext === '.mp4' || ext === '.webm') {
      const probed = await probeMediaWithFfmpeg(filePath);
      if (!duration || duration <= 0) {
        duration = probed.duration;
      }
      if (probed.hasVideo) {
        isVideo = true;
        if (probed.videoCodec && !/^(h264|vp8|vp9|av1)$/i.test(probed.videoCodec)) {
          needsTranscode = true;
        }
      }
    }

    if (isVideo && !coverDataUrl) {
      coverDataUrl = await extractVideoThumbnail(filePath, duration);
    }

    const id = crypto.createHash('sha1').update(filePath.toLowerCase()).digest('hex').slice(0, 16);

    return {
      id,
      filePath,
      title,
      artist,
      album,
      duration,
      format: ext.replace('.', '').toUpperCase(),
      bitrate,
      sampleRate,
      fileSize: stat.size,
      coverDataUrl,
      addedAt: Date.now(),
      isFavorite: false,
      isVideo,
      needsTranscode,
      playCount: 0,
      ...extra,
    };
  } catch {
    return null;
  }
}

function parseLrcText(raw: string): LyricsLine[] {
  const lines: LyricsLine[] = [];
  const tagRegex = /\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]/g;

  for (const row of raw.split(/\r?\n/)) {
    const matches = Array.from(row.matchAll(tagRegex));
    const text = row.replace(tagRegex, '').trim();
    if (matches.length > 0) {
      for (const m of matches) {
        const mins = Number(m[1]);
        const secs = Number(m[2]);
        const fracRaw = m[3] || '0';
        const frac = fracRaw.length === 3 ? Number(fracRaw) / 1000 : Number(fracRaw) / 100;
        const time = Number((mins * 60 + secs + frac).toFixed(3));
        if (text) {
          lines.push({ time, text });
        }
      }
    }
  }
  return lines.sort((a, b) => (a.time ?? 0) - (b.time ?? 0));
}

async function getTrackLyrics(filePath: string): Promise<LyricsData> {
  try {
    if (!fs.existsSync(filePath)) return { synced: false, source: 'none', lines: [] };
    const ext = path.extname(filePath);
    const dir = path.dirname(filePath);
    const base = path.basename(filePath, ext);

    // 1. Check sidecar .lrc synced lyrics file next to track
    const lrcPath = path.join(dir, `${base}.lrc`);
    if (fs.existsSync(lrcPath)) {
      const raw = fs.readFileSync(lrcPath, 'utf-8');
      const parsed = parseLrcText(raw);
      if (parsed.length > 0) {
        return { synced: true, source: 'lrc', lines: parsed };
      }
    }

    // 2. Check embedded lyrics inside audio metadata tags (ID3 USLT/SYLT, Vorbis, MP4)
    try {
      const mm = (await import('music-metadata')) as typeof import('music-metadata') & {
        parseFile: (
          p: string,
          opts?: { duration?: boolean }
        ) => Promise<import('music-metadata').IAudioMetadata>;
      };
      const meta = await mm.parseFile(filePath, { duration: false });
      const embedded = meta.common.lyrics;
      if (Array.isArray(embedded) && embedded.length > 0) {
        const first: unknown = embedded[0];
        if (typeof first === 'string') {
          const synced = parseLrcText(first);
          if (synced.length > 0) return { synced: true, source: 'embedded', lines: synced };
          const plain = first
            .split(/\r?\n/)
            .map((t: string) => t.trim())
            .filter(Boolean)
            .map((text: string) => ({ text }));
          if (plain.length > 0) return { synced: false, source: 'embedded', lines: plain };
        } else if (first && typeof first === 'object') {
          const obj = first as {
            text?: string;
            syncText?: { timestamp: number; text: string }[];
          };
          if (obj.syncText && obj.syncText.length > 0) {
            const lines = obj.syncText
              .filter((s) => s.text?.trim())
              .map((s) => ({ time: s.timestamp / 1000, text: s.text.trim() }));
            if (lines.length > 0) return { synced: true, source: 'embedded', lines };
          } else if (obj.text) {
            const synced = parseLrcText(obj.text);
            if (synced.length > 0) return { synced: true, source: 'embedded', lines: synced };
            const plain = obj.text
              .split(/\r?\n/)
              .map((t: string) => t.trim())
              .filter(Boolean)
              .map((text: string) => ({ text }));
            if (plain.length > 0) return { synced: false, source: 'embedded', lines: plain };
          }
        }
      }
    } catch {
      // Ignore metadata lyrics read errors
    }

    // 3. Check sidecar plain .txt lyrics file
    const txtPath = path.join(dir, `${base}.txt`);
    if (fs.existsSync(txtPath)) {
      const raw = fs.readFileSync(txtPath, 'utf-8');
      const synced = parseLrcText(raw);
      if (synced.length > 0) return { synced: true, source: 'lrc', lines: synced };
      const plain = raw
        .split(/\r?\n/)
        .map((t) => t.trim())
        .filter(Boolean)
        .map((text) => ({ text }));
      if (plain.length > 0) return { synced: false, source: 'txt', lines: plain };
    }
  } catch {
    // Ignore
  }
  return { synced: false, source: 'none', lines: [] };
}

function collectAudioFilesRecursive(targetPath: string, acc: string[] = []): string[] {
  try {
    const stat = fs.statSync(targetPath);
    if (stat.isFile()) {
      const ext = path.extname(targetPath).toLowerCase();
      if (ALL_MEDIA_EXTENSIONS.has(ext)) acc.push(targetPath);
      return acc;
    }
    if (stat.isDirectory()) {
      const entries = fs.readdirSync(targetPath, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.name.startsWith('.')) continue;
        collectAudioFilesRecursive(path.join(targetPath, entry.name), acc);
      }
    }
  } catch {
    // Ignore unreadable dirs
  }
  return acc;
}

async function importPathsList(inputPaths: string[]): Promise<Track[]> {
  const allFiles: string[] = [];
  for (const p of inputPaths) {
    collectAudioFilesRecursive(p, allFiles);
  }
  const uniqueFiles = Array.from(new Set(allFiles));
  const tracks: Track[] = [];
  for (const fp of uniqueFiles) {
    const track = await parseAudioTrack(fp);
    if (track) tracks.push(track);
  }
  return tracks;
}

function transcodeToCacheMp4(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    try {
      const stat = fs.statSync(filePath);
      const hash = crypto
        .createHash('sha1')
        .update(`${filePath}:${stat.mtimeMs}:${stat.size}:mp4`)
        .digest('hex')
        .slice(0, 18);
      const outPath = path.join(getTranscodeCacheDir(), `${hash}.mp4`);
      if (fs.existsSync(outPath) && fs.statSync(outPath).size > 4000) {
        resolve(outPath);
        return;
      }

      const runArgs = (args: string[]) =>
        new Promise<{ code: number; stderr: string }>((res) => {
          const p = spawn(getFfmpegPath(), args, { windowsHide: true });
          let stderr = '';
          p.stderr.on('data', (c: Buffer) => {
            stderr += c.toString('utf-8');
          });
          p.on('close', (code) => res({ code: code ?? -1, stderr }));
          p.on('error', (err) => res({ code: -1, stderr: err.message }));
        });

      void (async () => {
        // Fast stream copy first when video codec is already H.264
        const probe = await probeMediaWithFfmpeg(filePath);
        if (probe.videoCodec === 'h264') {
          const remux = await runArgs([
            '-y',
            '-i',
            filePath,
            '-c:v',
            'copy',
            '-c:a',
            'aac',
            '-b:a',
            '192k',
            '-movflags',
            '+faststart',
            outPath,
          ]);
          if (remux.code === 0 && fs.existsSync(outPath)) {
            resolve(outPath);
            return;
          }
        }
        const trans = await runArgs([
          '-y',
          '-i',
          filePath,
          '-c:v',
          'libx264',
          '-preset',
          'veryfast',
          '-crf',
          '22',
          '-pix_fmt',
          'yuv420p',
          '-c:a',
          'aac',
          '-b:a',
          '192k',
          '-movflags',
          '+faststart',
          outPath,
        ]);
        if (trans.code === 0 && fs.existsSync(outPath)) {
          resolve(outPath);
        } else {
          reject(new Error(`Conversion vidéo échouée: ${trans.stderr.slice(-240)}`));
        }
      })();
    } catch (err) {
      reject(err);
    }
  });
}

function transcodeToCacheWav(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    try {
      const stat = fs.statSync(filePath);
      const hash = crypto
        .createHash('sha1')
        .update(`${filePath}:${stat.mtimeMs}:${stat.size}`)
        .digest('hex')
        .slice(0, 18);
      const outPath = path.join(getTranscodeCacheDir(), `${hash}.wav`);
      if (fs.existsSync(outPath) && fs.statSync(outPath).size > 1000) {
        resolve(outPath);
        return;
      }

      const proc = spawn(
        getFfmpegPath(),
        ['-y', '-i', filePath, '-vn', '-acodec', 'pcm_s16le', '-ar', '44100', '-ac', '2', outPath],
        { windowsHide: true }
      );
      let stderr = '';
      proc.stderr.on('data', (c: Buffer) => {
        stderr += c.toString('utf-8');
      });
      proc.on('close', (code) => {
        if (code === 0 && fs.existsSync(outPath)) {
          resolve(outPath);
        } else {
          reject(new Error(`Transcodage échoué: ${stderr.slice(-240)}`));
        }
      });
      proc.on('error', (err) => reject(err));
    } catch (err) {
      reject(err);
    }
  });
}

function extractWaveformPeaksWithFfmpeg(filePath: string, buckets = 900): Promise<WaveformData | null> {
  return new Promise((resolve) => {
    try {
      const sampleRate = 4000;
      const maxPcmBytes = 64 * 1024 * 1024;
      const proc = spawn(
        getFfmpegPath(),
        [
          '-v',
          'error',
          '-i',
          filePath,
          '-vn',
          '-ac',
          '1',
          '-ar',
          String(sampleRate),
          '-f',
          's16le',
          'pipe:1',
        ],
        { windowsHide: true }
      );

      const chunks: Buffer[] = [];
      let totalBytes = 0;
      proc.stdout.on('data', (chunk: Buffer) => {
        if (totalBytes < maxPcmBytes) {
          const take = Math.min(chunk.byteLength, maxPcmBytes - totalBytes);
          chunks.push(take === chunk.byteLength ? chunk : chunk.subarray(0, take));
          totalBytes += take;
          if (totalBytes >= maxPcmBytes) {
            proc.kill();
          }
        }
      });
      proc.on('error', () => resolve(null));
      proc.on('close', (code) => {
        if ((code !== 0 && totalBytes === 0) || chunks.length === 0) {
          resolve(null);
          return;
        }
        const pcm = Buffer.concat(chunks);
        const totalSamples = Math.floor(pcm.byteLength / 2);
        if (totalSamples < 16) {
          resolve(null);
          return;
        }

        const duration = totalSamples / sampleRate;
        const clampedBuckets = Math.max(120, Math.min(buckets, totalSamples));
        const samplesPerBucket = totalSamples / clampedBuckets;
        const peaks: number[] = new Array(clampedBuckets).fill(0);
        let maxPeak = 0.001;

        for (let b = 0; b < clampedBuckets; b++) {
          const startIdx = Math.floor(b * samplesPerBucket);
          const endIdx = Math.min(totalSamples, Math.floor((b + 1) * samplesPerBucket));
          let localMax = 0;
          const stride = Math.max(1, Math.floor((endIdx - startIdx) / 64));
          for (let i = startIdx; i < endIdx; i += stride) {
            const sample = Math.abs(pcm.readInt16LE(i * 2)) / 32768;
            if (sample > localMax) localMax = sample;
          }
          peaks[b] = localMax;
          if (localMax > maxPeak) maxPeak = localMax;
        }

        for (let b = 0; b < clampedBuckets; b++) {
          peaks[b] = Number((peaks[b] / maxPeak).toFixed(4));
        }

        // Yield once before computing onset flux so main process stays responsive
        setImmediate(() => {
          const winSize = Math.floor(sampleRate * 0.025);
          const winCount = Math.floor(totalSamples / winSize);
          const energies = new Float32Array(winCount);
          for (let w = 0; w < winCount; w++) {
            let sumSq = 0;
            const base = w * winSize;
            for (let i = 0; i < winSize; i += 2) {
              const s = pcm.readInt16LE((base + i) * 2) / 32768;
              sumSq += s * s;
            }
            energies[w] = Math.sqrt(sumSq / Math.max(1, winSize / 2));
          }

          const flux = new Float32Array(winCount);
          for (let w = 1; w < winCount; w++) {
            const diff = energies[w] - energies[w - 1];
            flux[w] = diff > 0 ? diff : 0;
          }

          const transients: number[] = [];
          const localRadius = 12;
          const minSpacingSec = 0.22;
          let lastTransient = -1;

          for (let w = 2; w < winCount - 2; w++) {
            let avg = 0;
            let count = 0;
            const lo = Math.max(0, w - localRadius);
            const hi = Math.min(winCount - 1, w + localRadius);
            for (let k = lo; k <= hi; k++) {
              avg += flux[k];
              count++;
            }
            avg /= Math.max(1, count);
            const cur = flux[w];
            const isLocalMax = cur >= flux[w - 1] && cur >= flux[w + 1];
            const t = (w * winSize) / sampleRate;

            if (isLocalMax && cur > avg * 2.05 && cur > 0.035 && t - lastTransient >= minSpacingSec) {
              transients.push(Number(t.toFixed(3)));
              lastTransient = t;
            }
          }

          resolve({ peaks, transients, duration });
        });
      });
    } catch {
      resolve(null);
    }
  });
}

function buildAtempoChain(speed: number): string[] {
  const filters: string[] = [];
  let remaining = Math.max(0.25, Math.min(3.0, speed));
  while (remaining > 2.0) {
    filters.push('atempo=2.0');
    remaining /= 2.0;
  }
  while (remaining < 0.5) {
    filters.push('atempo=0.5');
    remaining /= 0.5;
  }
  filters.push(`atempo=${remaining.toFixed(4)}`);
  return filters;
}

function sanitizeFileName(name: string): string {
  return name.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim() || 'clip-audio';
}

async function exportAudioClip(options: ExportAudioOptions): Promise<ExportAudioResult> {
  try {
    const start = Math.max(0, options.start);
    const rawDuration = Math.max(0.1, options.end - start);
    const outDir = options.outputDir || getDefaultExportDir();
    fs.mkdirSync(outDir, { recursive: true });

    const safeName = sanitizeFileName(options.fileName);
    let outputPath = path.join(outDir, `${safeName}.${options.format}`);
    let suffix = 1;
    while (fs.existsSync(outputPath)) {
      outputPath = path.join(outDir, `${safeName}-${suffix}.${options.format}`);
      suffix++;
    }

    const filters: string[] = [];
    let effectiveDuration = rawDuration;

    if (options.bakeSpeed && Math.abs(options.speed - 1.0) > 0.005) {
      const spd = Math.max(0.25, Math.min(3.0, options.speed));
      if (options.preservesPitch) {
        filters.push(...buildAtempoChain(spd));
      } else {
        filters.push('aresample=44100', `asetrate=44100*${spd.toFixed(4)}`, 'aresample=44100');
      }
      effectiveDuration = rawDuration / spd;
    }

    if (options.fadeInSec > 0.01) {
      const fi = Math.min(options.fadeInSec, effectiveDuration * 0.45);
      filters.push(`afade=t=in:st=0:d=${fi.toFixed(3)}`);
    }
    if (options.fadeOutSec > 0.01) {
      const fo = Math.min(options.fadeOutSec, effectiveDuration * 0.45);
      const fadeOutStart = Math.max(0, effectiveDuration - fo);
      filters.push(`afade=t=out:st=${fadeOutStart.toFixed(3)}:d=${fo.toFixed(3)}`);
    }

    const args: string[] = [
      '-y',
      '-ss',
      start.toFixed(3),
      '-t',
      rawDuration.toFixed(3),
      '-i',
      options.sourcePath,
    ];

    if (options.format === 'mp4') {
      if (Math.abs(options.speed - 1.0) > 0.005 && options.bakeSpeed) {
        const spd = Math.max(0.25, Math.min(3.0, options.speed));
        args.push('-vf', `setpts=PTS/${spd.toFixed(4)}`);
      }
      if (filters.length > 0) {
        args.push('-af', filters.join(','));
      }
      args.push(
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '21',
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-b:a',
        '192k',
        '-movflags',
        '+faststart'
      );
    } else {
      args.push('-vn');
      if (filters.length > 0) {
        args.push('-af', filters.join(','));
      }

      switch (options.format) {
        case 'mp3':
          args.push('-c:a', 'libmp3lame', '-b:a', '320k');
          break;
        case 'wav':
          args.push('-c:a', 'pcm_s16le');
          break;
        case 'flac':
          args.push('-c:a', 'flac', '-compression_level', '5');
          break;
        case 'ogg':
          args.push('-c:a', 'libvorbis', '-q:a', '7');
          break;
        case 'm4a':
          args.push('-c:a', 'aac', '-b:a', '256k');
          break;
      }
    }

    args.push('-metadata', `title=${safeName}`);
    const cleanArtist = options.artist?.trim();
    if (cleanArtist) {
      args.push('-metadata', `artist=${cleanArtist}`);
    }
    args.push(outputPath);

    await new Promise<void>((resolve, reject) => {
      const proc = spawn(getFfmpegPath(), args, { windowsHide: true });
      let stderr = '';
      proc.stderr.on('data', (chunk: Buffer) => {
        const text = chunk.toString('utf-8');
        stderr += text;
        const m = text.match(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/);
        if (m && mainWindow && !mainWindow.isDestroyed()) {
          const cur = Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
          const pct = Math.min(99, Math.max(1, Math.round((cur / Math.max(0.1, effectiveDuration)) * 100)));
          mainWindow.webContents.send('export-progress', pct);
        }
      });
      proc.on('close', (code) => {
        if (code === 0 && fs.existsSync(outputPath)) {
          mainWindow?.webContents.send('export-progress', 100);
          resolve();
        } else {
          reject(new Error(stderr.slice(-300) || `Code FFmpeg ${code}`));
        }
      });
      proc.on('error', (err) => reject(err));
    });

    const newTrack = await parseAudioTrack(outputPath, {
      title: safeName,
      ...(cleanArtist ? { artist: cleanArtist } : {}),
      album: 'Clips Exportés — GOATEX MUSIC',
      isExportedClip: true,
    });

    return {
      success: true,
      outputPath,
      track: newTrack ?? undefined,
    };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

function streamToResponse(
  filePath: string,
  status: number,
  headers: Record<string, string>,
  signal: AbortSignal,
  opts?: { start?: number; end?: number }
): Response {
  const nodeStream = fs.createReadStream(filePath, opts);
  const cleanup = () => {
    if (!nodeStream.destroyed) nodeStream.destroy();
  };
  if (signal.aborted) {
    cleanup();
  } else {
    signal.addEventListener('abort', cleanup, { once: true });
  }
  nodeStream.on('error', cleanup);
  nodeStream.on('close', () => signal.removeEventListener('abort', cleanup));

  const webStream = Readable.toWeb(nodeStream) as ReadableStream;
  return new Response(webStream, { status, headers });
}

function registerMediaProtocol(): void {
  protocol.handle('sonicmedia', async (request) => {
    try {
      const url = new URL(request.url);
      // URLSearchParams.get() already percent-decodes once; do not double-decode paths containing '%'
      const filePath = url.searchParams.get('path');
      if (!filePath) return new Response('Missing path', { status: 400 });
      if (!fs.existsSync(filePath)) return new Response('File not found', { status: 404 });

      const stat = fs.statSync(filePath);
      const fileSize = stat.size;
      const ext = path.extname(filePath).toLowerCase();
      const contentType = MIME_BY_EXT[ext] || 'application/octet-stream';
      const rangeHeader = request.headers.get('range');

      const baseHeaders: Record<string, string> = {
        'Content-Type': contentType,
        'Accept-Ranges': 'bytes',
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'private, max-age=30',
      };

      if (fileSize === 0) {
        return new Response(new Uint8Array(0), {
          status: 200,
          headers: { ...baseHeaders, 'Content-Length': '0' },
        });
      }

      if (rangeHeader) {
        const match = rangeHeader.match(/bytes=(\d*)-(\d*)/);
        if (match && (match[1] || match[2])) {
          let start = 0;
          let end = fileSize - 1;
          if (!match[1] && match[2]) {
            const suffix = parseInt(match[2], 10);
            start = Math.max(0, fileSize - suffix);
          } else {
            start = parseInt(match[1], 10);
            end = match[2] ? Math.min(parseInt(match[2], 10), fileSize - 1) : fileSize - 1;
          }
          if (!Number.isFinite(start) || !Number.isFinite(end) || start >= fileSize || start > end) {
            return new Response(null, {
              status: 416,
              headers: { 'Content-Range': `bytes */${fileSize}` },
            });
          }
          const chunkSize = end - start + 1;
          return streamToResponse(
            filePath,
            206,
            {
              ...baseHeaders,
              'Content-Range': `bytes ${start}-${end}/${fileSize}`,
              'Content-Length': String(chunkSize),
            },
            request.signal,
            { start, end }
          );
        }
      }

      return streamToResponse(
        filePath,
        200,
        {
          ...baseHeaders,
          'Content-Length': String(fileSize),
        },
        request.signal
      );
    } catch {
      return new Response('Stream error', { status: 500 });
    }
  });
}

function resolveWindowIcon(): Electron.NativeImage | string | undefined {
  const activeHtml = getActiveIndexHtmlPath();
  const candidates = [
    path.join(path.dirname(activeHtml), 'icon.png'),
    path.join(__dirname, '..', 'dist', 'icon.png'),
    path.join(__dirname, '..', 'build', 'icon.png'),
    path.join(__dirname, '..', 'build', 'icon.ico'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      const img = nativeImage.createFromPath(candidate);
      if (!img.isEmpty()) return img;
      return candidate;
    }
  }
  return undefined;
}

function createMainWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 880,
    minWidth: 760,
    minHeight: 580,
    frame: false,
    backgroundColor: '#07090D',
    title: 'GOATEX MUSIC',
    icon: resolveWindowIcon(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      backgroundThrottling: false,
    },
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    mainWindow.loadURL(devUrl);
  } else {
    mainWindow.loadFile(getActiveIndexHtmlPath());
  }

  // Background silent update check (never blocks offline startup)
  if (!devUrl) {
    setTimeout(() => {
      void checkForUpdates(true);
    }, 3500);
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function applyWindowMode(mode: InterfaceMode): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mode === currentMode) return;

  if (mode === 'capsule') {
    savedWasMaximized = mainWindow.isMaximized();
    if (savedWasMaximized) mainWindow.unmaximize();
    savedNormalBounds = mainWindow.getBounds();

    const display = screen.getPrimaryDisplay().workArea;
    const width = 480;
    const height = 142;
    mainWindow.setResizable(true);
    mainWindow.setMinimumSize(420, 128);
    mainWindow.setBounds({
      x: Math.round(display.x + display.width - width - 24),
      y: Math.round(display.y + display.height - height - 24),
      width,
      height,
    });
    mainWindow.setResizable(false);
    mainWindow.setAlwaysOnTop(true, 'floating');
  } else {
    mainWindow.setAlwaysOnTop(false);
    mainWindow.setResizable(true);
    mainWindow.setMinimumSize(760, 580);
    if (savedNormalBounds) {
      mainWindow.setBounds(savedNormalBounds);
    } else {
      mainWindow.setSize(1400, 880);
      mainWindow.center();
    }
    if (savedWasMaximized) {
      mainWindow.maximize();
    }
  }
  currentMode = mode;
}

function registerIpcHandlers(): void {
  ipcMain.handle('load-data', () => loadPersistedData());
  ipcMain.handle('save-data', (_ev, data: PersistedData) => savePersistedDataAsync(data));
  ipcMain.handle('get-default-export-dir', () => getDefaultExportDir());

  ipcMain.handle('import-files', async () => {
    if (!mainWindow) return [];
    const res = await dialog.showOpenDialog(mainWindow, {
      title: 'Importer des fichiers audio & vidéo — GOATEX MUSIC',
      properties: ['openFile', 'multiSelections'],
      filters: [
        {
          name: 'Tous les médias (Audio & Vidéo)',
          extensions: Array.from(ALL_MEDIA_EXTENSIONS).map((e) => e.slice(1)),
        },
        {
          name: 'Audio uniquement',
          extensions: Array.from(ALL_AUDIO_EXTENSIONS).map((e) => e.slice(1)),
        },
        {
          name: 'Vidéo uniquement',
          extensions: Array.from(ALL_VIDEO_EXTENSIONS).map((e) => e.slice(1)),
        },
        { name: 'Tous les fichiers', extensions: ['*'] },
      ],
    });
    if (res.canceled || res.filePaths.length === 0) return [];
    return importPathsList(res.filePaths);
  });

  ipcMain.handle('import-folder', async () => {
    if (!mainWindow) return [];
    const res = await dialog.showOpenDialog(mainWindow, {
      title: 'Importer un dossier audio — GOATEX MUSIC',
      properties: ['openDirectory'],
    });
    if (res.canceled || res.filePaths.length === 0) return [];
    return importPathsList(res.filePaths);
  });

  ipcMain.handle('import-paths', async (_ev, paths: string[]) => {
    if (!Array.isArray(paths) || paths.length === 0) return [];
    return importPathsList(paths);
  });

  ipcMain.handle('choose-export-dir', async () => {
    if (!mainWindow) return null;
    const res = await dialog.showOpenDialog(mainWindow, {
      title: 'Choisir le dossier de sauvegarde des clips — GOATEX MUSIC',
      properties: ['openDirectory', 'createDirectory'],
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    return res.filePaths[0];
  });

  ipcMain.handle('get-playable-url', async (_ev, filePath: string, needsTranscode?: boolean) => {
    let targetPath = filePath;
    if (needsTranscode) {
      const ext = path.extname(filePath).toLowerCase();
      if (ALL_VIDEO_EXTENSIONS.has(ext)) {
        targetPath = await transcodeToCacheMp4(filePath);
      } else {
        targetPath = await transcodeToCacheWav(filePath);
      }
    }
    return `sonicmedia://file?path=${encodeURIComponent(targetPath)}`;
  });

  ipcMain.handle('extract-waveform', async (_ev, filePath: string, buckets?: number) => {
    return extractWaveformPeaksWithFfmpeg(filePath, buckets ?? 900);
  });

  ipcMain.handle('get-track-lyrics', async (_ev, filePath: string) => {
    return getTrackLyrics(filePath);
  });

  ipcMain.handle('export-audio-clip', async (_ev, options: ExportAudioOptions) => {
    return exportAudioClip(options);
  });

  ipcMain.handle('reveal-in-folder', (_ev, filePath: string) => {
    if (fs.existsSync(filePath)) {
      shell.showItemInFolder(filePath);
    }
  });

  ipcMain.handle('set-window-mode', (_ev, mode: InterfaceMode) => {
    applyWindowMode(mode);
  });

  ipcMain.handle('get-update-status', () => getUpdateStatus());
  ipcMain.handle('check-for-updates', (_ev, silent?: boolean) => checkForUpdates(Boolean(silent)));
  ipcMain.handle('apply-update', () => applyUpdate(mainWindow));
  ipcMain.handle('rollback-ota', () => rollbackOta(mainWindow));

  onUpdaterStatus((status) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('update-status', status);
    }
  });

  ipcMain.on('window-minimize', () => mainWindow?.minimize());
  ipcMain.on('window-toggle-maximize', () => {
    if (!mainWindow) return;
    if (currentMode === 'capsule') {
      applyWindowMode('studio');
      return;
    }
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    else mainWindow.maximize();
  });
  ipcMain.on('window-close', () => mainWindow?.close());
}

if (process.platform === 'win32') {
  app.setAppUserModelId('com.goatex.music');
}

app.whenReady().then(() => {
  registerMediaProtocol();
  registerIpcHandlers();
  registerDownloaderIpc({
    getMainWindow: () => mainWindow,
    getFfmpegPath,
    parseMediaTrack: parseAudioTrack,
    compressCoverBuffer,
    getAppIcon: resolveWindowIcon,
  });
  createMainWindow();

  try {
    globalShortcut.register('CommandOrControl+Alt+C', () => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('global-capture');
      }
    });
    globalShortcut.register('MediaPlayPause', () => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('global-play-pause');
      }
    });
    globalShortcut.register('MediaNextTrack', () => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('global-next-track');
      }
    });
    globalShortcut.register('MediaPreviousTrack', () => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('global-prev-track');
      }
    });
  } catch {
    // Ignore shortcut contention
  }
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  if (pendingDbSave) {
    savePersistedDataSync(pendingDbSave);
    pendingDbSave = null;
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
