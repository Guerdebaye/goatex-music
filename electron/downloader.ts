import { app, BrowserWindow, dialog, ipcMain, Notification } from 'electron';
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type {
  DownloadAudioFormat,
  DownloadMediaOptions,
  DownloadProgressEvent,
  DownloaderStatus,
  MediaInspectResult,
  Track,
} from '../src/types/audio';

const YTDLP_RELEASE_URL =
  'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe';

const ALLOWED_YTDLP_HOSTS = [
  'https://github.com/yt-dlp/',
  'https://objects.githubusercontent.com/',
  'https://release-assets.githubusercontent.com/',
];

const IOS_INNERTUBE_UA =
  'com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X)';
const DESKTOP_CHROME_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

export interface DownloaderDeps {
  getMainWindow: () => BrowserWindow | null;
  getFfmpegPath: () => string;
  parseMediaTrack: (filePath: string, extra?: Partial<Track>) => Promise<Track | null>;
  compressCoverBuffer: (raw: Buffer) => string | undefined;
  getAppIcon?: () => Electron.NativeImage | string | undefined;
}

interface ActiveJobController {
  cancel: () => void;
}

interface FastMediaStreams {
  expiresAt: number;
  canonicalUrl: string;
  title: string;
  uploader: string;
  extractor: string;
  duration: number;
  thumbnailUrl?: string;
  directVideoByHeight?: Map<number, string>;
  directBestVideoUrl?: string;
  directAudioUrl?: string;
  requestHeaders?: Record<string, string>;
}

const activeJobs = new Map<string, ActiveJobController>();
const inspectCache = new Map<string, { expiresAt: number; result: MediaInspectResult }>();
const fastStreamsCache = new Map<string, FastMediaStreams>();
let engineInstallPromise: Promise<DownloaderStatus> | null = null;
let cachedYtDlpVersion: string | undefined;
let versionFetchInFlight: Promise<string | undefined> | null = null;

export function getDefaultDownloadDir(): string {
  const dir = path.join(app.getPath('downloads'), 'GOATEX Téléchargements');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function getBinDir(): string {
  const dir = path.join(app.getPath('userData'), 'bin');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function getYtDlpPath(): string {
  return path.join(getBinDir(), process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp');
}

function getYtDlpEnv(): NodeJS.ProcessEnv {
  return {
    ...process.env,
    PYTHONUTF8: '1',
    PYTHONIOENCODING: 'utf-8',
  };
}

function ensureNodeJsRuntimeArgs(): string[] {
  if (process.platform !== 'win32') return [];
  try {
    const shimPath = path.join(getBinDir(), 'goatex-node.cmd');
    const desired = `@echo off\r\nset ELECTRON_RUN_AS_NODE=1\r\n"${process.execPath}" %*\r\n`;
    const cur = fs.existsSync(shimPath) ? fs.readFileSync(shimPath, 'utf-8') : '';
    if (cur !== desired) {
      fs.writeFileSync(shimPath, desired, 'utf-8');
    }
    return ['--js-runtimes', `node:${shimPath}`];
  } catch {
    return [];
  }
}

function isYtDlpInstalled(): boolean {
  try {
    const p = getYtDlpPath();
    return fs.existsSync(p) && fs.statSync(p).size > 1_000_000;
  } catch {
    return false;
  }
}

function runProcess(
  exe: string,
  args: string[],
  timeoutMs = 120000,
  env?: NodeJS.ProcessEnv
): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    try {
      const proc = spawn(exe, args, {
        windowsHide: true,
        shell: false,
        env,
      });
      let stdout = '';
      let stderr = '';
      const timer = setTimeout(() => {
        try {
          proc.kill();
        } catch {
          // Ignore
        }
        resolve({ code: -1, stdout, stderr: stderr || 'Temps d’attente dépassé' });
      }, timeoutMs);

      proc.stdout.on('data', (c: Buffer) => {
        stdout += c.toString('utf-8');
      });
      proc.stderr.on('data', (c: Buffer) => {
        stderr += c.toString('utf-8');
      });
      proc.on('close', (code) => {
        clearTimeout(timer);
        resolve({ code: code ?? -1, stdout, stderr });
      });
      proc.on('error', (err) => {
        clearTimeout(timer);
        resolve({ code: -1, stdout, stderr: err.message });
      });
    } catch (err) {
      resolve({ code: -1, stdout: '', stderr: err instanceof Error ? err.message : String(err) });
    }
  });
}

function runYtDlpCommand(args: string[], timeoutMs = 120000) {
  return runProcess(getYtDlpPath(), args, timeoutMs, getYtDlpEnv());
}

function emitStatus(getMainWindow: () => BrowserWindow | null, st: DownloaderStatus): DownloaderStatus {
  const win = getMainWindow();
  if (win && !win.isDestroyed()) {
    win.webContents.send('downloader-status-event', st);
  }
  return st;
}

function emitProgress(getMainWindow: () => BrowserWindow | null, ev: DownloadProgressEvent): DownloadProgressEvent {
  const win = getMainWindow();
  if (win && !win.isDestroyed()) {
    win.webContents.send('download-progress', ev);
  }
  return ev;
}

async function fetchYtDlpVersion(forceRefresh = false): Promise<string | undefined> {
  if (!isYtDlpInstalled()) {
    cachedYtDlpVersion = undefined;
    return undefined;
  }
  if (!forceRefresh && cachedYtDlpVersion) {
    return cachedYtDlpVersion;
  }
  if (versionFetchInFlight) return versionFetchInFlight;

  versionFetchInFlight = runYtDlpCommand(['--version'], 12000)
    .then((res) => {
      if (res.code === 0) {
        const ver = res.stdout.trim().split(/\r?\n/)[0];
        if (ver) cachedYtDlpVersion = ver;
        return ver || cachedYtDlpVersion;
      }
      return cachedYtDlpVersion;
    })
    .finally(() => {
      versionFetchInFlight = null;
    });

  return versionFetchInFlight;
}

