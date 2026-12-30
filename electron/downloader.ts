import { app, BrowserWindow, dialog, ipcMain } from 'electron';
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type {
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

export interface DownloaderDeps {
  getMainWindow: () => BrowserWindow | null;
  getFfmpegPath: () => string;
  parseMediaTrack: (filePath: string, extra?: Partial<Track>) => Promise<Track | null>;
  compressCoverBuffer: (raw: Buffer) => string | undefined;
}

const activeJobs = new Map<string, ChildProcess>();
let engineInstallPromise: Promise<DownloaderStatus> | null = null;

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

function runYtDlpCommand(args: string[], timeoutMs = 60000): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    try {
      const proc = spawn(getYtDlpPath(), args, {
        windowsHide: true,
        shell: false,
        env: getYtDlpEnv(),
      });
      let stdout = '';
      let stderr = '';
      const timer = setTimeout(() => {
        try {
          proc.kill();
        } catch {
          // Ignore
        }
        resolve({ code: -1, stdout, stderr: stderr || 'Délai dépassé' });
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

async function fetchYtDlpVersion(): Promise<string | undefined> {
  if (!isYtDlpInstalled()) return undefined;
  const res = await runYtDlpCommand(['--version'], 6000);
  return res.code === 0 ? res.stdout.trim().split(/\r?\n/)[0] : undefined;
}

export async function getDownloaderStatus(): Promise<DownloaderStatus> {
  const ready = isYtDlpInstalled();
  const ver = ready ? await fetchYtDlpVersion() : undefined;
  return {
    supported: process.platform === 'win32',
    engineReady: ready,
    engineVersion: ver,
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
      error: 'Téléchargement natif disponible sur Windows PC.',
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
        detail: 'Téléchargement du moteur yt-dlp officiel…',
      });

      const res = await fetch(YTDLP_RELEASE_URL, {
        signal: AbortSignal.timeout(90000),
        headers: { 'User-Agent': 'GOATEX-MUSIC-Downloader' },
      });
      if (!res.ok) {
        throw new Error(`Téléchargement yt-dlp échoué (${res.status})`);
      }
      if (!ALLOWED_YTDLP_HOSTS.some((prefix) => res.url.startsWith(prefix))) {
        throw new Error('Origine yt-dlp non autorisée.');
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
                detail: `Téléchargement du moteur (${(received / (1024 * 1024)).toFixed(1)} Mo)…`,
              });
            }
          }
        }
      }

      const buf = Buffer.concat(chunks);
      if (buf.byteLength < 3_000_000) {
        throw new Error('Binaire yt-dlp incomplet.');
      }
      fs.writeFileSync(tmpPath, buf);
      fs.renameSync(tmpPath, exePath);

      const ver = await fetchYtDlpVersion();
      return emitStatus(getMainWindow, {
        supported: true,
        engineReady: true,
        engineVersion: ver,
        updating: false,
        progress: 100,
        defaultDownloadDir: getDefaultDownloadDir(),
        detail: ver ? `Moteur yt-dlp v${ver} prêt` : 'Moteur yt-dlp prêt',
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
    // Extract URL if user pasted share text from TikTok/Facebook/YouTube mobile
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

async function fetchThumbnailDataUrl(
  thumbUrl: string | undefined,
  compressCoverBuffer: (raw: Buffer) => string | undefined
): Promise<string | undefined> {
  if (!thumbUrl || (!thumbUrl.startsWith('https://') && !thumbUrl.startsWith('http://'))) {
    return undefined;
  }
  try {
    const res = await fetch(thumbUrl, { signal: AbortSignal.timeout(8000) });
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

export function registerDownloaderIpc(deps: DownloaderDeps): void {
  ipcMain.handle('downloader-status', () => getDownloaderStatus());

  ipcMain.handle('downloader-ensure-engine', () =>
    ensureYtDlpEngine(deps.getMainWindow, false)
  );

  ipcMain.handle('downloader-update-engine', async () => {
    if (isYtDlpInstalled()) {
      emitStatus(deps.getMainWindow, {
        supported: true,
        engineReady: true,
        updating: true,
        progress: 40,
        defaultDownloadDir: getDefaultDownloadDir(),
        detail: 'Mise à jour du moteur yt-dlp en cours…',
      });
      const upd = await runYtDlpCommand(['-U'], 60000);
      if (upd.code === 0) {
        const ver = await fetchYtDlpVersion();
        return emitStatus(deps.getMainWindow, {
          supported: true,
          engineReady: true,
          engineVersion: ver,
          updating: false,
          progress: 100,
          defaultDownloadDir: getDefaultDownloadDir(),
          detail: ver ? `Moteur à jour (v${ver})` : 'Moteur yt-dlp à jour',
        });
      }
    }
    return ensureYtDlpEngine(deps.getMainWindow, true);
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

    const engine = await ensureYtDlpEngine(deps.getMainWindow, false);
    if (!engine.engineReady) {
      return {
        success: false,
        url: validUrl,
        error: engine.error || 'Moteur yt-dlp indisponible (vérifie ta connexion Internet).',
      };
    }

    const ffmpegDir = path.dirname(deps.getFfmpegPath());
    const jsRuntimeArgs = ensureNodeJsRuntimeArgs();
    const res = await runYtDlpCommand(
      [
        '--encoding',
        'utf-8',
        ...jsRuntimeArgs,
        '--dump-single-json',
        '--no-warnings',
        '--no-playlist',
        '--ffmpeg-location',
        ffmpegDir,
        '--',
        validUrl,
      ],
      60000
    );

    if (res.code !== 0 || !res.stdout.trim()) {
      const errMsg = res.stderr.trim().split(/\r?\n/).filter(Boolean).slice(-2).join(' — ');
      return {
        success: false,
        url: validUrl,
        error: errMsg || 'Impossible d’analyser ce lien.',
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
        formats?: { height?: number; vcodec?: string }[];
      };

      const heightsSet = new Set<number>();
      for (const fmt of info.formats || []) {
        if (
          typeof fmt.height === 'number' &&
          fmt.height >= 240 &&
          fmt.vcodec &&
          fmt.vcodec !== 'none'
        ) {
          if (fmt.height >= 2000) heightsSet.add(2160);
          else if (fmt.height >= 1400) heightsSet.add(1440);
          else if (fmt.height >= 1000) heightsSet.add(1080);
          else if (fmt.height >= 680) heightsSet.add(720);
          else if (fmt.height >= 460) heightsSet.add(480);
          else if (fmt.height >= 320) heightsSet.add(360);
        }
      }
      const videoHeights = Array.from(heightsSet).sort((a, b) => b - a);
      const thumbnailDataUrl = await fetchThumbnailDataUrl(
        info.thumbnail,
        deps.compressCoverBuffer
      );

      return {
        success: true,
        url: info.webpage_url || validUrl,
        title: info.title || 'Média sans titre',
        uploader: info.uploader || info.channel || info.creator || 'Créateur inconnu',
        duration: typeof info.duration === 'number' ? info.duration : 0,
        thumbnailDataUrl,
        extractor: info.extractor_key || info.extractor || 'Web',
        videoHeights: videoHeights.length > 0 ? videoHeights : [1080, 720, 480, 360],
      };
    } catch {
      return {
        success: false,
        url: validUrl,
        error: 'Réponse JSON invalide lors de l’analyse du lien.',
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
          error: 'Lien URL invalide.',
        };
      }

      const engine = await ensureYtDlpEngine(deps.getMainWindow, false);
      if (!engine.engineReady) {
        return {
          jobId: opts.jobId,
          status: 'error',
          percent: 0,
          error: engine.error || 'Moteur yt-dlp indisponible.',
        };
      }

      const outDir = opts.outputDir || getDefaultDownloadDir();
      fs.mkdirSync(outDir, { recursive: true });
      const ffmpegDir = path.dirname(deps.getFfmpegPath());
      const jsRuntimeArgs = ensureNodeJsRuntimeArgs();
      const jobStartedAtMs = Date.now();

      const args: string[] = [
        '--encoding',
        'utf-8',
        ...jsRuntimeArgs,
        '--no-playlist',
        '--newline',
        '--progress',
        '--windows-filenames',
        '--ffmpeg-location',
        ffmpegDir,
        '--add-metadata',
        '-o',
        path.join(outDir, '%(title).110B [%(id).16s].%(ext)s'),
        '--print',
        'after_move:filepath',
      ];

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
        detail: 'Connexion au flux média…',
      });

      return new Promise<DownloadProgressEvent>((resolve) => {
        const proc = spawn(getYtDlpPath(), args, {
          windowsHide: true,
          shell: false,
          env: getYtDlpEnv(),
        });
        activeJobs.set(opts.jobId, proc);

        let finalPath = '';
        let lastStderr = '';
        let canceled = false;

        const handleLine = (line: string) => {
          const clean = line.trim();
          if (!clean) return;

          // Match: [download]  45.2% of ~  25.10MiB at    3.21MiB/s ETA 00:05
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
              detail: 'Téléchargement du flux…',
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
              detail: 'Conversion & ajout des métadonnées (FFmpeg)…',
            });
            return;
          }

          // Output from --print after_move:filepath
          if (path.isAbsolute(clean) && fs.existsSync(clean)) {
            finalPath = clean;
          }
        };

        let outBuf = '';
        proc.stdout.on('data', (chunk: Buffer) => {
          outBuf += chunk.toString('utf-8');
          const lines = outBuf.split(/\r?\n/);
          outBuf = lines.pop() ?? '';
          for (const line of lines) handleLine(line);
        });

        proc.stderr.on('data', (chunk: Buffer) => {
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
            // Fallback: locate newest downloaded media file written in outDir since job started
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
              // Ignore fallback error
            }
          }

          if (code === 0 && finalPath && fs.existsSync(finalPath)) {
            const track = await deps.parseMediaTrack(finalPath, {
              album:
                opts.mode === 'video'
                  ? 'Vidéos Téléchargées — GOATEX'
                  : 'Musiques Téléchargées — GOATEX',
            });
            const doneEv: DownloadProgressEvent = {
              jobId: opts.jobId,
              status: 'done',
              percent: 100,
              detail: 'Ajouté à la bibliothèque GOATEX MUSIC',
              outputPath: finalPath,
              track: track ?? undefined,
            };
            emitProgress(deps.getMainWindow, doneEv);
            resolve(doneEv);
          } else {
            const errText = lastStderr.trim().split(/\r?\n/).filter(Boolean).slice(-2).join(' — ');
            const errEv: DownloadProgressEvent = {
              jobId: opts.jobId,
              status: 'error',
              percent: 0,
              error: errText || `Téléchargement échoué (code ${code}).`,
            };
            emitProgress(deps.getMainWindow, errEv);
            resolve(errEv);
          }
        });

        proc.on('error', (err) => {
          activeJobs.delete(opts.jobId);
          const errEv: DownloadProgressEvent = {
            jobId: opts.jobId,
            status: 'error',
            percent: 0,
            error: err.message,
          };
          emitProgress(deps.getMainWindow, errEv);
          resolve(errEv);
        });

        // Tag cancellation flag when cancelMediaDownload kills proc
        proc.once('exit', (_c, sig) => {
          if (sig === 'SIGTERM' || sig === 'SIGKILL') canceled = true;
        });
      });
    }
  );

  ipcMain.handle('downloader-cancel', (_ev, jobId: string) => {
    const proc = activeJobs.get(jobId);
    if (!proc) return false;
    try {
      proc.kill('SIGTERM');
      return true;
    } catch {
      return false;
    }
  });
}