export async function getDownloaderStatus(): Promise<DownloaderStatus> {
  const ready = isYtDlpInstalled();
  if (ready && !cachedYtDlpVersion && !versionFetchInFlight) {
    void fetchYtDlpVersion(false);
  }
  return {
    supported: process.platform === 'win32',
    engineReady: ready,
    engineVersion: cachedYtDlpVersion || (ready ? 'Prêt' : undefined),
    defaultDownloadDir: getDefaultDownloadDir(),
  };
}

export async function ensureYtDlpEngine(
  getMainWindow: () => BrowserWindow | null,
  forceDownload = false
): Promise<DownloaderStatus> {
  if (process.platform !== 'win32') {
    return {
      supported: false,
      engineReady: false,
      defaultDownloadDir: getDefaultDownloadDir(),
      error: 'Téléchargement natif disponible sur Windows.',
    };
  }
  if (!forceDownload && isYtDlpInstalled()) {
    return getDownloaderStatus();
  }
  if (engineInstallPromise) return engineInstallPromise;

  engineInstallPromise = (async () => {
    const exePath = getYtDlpPath();
    const tmpPath = `${exePath}.tmp`;
    try {
      emitStatus(getMainWindow, {
        supported: true,
        engineReady: isYtDlpInstalled(),
        updating: true,
        progress: 5,
        defaultDownloadDir: getDefaultDownloadDir(),
        detail: 'Préparation du téléchargement…',
      });

      const res = await fetch(YTDLP_RELEASE_URL, {
        signal: AbortSignal.timeout(90000),
        headers: { 'User-Agent': 'GOATEX-MUSIC-Downloader' },
      });
      if (!res.ok) {
        throw new Error(`Préparation interrompue (${res.status})`);
      }
      if (!ALLOWED_YTDLP_HOSTS.some((prefix) => res.url.startsWith(prefix))) {
        throw new Error('Source non autorisée.');
      }

      const total = Number(res.headers.get('content-length') || 0);
      const reader = res.body?.getReader();
      const chunks: Uint8Array[] = [];
      let received = 0;

      if (reader) {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            chunks.push(value);
            received += value.byteLength;
            if (total > 0) {
              emitStatus(getMainWindow, {
                supported: true,
                engineReady: false,
                updating: true,
                progress: Math.min(95, Math.max(8, Math.round((received / total) * 90))),
                defaultDownloadDir: getDefaultDownloadDir(),
                detail: `Préparation (${(received / (1024 * 1024)).toFixed(1)} Mo)…`,
              });
            }
          }
        }
      }

      const buf = Buffer.concat(chunks);
      if (buf.byteLength < 3_000_000) {
        throw new Error('Téléchargement de l’outil incomplet.');
      }
      fs.writeFileSync(tmpPath, buf);
      fs.renameSync(tmpPath, exePath);

      const ver = await fetchYtDlpVersion(true);
      return emitStatus(getMainWindow, {
        supported: true,
        engineReady: true,
        engineVersion: ver || 'Prêt',
        updating: false,
        progress: 100,
        defaultDownloadDir: getDefaultDownloadDir(),
        detail: 'Prêt à télécharger',
      });
    } catch (err) {
      try {
        if (fs.existsSync(tmpPath)) fs.rmSync(tmpPath, { force: true });
      } catch {
        // Ignore
      }
      const msg = err instanceof Error ? err.message : String(err);
      return emitStatus(getMainWindow, {
        supported: true,
        engineReady: isYtDlpInstalled(),
        updating: false,
        defaultDownloadDir: getDefaultDownloadDir(),
        error: msg,
      });
    } finally {
      engineInstallPromise = null;
    }
  })();

  return engineInstallPromise;
}

function isValidHttpUrl(raw: string): string | null {
  try {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const urlMatch = trimmed.match(/https?:\/\/[^\s"'<>]+/i);
    const candidate = urlMatch
      ? urlMatch[0]
      : /^[\w.-]+\.[a-z]{2,}(?:\/.*)?$/i.test(trimmed)
        ? `https://${trimmed}`
        : trimmed;
    const u = new URL(candidate);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    return u.toString();
  } catch {
    return null;
  }
}

function normalizeHeightBucket(rawH: number): number | null {
  if (!Number.isFinite(rawH) || rawH < 240) return null;
  if (rawH >= 2000) return 2160;
  if (rawH >= 1400) return 1440;
  if (rawH >= 1000) return 1080;
  if (rawH >= 680) return 720;
  if (rawH >= 460) return 480;
  if (rawH >= 320) return 360;
  return null;
}

function extractYouTubeId(urlStr: string): string | null {
  const m = urlStr.match(
    /(?:youtu\.be\/|youtube\.com\/(?:watch\?.*v=|shorts\/|embed\/|live\/)|music\.youtube\.com\/watch\?.*v=)([A-Za-z0-9_-]{11})/i
  );
  return m ? m[1] : null;
}

function sanitizeFileName(name: string): string {
  return name.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/\s+/g, ' ').trim().slice(0, 110) || 'goatex-media';
}

function buildUniqueFilePath(dir: string, baseName: string, ext: string): string {
  const safeBase = sanitizeFileName(baseName);
  let candidate = path.join(dir, `${safeBase}.${ext}`);
  let suffix = 1;
  while (fs.existsSync(candidate)) {
    candidate = path.join(dir, `${safeBase} (${suffix}).${ext}`);
    suffix++;
  }
  return candidate;
}

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ');
}

function unescapeJsonUrl(raw: string): string {
  return raw
    .replace(/\\\//g, '/')
    .replace(/\\u0025/gi, '%')
    .replace(/\\u0026/gi, '&')
    .replace(/\\u003d/gi, '=')
    .replace(/&amp;/g, '&');
}

async function fetchRemoteContentLength(url: string | undefined, ua = DESKTOP_CHROME_UA): Promise<number | undefined> {
  if (!url) return undefined;
  try {
    const res = await fetch(url, {
      method: 'HEAD',
      signal: AbortSignal.timeout(2500),
      headers: { 'User-Agent': ua },
    });
    const len = Number(res.headers.get('content-length') || 0);
    return Number.isFinite(len) && len > 0 ? len : undefined;
  } catch {
    return undefined;
  }
}

async function fetchThumbnailDataUrl(
  thumbUrl: string | undefined,
  compressCoverBuffer: (raw: Buffer) => string | undefined
): Promise<string | undefined> {
  if (!thumbUrl || (!thumbUrl.startsWith('https://') && !thumbUrl.startsWith('http://'))) {
    return undefined;
  }
  try {
    const res = await fetch(thumbUrl, { signal: AbortSignal.timeout(4500) });
    if (!res.ok) return undefined;
    const arr = new Uint8Array(await res.arrayBuffer());
    if (arr.byteLength === 0 || arr.byteLength > 4_000_000) return undefined;
    const buf = Buffer.from(arr);
    const compressed = compressCoverBuffer(buf);
    if (compressed) return compressed;
    const ct = res.headers.get('content-type')?.split(';')[0]?.trim() || '';
    if (ct.startsWith('image/') && buf.byteLength <= 1_500_000) {
      return `data:${ct};base64,${buf.toString('base64')}`;
    }
    return undefined;
  } catch {
    return undefined;
  }
}

async function fastInspectYouTube(url: string): Promise<{ result: MediaInspectResult; streams?: FastMediaStreams } | null> {
  const videoId = extractYouTubeId(url);
  if (!videoId) return null;

  try {
    const res = await fetch('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
      method: 'POST',
      signal: AbortSignal.timeout(9000),
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': IOS_INNERTUBE_UA,
      },
      body: JSON.stringify({
        videoId,
        context: {
          client: {
            clientName: 'IOS',
            clientVersion: '20.10.4',
            deviceModel: 'iPhone16,2',
            hl: 'fr',
            gl: 'FR',
          },
        },
      }),
    });
    if (!res.ok) return null;
    const j = (await res.json()) as {
      playabilityStatus?: { status?: string };
      videoDetails?: {
        title?: string;
        author?: string;
        lengthSeconds?: string;
        thumbnail?: { thumbnails?: { url?: string }[] };
      };
      streamingData?: {
        formats?: { itag?: number; height?: number; mimeType?: string; contentLength?: string; bitrate?: number }[];
        adaptiveFormats?: { itag?: number; height?: number; mimeType?: string; contentLength?: string; bitrate?: number }[];
      };
    };

    if (j.playabilityStatus?.status !== 'OK' || !j.videoDetails) return null;

    const details = j.videoDetails;
    const durSec = Number(details.lengthSeconds || 0);
    const allFmts = [
      ...(j.streamingData?.formats || []),
      ...(j.streamingData?.adaptiveFormats || []),
    ];

    let audioBytes = 0;
    for (const f of j.streamingData?.adaptiveFormats || []) {
      if (f.mimeType?.startsWith('audio/mp4')) {
        const cl = Number(f.contentLength || 0) || (durSec > 0 && f.bitrate ? Math.round((f.bitrate * durSec) / 8) : 0);
        if (f.itag === 140 || cl > audioBytes) {
          audioBytes = cl;
          if (f.itag === 140) break;
        }
      }
    }

    const heightsSet = new Set<number>();
    const formatSizes: Record<string, number> = {};
    for (const f of allFmts) {
      if (f.mimeType?.startsWith('video/') && typeof f.height === 'number') {
        const b = normalizeHeightBucket(f.height);
        if (!b) continue;
        heightsSet.add(b);
        const vBytes = Number(f.contentLength || 0) || (durSec > 0 && f.bitrate ? Math.round((f.bitrate * durSec) / 8) : 0);
        if (vBytes > 0) {
          const totalBytes = vBytes + audioBytes;
          const prev = formatSizes[String(b)] || 0;
          if (!prev || f.mimeType.includes('avc1')) {
            formatSizes[String(b)] = totalBytes;
          }
        }
      }
    }

    const videoHeights = Array.from(heightsSet).sort((a, b) => b - a);
    const thumbs = details.thumbnail?.thumbnails || [];
    const thumbUrl =
      thumbs.length > 0
        ? thumbs[thumbs.length - 1]?.url
        : `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

    const canonicalUrl = `https://www.youtube.com/watch?v=${videoId}`;
    return {
      result: {
        success: true,
        url: canonicalUrl,
        title: details.title || 'Vidéo YouTube',
        uploader: details.author || 'YouTube',
        duration: durSec,
        extractor: 'YouTube',
        videoHeights: videoHeights.length > 0 ? videoHeights : [1080, 720, 480, 360],
        formatSizes: Object.keys(formatSizes).length > 0 ? formatSizes : undefined,
        audioEstimatedBytes: audioBytes > 0 ? audioBytes : undefined,
        thumbnailDataUrl: thumbUrl,
      },
    };
  } catch {
    return null;
  }
}

async function fastInspectTikTok(url: string): Promise<{ result: MediaInspectResult; streams?: FastMediaStreams } | null> {
  if (!/(?:^|\.)(?:tiktok\.com|vt\.tiktok\.com|vm\.tiktok\.com)$/i.test(new URL(url).hostname)) {
    return null;
  }
  try {
    const api = `https://www.tikwm.com/api/?url=${encodeURIComponent(url)}&hd=1`;
    const res = await fetch(api, {
      signal: AbortSignal.timeout(9000),
      headers: { 'User-Agent': DESKTOP_CHROME_UA },
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      code?: number;
      data?: {
        id?: string;
        title?: string;
        duration?: number;
        cover?: string;
        play?: string;
        hdplay?: string;
        hd_size?: number;
        size?: number;
        music?: string;
        author?: { nickname?: string; unique_id?: string };
      };
    };
    const d = json.data;
    if (json.code !== 0 || !d || (!d.play && !d.hdplay)) return null;

    const bestVid = d.hdplay || d.play || '';
    const videoByH = new Map<number, string>();
    if (d.hdplay) videoByH.set(1080, d.hdplay);
    if (d.play) videoByH.set(720, d.play);

    const formatSizes: Record<string, number> = {};
    if (d.hd_size && d.hd_size > 0) formatSizes['1080'] = d.hd_size;
    if (d.size && d.size > 0) formatSizes['720'] = d.size;
    if (!formatSizes['1080'] && d.hdplay) {
      const sz = await fetchRemoteContentLength(d.hdplay);
      if (sz) formatSizes['1080'] = sz;
    }
    const audioSz = d.music ? await fetchRemoteContentLength(d.music) : undefined;

    const canonicalUrl = url;
    const streams: FastMediaStreams = {
      expiresAt: Date.now() + 20 * 60_000,
      canonicalUrl,
      title: d.title || `TikTok_${d.id || Date.now()}`,
      uploader: d.author?.nickname || d.author?.unique_id || 'TikTok',
      extractor: 'TikTok',
      duration: Number(d.duration || 0),
      thumbnailUrl: d.cover,
      directVideoByHeight: videoByH,
      directBestVideoUrl: bestVid,
      directAudioUrl: d.music || undefined,
      requestHeaders: { 'User-Agent': DESKTOP_CHROME_UA },
    };

    return {
      result: {
        success: true,
        url: canonicalUrl,
        title: streams.title,
        uploader: streams.uploader,
        duration: streams.duration,
        extractor: 'TikTok',
        videoHeights: d.hdplay && d.play ? [1080, 720] : [1080],
        formatSizes: Object.keys(formatSizes).length > 0 ? formatSizes : undefined,
        audioEstimatedBytes: audioSz,
        thumbnailDataUrl: d.cover,
      },
      streams,
    };
  } catch {
    return null;
  }
}

async function fastInspectFacebook(url: string): Promise<{ result: MediaInspectResult; streams?: FastMediaStreams } | null> {
  const host = new URL(url).hostname.toLowerCase();
  if (!host.includes('facebook.com') && host !== 'fb.watch' && host !== 'fb.me') {
    return null;
  }
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(9000),
      redirect: 'follow',
      headers: {
        'User-Agent': DESKTOP_CHROME_UA,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'fr-FR,fr;q=0.9,en;q=0.8',
        'Sec-Fetch-Mode': 'navigate',
        'Sec-Fetch-Site': 'none',
      },
    });
    if (!res.ok) return null;
    const html = await res.text();
    const hdMatch = html.match(/"(?:browser_native_hd_url|playable_url_quality_hd|hd_src)"\s*:\s*"([^"]+)"/);
    const sdMatch = html.match(/"(?:browser_native_sd_url|playable_url|sd_src)"\s*:\s*"([^"]+)"/);
    const hdUrl = hdMatch ? unescapeJsonUrl(hdMatch[1]) : undefined;
    const sdUrl = sdMatch ? unescapeJsonUrl(sdMatch[1]) : undefined;
    if (!hdUrl && !sdUrl) return null;

    const titleMatch =
      html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i) ||
      html.match(/<title[^>]*>([^<]+)<\/title>/i);
    const thumbMatch = html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i);
    const durMatch = html.match(/"playable_duration_in_ms"\s*:\s*(\d+)/);
    const durSec = durMatch ? Math.round(Number(durMatch[1]) / 1000) : 0;

    const title = titleMatch ? decodeHtmlEntities(titleMatch[1]).trim() : 'Vidéo Facebook';
    const thumbUrl = thumbMatch ? decodeHtmlEntities(thumbMatch[1]) : undefined;

    const videoByH = new Map<number, string>();
    if (hdUrl) videoByH.set(720, hdUrl);
    if (sdUrl) videoByH.set(480, sdUrl);

    const [hdSz, sdSz] = await Promise.all([
      hdUrl ? fetchRemoteContentLength(hdUrl) : Promise.resolve(undefined),
      sdUrl ? fetchRemoteContentLength(sdUrl) : Promise.resolve(undefined),
    ]);
    const formatSizes: Record<string, number> = {};
    if (hdSz) formatSizes['720'] = hdSz;
    if (sdSz) formatSizes['480'] = sdSz;

    const streams: FastMediaStreams = {
      expiresAt: Date.now() + 20 * 60_000,
      canonicalUrl: url,
      title,
      uploader: 'Facebook',
      extractor: 'Facebook',
      duration: durSec,
      thumbnailUrl: thumbUrl,
      directVideoByHeight: videoByH,
      directBestVideoUrl: hdUrl || sdUrl,
      requestHeaders: { 'User-Agent': DESKTOP_CHROME_UA },
    };

    return {
      result: {
        success: true,
        url,
        title,
        uploader: 'Facebook',
        duration: durSec,
        extractor: 'Facebook',
        videoHeights: hdUrl && sdUrl ? [720, 480] : hdUrl ? [720] : [480],
        formatSizes: Object.keys(formatSizes).length > 0 ? formatSizes : undefined,
        thumbnailDataUrl: thumbUrl,
      },
      streams,
    };
  } catch {
    return null;
  }
}

async function fastInspectDirectMedia(url: string): Promise<{ result: MediaInspectResult; streams?: FastMediaStreams } | null> {
  try {
    const pathname = new URL(url).pathname.toLowerCase();
    const match = pathname.match(/\.(mp4|webm|mov|m4v|mp3|m4a|wav|flac|ogg)$/);
    if (!match) return null;
    const ext = match[1];
    const isAudio = ['mp3', 'm4a', 'wav', 'flac', 'ogg'].includes(ext);
    const rawName = decodeURIComponent(path.basename(pathname, `.${ext}`)) || 'Média direct';
    const len = await fetchRemoteContentLength(url);

    const streams: FastMediaStreams = {
      expiresAt: Date.now() + 20 * 60_000,
      canonicalUrl: url,
      title: rawName,
      uploader: new URL(url).hostname,
      extractor: 'Lien direct',
      duration: 0,
      directBestVideoUrl: isAudio ? undefined : url,
      directAudioUrl: isAudio ? url : undefined,
      requestHeaders: { 'User-Agent': DESKTOP_CHROME_UA },
    };
    return {
      result: {
        success: true,
        url,
        title: rawName,
        uploader: streams.uploader,
        duration: 0,
        extractor: 'Lien direct',
        videoHeights: isAudio ? [] : [1080, 720, 480],
        formatSizes: !isAudio && len ? { '1080': len, '720': len } : undefined,
        audioEstimatedBytes: isAudio ? len : undefined,
      },
      streams,
    };
  } catch {
    return null;
  }
}

function showDownloadCompleteNotification(
  deps: DownloaderDeps,
  jobId: string,
  opts: DownloadMediaOptions,
  outputPath: string,
  track: Track | null
): void {
  try {
    if (!Notification.isSupported()) return;
    const titleText = track?.title || opts.title || path.basename(outputPath);
    const isVideo = Boolean(track?.isVideo || opts.mode === 'video');
    const icon = deps.getAppIcon?.();
    const notif = new Notification({
      title: isVideo ? 'Vidéo prête — GOATEX MUSIC' : 'Musique prête — GOATEX MUSIC',
      body: `${titleText} • Clique pour ouvrir et écouter directement`,
      icon,
    });
    notif.on('click', () => {
      const win = deps.getMainWindow();
      if (win && !win.isDestroyed()) {
        if (win.isMinimized()) win.restore();
        win.show();
        win.focus();
        win.webContents.send('download-notification-click', {
          jobId,
          trackId: track?.id,
          outputPath,
          isVideo,
        });
      }
    });
    notif.show();
  } catch {
    // Ignore notification errors cleanly
  }
}

async function finalizeDownloadedFile(
  deps: DownloaderDeps,
  opts: DownloadMediaOptions,
  finalPath: string
): Promise<DownloadProgressEvent> {
  const chosenTitle = opts.title?.trim();
  const chosenArtist = opts.artist?.trim();
  const track = await deps.parseMediaTrack(finalPath, {
    ...(chosenTitle ? { title: chosenTitle } : {}),
    ...(chosenArtist ? { artist: chosenArtist } : {}),
    album:
      opts.mode === 'video'
        ? 'Vidéos Téléchargées — GOATEX'
        : 'Musiques Téléchargées — GOATEX',
  });
  const doneEv: DownloadProgressEvent = {
    jobId: opts.jobId,
    status: 'done',
    percent: 100,
    detail: 'Ajouté à ta bibliothèque',
    outputPath: finalPath,
    track: track ?? undefined,
  };
  emitProgress(deps.getMainWindow, doneEv);
  showDownloadCompleteNotification(deps, opts.jobId, opts, finalPath, track);
  return doneEv;
}

async function downloadDirectStreamToFile(
  url: string,
  destPath: string,
  signal: AbortSignal,
  headers: Record<string, string>,
  onProgress: (received: number, total: number, bytesPerSec: number) => void
): Promise<void> {
  const res = await fetch(url, { signal, headers });
  if (!res.ok || !res.body) {
    throw new Error(`Erreur de connexion (${res.status})`);
  }
  const total = Number(res.headers.get('content-length') || 0);
  const reader = res.body.getReader();
  const ws = fs.createWriteStream(destPath);
  const started = Date.now();
  let received = 0;
  let lastEmit = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        ws.write(Buffer.from(value));
        received += value.byteLength;
        const now = Date.now();
        if (now - lastEmit >= 220) {
          lastEmit = now;
          const elapsed = Math.max(0.25, (now - started) / 1000);
          onProgress(received, total, received / elapsed);
        }
      }
    }
    await new Promise<void>((resolve, reject) => {
      ws.on('finish', resolve);
      ws.on('error', reject);
      ws.end();
    });
  } catch (err) {
    ws.destroy();
    try {
      if (fs.existsSync(destPath)) fs.rmSync(destPath, { force: true });
    } catch {
      // Ignore
    }
    throw err;
  }
}

function getTrimRange(opts: DownloadMediaOptions): { active: boolean; start: number; end: number } {
  if (!opts.trimEnabled) return { active: false, start: 0, end: 0 };
  const s = Math.max(0, Number(opts.trimStartSec ?? 0));
  const e = Number(opts.trimEndSec ?? 0);
  if (!Number.isFinite(s) || !Number.isFinite(e) || e <= s + 0.5) {
    return { active: false, start: 0, end: 0 };
  }
  return { active: true, start: s, end: e };
}

async function tryFastHttpDownload(
  deps: DownloaderDeps,
  opts: DownloadMediaOptions,
  streams: FastMediaStreams,
  outDir: string
): Promise<DownloadProgressEvent | null> {
  const controller = new AbortController();
  let aborted = false;
  activeJobs.set(opts.jobId, {
    cancel: () => {
      aborted = true;
      controller.abort();
    },
  });

  const tmpDir = path.join(os.tmpdir(), `goatex-dl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
  fs.mkdirSync(tmpDir, { recursive: true });

  try {
    const reqHeaders = streams.requestHeaders || { 'User-Agent': DESKTOP_CHROME_UA };
    const safeTitle = sanitizeFileName(opts.title || streams.title);
    let sourceUrl: string | undefined;

    if (opts.mode === 'audio') {
      sourceUrl = streams.directAudioUrl || streams.directBestVideoUrl;
    } else {
      const maxH = /^\d+$/.test(opts.videoQuality) ? Number(opts.videoQuality) : 9999;
      if (streams.directVideoByHeight && streams.directVideoByHeight.size > 0) {
        const sorted = Array.from(streams.directVideoByHeight.entries()).sort((a, b) => b[0] - a[0]);
        const picked = sorted.find(([h]) => h <= maxH) || sorted[sorted.length - 1];
        sourceUrl = picked?.[1];
      }
      sourceUrl = sourceUrl || streams.directBestVideoUrl;
    }

    if (!sourceUrl) return null;

    const rawExt = path.extname(new URL(sourceUrl).pathname).toLowerCase() || '.mp4';
    const rawTmp = path.join(tmpDir, `raw${['.mp4', '.mp3', '.m4a', '.webm', '.wav', '.flac'].includes(rawExt) ? rawExt : '.mp4'}`);

    emitProgress(deps.getMainWindow, {
      jobId: opts.jobId,
      status: 'downloading',
      percent: 5,
      detail: 'Téléchargement en cours…',
    });

    await downloadDirectStreamToFile(sourceUrl, rawTmp, controller.signal, reqHeaders, (rec, tot, bps) => {
      const pct = tot > 0 ? Math.min(92, Math.max(5, Math.round((rec / tot) * 88) + 4)) : 45;
      const mbps = (bps / (1024 * 1024)).toFixed(2);
      const eta =
        tot > rec && bps > 1024
          ? `${Math.max(1, Math.round((tot - rec) / bps))}s`
          : undefined;
      emitProgress(deps.getMainWindow, {
        jobId: opts.jobId,
        status: 'downloading',
        percent: pct,
        speed: `${mbps} Mo/s`,
        eta,
        detail: 'Téléchargement en cours…',
      });
    });

    const audioFmt: DownloadAudioFormat = opts.audioFormat || 'mp3';
    const targetExt = opts.mode === 'audio' ? audioFmt : 'mp4';
    const finalPath = buildUniqueFilePath(outDir, safeTitle, targetExt);
    const trim = getTrimRange(opts);

    emitProgress(deps.getMainWindow, {
      jobId: opts.jobId,
      status: 'processing',
      percent: 95,
      detail: trim.active ? 'Découpage du passage choisi…' : 'Finalisation du fichier…',
    });

    const ffmpeg = deps.getFfmpegPath();
    const ffArgs: string[] = ['-y'];
    if (trim.active) {
      ffArgs.push('-ss', trim.start.toFixed(2));
    }
    ffArgs.push('-i', rawTmp);
    if (trim.active) {
      ffArgs.push('-t', (trim.end - trim.start).toFixed(2));
    }

    if (opts.mode === 'audio') {
      ffArgs.push('-vn');
      if (audioFmt === 'mp3') ffArgs.push('-c:a', 'libmp3lame', '-b:a', '320k');
      else if (audioFmt === 'm4a') ffArgs.push('-c:a', 'aac', '-b:a', '256k');
      else if (audioFmt === 'wav') ffArgs.push('-c:a', 'pcm_s16le');
      else if (audioFmt === 'flac') ffArgs.push('-c:a', 'flac');
    } else if (trim.active) {
      // Accurate re-encode when cutting a video interval so the start frame is crisp
      ffArgs.push('-c:v', 'libx264', '-preset', 'veryfast', '-crf', '21', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart');
    } else {
      ffArgs.push('-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart');
    }
    const safeArtist = opts.artist?.trim() || streams.uploader || 'GOATEX';
    ffArgs.push('-metadata', `title=${safeTitle}`, '-metadata', `artist=${safeArtist}`, finalPath);

    let ff = await runProcess(ffmpeg, ffArgs, 120000);
    if (ff.code !== 0 && opts.mode === 'video' && !trim.active) {
      ff = await runProcess(
        ffmpeg,
        ['-y', '-i', rawTmp, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '22', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', '-metadata', `title=${safeTitle}`, '-metadata', `artist=${safeArtist}`, finalPath],
        120000
      );
    }

    if (ff.code !== 0 || !fs.existsSync(finalPath)) {
      return null;
    }

    return await finalizeDownloadedFile(deps, opts, finalPath);
  } catch {
    if (aborted) {
      const ev: DownloadProgressEvent = {
        jobId: opts.jobId,
        status: 'canceled',
        percent: 0,
        detail: 'Téléchargement annulé.',
      };
      emitProgress(deps.getMainWindow, ev);
      return ev;
    }
    return null;
  } finally {
    activeJobs.delete(opts.jobId);
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // Ignore
    }
  }
}

export function registerDownloaderIpc(deps: DownloaderDeps): void {
  ipcMain.handle('downloader-status', () => getDownloaderStatus());

  ipcMain.handle('downloader-ensure-engine', () =>
    ensureYtDlpEngine(deps.getMainWindow, false)
  );

  ipcMain.handle('downloader-update-engine', async () => {
    return ensureYtDlpEngine(deps.getMainWindow, false);
  });

  ipcMain.handle('downloader-choose-dir', async () => {
    const win = deps.getMainWindow();
    if (!win) return null;
    const res = await dialog.showOpenDialog(win, {
      title: 'Choisir le dossier de téléchargement — GOATEX MUSIC',
      properties: ['openDirectory', 'createDirectory'],
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    return res.filePaths[0];
  });

  ipcMain.handle('downloader-inspect', async (_ev, rawUrl: string): Promise<MediaInspectResult> => {
    const validUrl = isValidHttpUrl(rawUrl || '');
    if (!validUrl) {
      return {
        success: false,
        url: rawUrl,
        error: 'Lien invalide — colle une URL complète commençant par https://',
      };
    }

    const cached = inspectCache.get(validUrl);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.result;
    }

    // 1. Fast native direct inspect (< 1.5s)
    const fastMatch =
      (await fastInspectYouTube(validUrl)) ||
      (await fastInspectTikTok(validUrl)) ||
      (await fastInspectFacebook(validUrl)) ||
      (await fastInspectDirectMedia(validUrl));

    if (fastMatch?.result.success) {
      const thumbData = await fetchThumbnailDataUrl(
        fastMatch.result.thumbnailDataUrl,
        deps.compressCoverBuffer
      );
      const finalRes: MediaInspectResult = {
        ...fastMatch.result,
        thumbnailDataUrl: thumbData,
      };
      if (fastMatch.streams) {
        fastStreamsCache.set(finalRes.url, fastMatch.streams);
        fastStreamsCache.set(validUrl, fastMatch.streams);
      }
      inspectCache.set(validUrl, { expiresAt: Date.now() + 10 * 60_000, result: finalRes });
      inspectCache.set(finalRes.url, { expiresAt: Date.now() + 10 * 60_000, result: finalRes });
      return finalRes;
    }

    // 2. General fallback for other supported sites
    const engine = await ensureYtDlpEngine(deps.getMainWindow, false);
    if (!engine.engineReady) {
      return {
        success: false,
        url: validUrl,
        error: engine.error || 'Connexion impossible — vérifie ta connexion Internet.',
      };
    }

    const ffmpegDir = path.dirname(deps.getFfmpegPath());
    const jsRuntimeArgs = ensureNodeJsRuntimeArgs();
    const res = await runYtDlpCommand(
      [
        '--encoding',
        'utf-8',
        '--ignore-config',
        ...jsRuntimeArgs,
        '--dump-single-json',
        '--no-warnings',
        '--no-playlist',
        '--no-check-formats',
        '--socket-timeout',
        '15',
        '--retries',
        '2',
        '--extractor-retries',
        '2',
        '--ffmpeg-location',
        ffmpegDir,
        '--',
        validUrl,
      ],
      120000
    );

    if (res.code !== 0 || !res.stdout.trim()) {
      return {
        success: false,
        url: validUrl,
        error: 'Impossible d’analyser ce lien pour le moment.',
      };
    }

    try {
      const jsonLine = res.stdout.trim().split(/\r?\n/).pop() || '{}';
      const info = JSON.parse(jsonLine) as {
        title?: string;
        uploader?: string;
        channel?: string;
        creator?: string;
        duration?: number;
        thumbnail?: string;
        extractor_key?: string;
        extractor?: string;
        webpage_url?: string;
        formats?: { height?: number; vcodec?: string; acodec?: string; filesize?: number; filesize_approx?: number; tbr?: number }[];
      };

      const dur = typeof info.duration === 'number' ? info.duration : 0;
      let audioBytes = 0;
      for (const fmt of info.formats || []) {
        if ((!fmt.vcodec || fmt.vcodec === 'none') && fmt.acodec && fmt.acodec !== 'none') {
          const sz = fmt.filesize || fmt.filesize_approx || (dur > 0 && fmt.tbr ? Math.round((fmt.tbr * 1000 * dur) / 8) : 0);
          if (sz > audioBytes) audioBytes = sz;
        }
      }

      const heightsSet = new Set<number>();
      const formatSizes: Record<string, number> = {};
      for (const fmt of info.formats || []) {
        if (typeof fmt.height === 'number' && fmt.vcodec && fmt.vcodec !== 'none') {
          const b = normalizeHeightBucket(fmt.height);
          if (!b) continue;
          heightsSet.add(b);
          const sz = fmt.filesize || fmt.filesize_approx || (dur > 0 && fmt.tbr ? Math.round((fmt.tbr * 1000 * dur) / 8) : 0);
          if (sz > 0) {
            formatSizes[String(b)] = sz + audioBytes;
          }
        }
      }

      const videoHeights = Array.from(heightsSet).sort((a, b) => b - a);
      const thumbnailDataUrl = await fetchThumbnailDataUrl(
        info.thumbnail,
        deps.compressCoverBuffer
      );

      const finalRes: MediaInspectResult = {
        success: true,
        url: info.webpage_url || validUrl,
        title: info.title || 'Média sans titre',
        uploader: info.uploader || info.channel || info.creator || 'Créateur inconnu',
        duration: dur,
        thumbnailDataUrl,
        extractor: info.extractor_key || info.extractor || 'Web',
        videoHeights: videoHeights.length > 0 ? videoHeights : [1080, 720, 480, 360],
        formatSizes: Object.keys(formatSizes).length > 0 ? formatSizes : undefined,
        audioEstimatedBytes: audioBytes > 0 ? audioBytes : undefined,
      };
      inspectCache.set(validUrl, { expiresAt: Date.now() + 10 * 60_000, result: finalRes });
      return finalRes;
    } catch {
      return {
        success: false,
        url: validUrl,
        error: 'Impossible de lire les informations de cette vidéo.',
      };
    }
  });

  ipcMain.handle(
    'downloader-start',
    async (_ev, opts: DownloadMediaOptions): Promise<DownloadProgressEvent> => {
      const validUrl = isValidHttpUrl(opts.url || '');
      if (!validUrl) {
        return {
          jobId: opts.jobId,
          status: 'error',
          percent: 0,
          error: 'Lien invalide.',
        };
      }

      const outDir = opts.outputDir || getDefaultDownloadDir();
      fs.mkdirSync(outDir, { recursive: true });

      const cachedStreams = fastStreamsCache.get(validUrl);
      if (cachedStreams && cachedStreams.expiresAt > Date.now()) {
        const fastRes = await tryFastHttpDownload(deps, opts, cachedStreams, outDir);
        if (fastRes) return fastRes;
      }

      const engine = await ensureYtDlpEngine(deps.getMainWindow, false);
      if (!engine.engineReady) {
        return {
          jobId: opts.jobId,
          status: 'error',
          percent: 0,
          error: engine.error || 'Téléchargement impossible pour le moment.',
        };
      }

      const ffmpegDir = path.dirname(deps.getFfmpegPath());
      const jsRuntimeArgs = ensureNodeJsRuntimeArgs();
      const jobStartedAtMs = Date.now();
      const trim = getTrimRange(opts);

      const customBase = opts.title?.trim() ? sanitizeFileName(opts.title) : '';
      const targetExt = opts.mode === 'audio' ? (opts.audioFormat || 'mp3') : 'mp4';
      const outputTemplate = customBase
        ? buildUniqueFilePath(outDir, customBase, '%(ext)s').replace(/\.%\(ext\)s$/i, '.%(ext)s')
        : path.join(outDir, '%(title).110B [%(id).16s].%(ext)s');

      // Also avoid overwrite if chosen filename already exists with the target extension
      const resolvedTemplate =
        customBase && fs.existsSync(path.join(outDir, `${customBase}.${targetExt}`))
          ? buildUniqueFilePath(outDir, customBase, targetExt).replace(new RegExp(`\\.${targetExt}$`, 'i'), '.%(ext)s')
          : outputTemplate;

      const args: string[] = [
        '--encoding',
        'utf-8',
        '--ignore-config',
        ...jsRuntimeArgs,
        '--no-playlist',
        '--no-check-formats',
        '--concurrent-fragments',
        '4',
        '--socket-timeout',
        '20',
        '--retries',
        '3',
        '--newline',
        '--progress',
        '--windows-filenames',
        '--ffmpeg-location',
        ffmpegDir,
        '--add-metadata',
        '-o',
        resolvedTemplate,
        '--print',
        'after_move:filepath',
      ];

      if (trim.active) {
        args.push(
          '--download-sections',
          `*${trim.start.toFixed(2)}-${trim.end.toFixed(2)}`,
          '--force-keyframes-at-cuts'
        );
      }

      if (opts.mode === 'audio') {
        const fmt = opts.audioFormat || 'mp3';
        args.push('-f', 'bestaudio/best', '-x', '--audio-format', fmt, '--audio-quality', '0');
        if (fmt === 'mp3' || fmt === 'm4a') {
          args.push('--embed-thumbnail', '--convert-thumbnails', 'jpg');
        }
      } else {
        const q = opts.videoQuality || '1080';
        const maxH = /^\d+$/.test(q) ? Number(q) : 0;
        if (maxH > 0) {
          args.push(
            '-f',
            `bv*[height<=${maxH}]+ba/b[height<=${maxH}]/bv*+ba/b`,
            '-S',
            `vcodec:h264,res:${maxH},acodec:aac`
          );
        } else {
          args.push('-f', 'bv*+ba/b', '-S', 'vcodec:h264,acodec:aac');
        }
        args.push('--merge-output-format', 'mp4');
      }

      args.push('--', validUrl);

      emitProgress(deps.getMainWindow, {
        jobId: opts.jobId,
        status: 'preparing',
        percent: 2,
        detail: 'Connexion au média…',
      });

      return new Promise<DownloadProgressEvent>((resolve) => {
        const proc: ChildProcess = spawn(getYtDlpPath(), args, {
          windowsHide: true,
          shell: false,
          env: getYtDlpEnv(),
        });
        let canceled = false;
        activeJobs.set(opts.jobId, {
          cancel: () => {
            canceled = true;
            try {
              proc.kill('SIGTERM');
            } catch {
              // Ignore
            }
          },
        });

        let finalPath = '';
        let lastStderr = '';

        const handleLine = (line: string) => {
          const clean = line.trim();
          if (!clean) return;

          const pctMatch = clean.match(/\[download\]\s+(\d+(?:\.\d+)?)%/);
          if (pctMatch) {
            const pct = Math.min(96, Math.max(2, Math.round(Number(pctMatch[1]))));
            const speedMatch = clean.match(/at\s+(\S+\/s)/i);
            const etaMatch = clean.match(/ETA\s+(\S+)/);
            emitProgress(deps.getMainWindow, {
              jobId: opts.jobId,
              status: 'downloading',
              percent: pct,
              speed: speedMatch?.[1],
              eta: etaMatch?.[1],
              detail: trim.active ? 'Téléchargement du passage choisi…' : 'Téléchargement en cours…',
            });
            return;
          }

          if (
            clean.startsWith('[ExtractAudio]') ||
            clean.startsWith('[Merger]') ||
            clean.startsWith('[VideoRemuxer]') ||
            clean.startsWith('[EmbedThumbnail]')
          ) {
            emitProgress(deps.getMainWindow, {
              jobId: opts.jobId,
              status: 'processing',
              percent: 97,
              detail: 'Finalisation du fichier…',
            });
            return;
          }

          if (path.isAbsolute(clean) && fs.existsSync(clean)) {
            finalPath = clean;
          }
        };

        let outBuf = '';
        proc.stdout?.on('data', (chunk: Buffer) => {
          outBuf += chunk.toString('utf-8');
          const lines = outBuf.split(/\r?\n/);
          outBuf = lines.pop() ?? '';
          for (const line of lines) handleLine(line);
        });

        proc.stderr?.on('data', (chunk: Buffer) => {
          const txt = chunk.toString('utf-8');
          lastStderr = (lastStderr + txt).slice(-600);
        });

        proc.on('close', async (code) => {
          activeJobs.delete(opts.jobId);
          if (outBuf.trim()) handleLine(outBuf);

          if (canceled || proc.killed) {
            const ev: DownloadProgressEvent = {
              jobId: opts.jobId,
              status: 'canceled',
              percent: 0,
              detail: 'Téléchargement annulé.',
            };
            emitProgress(deps.getMainWindow, ev);
            resolve(ev);
            return;
          }

          if (code === 0 && (!finalPath || !fs.existsSync(finalPath))) {
            try {
              const allowedExts =
                opts.mode === 'audio'
                  ? ['.mp3', '.m4a', '.wav', '.flac', '.ogg', '.opus']
                  : ['.mp4', '.mkv', '.webm', '.mov'];
              const candidates = fs
                .readdirSync(outDir)
                .map((name) => path.join(outDir, name))
                .filter((p) => {
                  const ext = path.extname(p).toLowerCase();
                  if (!allowedExts.includes(ext)) return false;
                  const st = fs.statSync(p);
                  return st.isFile() && st.size > 1024 && st.mtimeMs >= jobStartedAtMs - 2000;
                })
                .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
              if (candidates.length > 0) {
                finalPath = candidates[0];
              }
            } catch {
              // Ignore
            }
          }

          if (code === 0 && finalPath && fs.existsSync(finalPath)) {
            resolve(await finalizeDownloadedFile(deps, opts, finalPath));
          } else {
            const errText = lastStderr.trim().split(/\r?\n/).filter(Boolean).slice(-1)[0] || '';
            const errEv: DownloadProgressEvent = {
              jobId: opts.jobId,
              status: 'error',
              percent: 0,
              error: errText ? `Échec du téléchargement : ${errText.slice(0, 120)}` : 'Téléchargement impossible pour ce lien.',
            };
            emitProgress(deps.getMainWindow, errEv);
            resolve(errEv);
          }
        });

        proc.on('error', () => {
          activeJobs.delete(opts.jobId);
          const errEv: DownloadProgressEvent = {
            jobId: opts.jobId,
            status: 'error',
            percent: 0,
            error: 'Téléchargement impossible pour le moment.',
          };
          emitProgress(deps.getMainWindow, errEv);
          resolve(errEv);
        });

        proc.once('exit', (_c, sig) => {
          if (sig === 'SIGTERM' || sig === 'SIGKILL') canceled = true;
        });
      });
    }
  );

  ipcMain.handle('downloader-cancel', (_ev, jobId: string) => {
    const job = activeJobs.get(jobId);
    if (!job) return false;
    try {
      job.cancel();
      return true;
    } catch {
      return false;
    }
  });
}