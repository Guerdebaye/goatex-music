import { app, BrowserWindow, Notification } from 'electron';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import type { UpdateStatus } from '../src/types/audio';

const OTA_MANIFEST_URL =
  'https://github.com/Guerdebaye/goatex-music/releases/download/ota-latest/ota-manifest.json';

const ALLOWED_OTA_PREFIXES = [
  'https://github.com/Guerdebaye/goatex-music/',
  'https://objects.githubusercontent.com/',
  'https://release-assets.githubusercontent.com/',
];

interface OtaManifest {
  bundleVersion: string;
  minAppVersion?: string;
  commitSha?: string;
  builtAt?: string;
  notes?: string;
  sha256: string;
  downloadUrl: string;
}

interface OtaLocalMeta {
  bundleVersion: string;
  appVersion: string;
  installedAt: number;
  notes?: string;
}

let statusListeners: ((s: UpdateStatus) => void)[] = [];
let pendingKind: 'ota' | 'native' | null = null;
let nativeUpdaterInitialized = false;
let checkInFlight = false;
let lastNotifiedVersion: string | null = null;

function notifyUpdateReady(version?: string, notes?: string): void {
  if (!version || lastNotifiedVersion === version) return;
  lastNotifiedVersion = version;
  try {
    if (!Notification.isSupported()) return;
    const notif = new Notification({
      title: `Mise à jour GOATEX MUSIC (${version})`,
      body: notes || 'Nouvelle mise à jour prête — clique pour appliquer instantanément.',
    });
    notif.on('click', () => {
      const win = BrowserWindow.getAllWindows()[0];
      if (win && !win.isDestroyed()) {
        if (win.isMinimized()) win.restore();
        win.show();
        win.focus();
      }
    });
    notif.show();
  } catch {
    // Ignore OS notification errors
  }
}

function getOtaDir(): string {
  return path.join(app.getPath('userData'), 'ota-www');
}

function getOtaMetaPath(): string {
  return path.join(app.getPath('userData'), 'ota-meta.json');
}

function getOtaPendingDir(): string {
  return path.join(app.getPath('userData'), 'ota-pending');
}

function getOtaPendingMetaPath(): string {
  return path.join(app.getPath('userData'), 'ota-pending-meta.json');
}

function isAllowedOtaUrl(url: string): boolean {
  return ALLOWED_OTA_PREFIXES.some((prefix) => url.startsWith(prefix));
}

function readMetaFrom(metaPath: string, dirPath: string): OtaLocalMeta | null {
  try {
    if (!fs.existsSync(metaPath)) return null;
    const parsed = JSON.parse(fs.readFileSync(metaPath, 'utf-8')) as OtaLocalMeta;
    if (!parsed.bundleVersion) return null;
    if (parsed.appVersion && parsed.appVersion !== app.getVersion()) {
      return null;
    }
    if (!fs.existsSync(path.join(dirPath, 'index.html'))) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function readOtaMeta(): OtaLocalMeta | null {
  const meta = readMetaFrom(getOtaMetaPath(), getOtaDir());
  if (!meta && fs.existsSync(getOtaMetaPath())) {
    clearActiveOtaFiles();
  }
  return meta;
}

function readPendingOtaMeta(): OtaLocalMeta | null {
  return readMetaFrom(getOtaPendingMetaPath(), getOtaPendingDir());
}

function clearActiveOtaFiles(): void {
  try {
    fs.rmSync(getOtaDir(), { recursive: true, force: true });
    fs.rmSync(getOtaMetaPath(), { force: true });
  } catch {
    // Ignore
  }
}

function clearAllOtaFiles(): void {
  clearActiveOtaFiles();
  try {
    fs.rmSync(getOtaPendingDir(), { recursive: true, force: true });
    fs.rmSync(getOtaPendingMetaPath(), { force: true });
  } catch {
    // Ignore
  }
}

/**
 * Atomically promotes a staged OTA bundle (ota-pending -> ota-www).
 * Called safely at app startup (before loading UI) or when the user clicks "Appliquer".
 */
export function promotePendingOta(): boolean {
  const pendingMeta = readPendingOtaMeta();
  if (!pendingMeta) return false;
  try {
    const pendingDir = getOtaPendingDir();
    const targetDir = getOtaDir();
    const backupDir = path.join(app.getPath('userData'), 'ota-www-old');
    fs.rmSync(backupDir, { recursive: true, force: true });
    if (fs.existsSync(targetDir)) {
      fs.renameSync(targetDir, backupDir);
    }
    fs.renameSync(pendingDir, targetDir);
    fs.writeFileSync(getOtaMetaPath(), JSON.stringify(pendingMeta, null, 2), 'utf-8');
    fs.rmSync(getOtaPendingMetaPath(), { force: true });
    fs.rmSync(backupDir, { recursive: true, force: true });
    return true;
  } catch {
    return false;
  }
}

function getCurrentStatusBase(): UpdateStatus {
  const meta = readOtaMeta();
  const appVer = app.getVersion();
  return {
    state: 'idle',
    currentAppVersion: appVer,
    currentBundleVersion: meta ? meta.bundleVersion : `v${appVer} (intégré)`,
    otaActive: Boolean(meta),
  };
}

let currentStatus: UpdateStatus = {
  state: 'idle',
  currentAppVersion: '3.2.0',
  currentBundleVersion: 'v3.2.0 (intégré)',
  otaActive: false,
};

function emitStatus(next: Partial<UpdateStatus>): UpdateStatus {
  const base = getCurrentStatusBase();
  currentStatus = {
    ...base,
    ...currentStatus,
    ...next,
    currentAppVersion: base.currentAppVersion,
    currentBundleVersion: base.currentBundleVersion,
    otaActive: base.otaActive,
  };
  for (const fn of statusListeners) {
    try {
      fn(currentStatus);
    } catch {
      // Ignore
    }
  }
  if (currentStatus.state === 'ready' && currentStatus.availableVersion) {
    notifyUpdateReady(currentStatus.availableVersion, currentStatus.notes);
  }
  return currentStatus;
}

export function onUpdaterStatus(cb: (s: UpdateStatus) => void): () => void {
  statusListeners.push(cb);
  return () => {
    statusListeners = statusListeners.filter((f) => f !== cb);
  };
}

export function getUpdateStatus(): UpdateStatus {
  const base = getCurrentStatusBase();
  return {
    ...currentStatus,
    currentAppVersion: base.currentAppVersion,
    currentBundleVersion: base.currentBundleVersion,
    otaActive: base.otaActive,
  };
}

export function getActiveIndexHtmlPath(): string {
  // Automatically apply any update downloaded during the previous session
  promotePendingOta();
  const meta = readOtaMeta();
  if (meta) {
    const otaIndex = path.join(getOtaDir(), 'index.html');
    if (fs.existsSync(otaIndex)) return otaIndex;
  }
  return path.join(__dirname, '..', 'dist', 'index.html');
}

/**
 * Pure Node.js ZIP extractor using built-in zlib (supports Store=0 and Deflate=8).
 * Strictly protects against Zip-Slip path traversal.
 */
function extractZipSafe(zipBuf: Buffer, destDir: string): void {
  const resolvedDest = path.resolve(destDir);
  fs.mkdirSync(resolvedDest, { recursive: true });

  // Locate End of Central Directory (EOCD) signature 0x06054b50
  let eocdOffset = -1;
  const minOffset = Math.max(0, zipBuf.length - 65557);
  for (let i = zipBuf.length - 22; i >= minOffset; i--) {
    if (zipBuf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) throw new Error('Archive ZIP invalide (EOCD introuvable)');

  const cdCount = zipBuf.readUInt16LE(eocdOffset + 10);
  const cdOffset = zipBuf.readUInt32LE(eocdOffset + 16);

  let ptr = cdOffset;
  for (let i = 0; i < cdCount; i++) {
    if (zipBuf.readUInt32LE(ptr) !== 0x02014b50) {
      throw new Error('En-tête Central Directory invalide');
    }
    const method = zipBuf.readUInt16LE(ptr + 10);
    const compSize = zipBuf.readUInt32LE(ptr + 20);
    const nameLen = zipBuf.readUInt16LE(ptr + 28);
    const extraLen = zipBuf.readUInt16LE(ptr + 30);
    const commentLen = zipBuf.readUInt16LE(ptr + 32);
    const localOffset = zipBuf.readUInt32LE(ptr + 42);
    const entryName = zipBuf.toString('utf-8', ptr + 46, ptr + 46 + nameLen).replace(/\\/g, '/');
    ptr += 46 + nameLen + extraLen + commentLen;

    if (!entryName || entryName.endsWith('/')) continue;

    // Zip-Slip protection
    const targetPath = path.resolve(resolvedDest, entryName);
    if (!targetPath.startsWith(resolvedDest + path.sep)) {
      throw new Error(`Chemin ZIP non autorisé : ${entryName}`);
    }

    if (zipBuf.readUInt32LE(localOffset) !== 0x04034b50) {
      throw new Error('En-tête local ZIP invalide');
    }
    const localNameLen = zipBuf.readUInt16LE(localOffset + 26);
    const localExtraLen = zipBuf.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    const compressed = zipBuf.subarray(dataStart, dataStart + compSize);

    let fileData: Buffer;
    if (method === 0) {
      fileData = compressed;
    } else if (method === 8) {
      fileData = zlib.inflateRawSync(compressed);
    } else {
      throw new Error(`Méthode de compression ZIP non supportée: ${method}`);
    }

    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    fs.writeFileSync(targetPath, fileData);
  }
}

function getSemverCore(ver: string): string {
  return ver.replace(/^v/, '').split('+')[0].split('-')[0].trim();
}

function compareSemver(a: string, b: string): number {
  const pa = getSemverCore(a).split('.').map((n) => parseInt(n, 10) || 0);
  const pb = getSemverCore(b).split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
  }
  return 0;
}

function initNativeElectronUpdater(): void {
  if (nativeUpdaterInitialized || !app.isPackaged) return;
  nativeUpdaterInitialized = true;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { autoUpdater } = require('electron-updater');
    autoUpdater.autoDownload = true;
    autoUpdater.autoInstallOnAppQuit = true;

    autoUpdater.on('update-available', (info: { version?: string }) => {
      emitStatus({
        state: 'downloading',
        kind: 'native',
        availableVersion: info.version ? `v${info.version}` : 'Nouvelle version',
        notes: 'Téléchargement de la mise à jour Windows…',
        progress: 5,
      });
    });

    autoUpdater.on('download-progress', (p: { percent?: number }) => {
      emitStatus({
        state: 'downloading',
        kind: 'native',
        progress: Math.round(p.percent || 0),
      });
    });

    autoUpdater.on('update-downloaded', (info: { version?: string }) => {
      pendingKind = 'native';
      emitStatus({
        state: 'ready',
        kind: 'native',
        availableVersion: info.version ? `v${info.version}` : 'Nouvelle version',
        notes: 'Mise à jour complète Windows prête (redémarrage requis).',
        progress: 100,
      });
    });
  } catch {
    // Ignore if updater unavailable in dev/unpacked mode
  }
}

export async function checkForUpdates(silent = false): Promise<UpdateStatus> {
  if (checkInFlight) return currentStatus;
  checkInFlight = true;

  try {
    if (!silent) {
      emitStatus({ state: 'checking', error: undefined, progress: undefined });
    }

    // 1. Check OTA Live Web Bundle (instant UI/feature updates on every push to main!)
    const manifestRes = await fetch(`${OTA_MANIFEST_URL}?t=${Date.now()}`, {
      signal: AbortSignal.timeout(10000),
      headers: { 'User-Agent': 'GOATEX-MUSIC-Updater' },
    });

    if (manifestRes.ok) {
      const manifest = (await manifestRes.json()) as OtaManifest;
      const activeMeta = readOtaMeta();
      const pendingMeta = readPendingOtaMeta();
      const installedBundle = activeMeta?.bundleVersion || '';

      const minOk =
        !manifest.minAppVersion || compareSemver(app.getVersion(), manifest.minAppVersion) >= 0;
      const notDowngrade =
        !manifest.bundleVersion || compareSemver(manifest.bundleVersion, app.getVersion()) >= 0;

      if (minOk && notDowngrade && pendingMeta && pendingMeta.bundleVersion === manifest.bundleVersion) {
        pendingKind = 'ota';
        return emitStatus({
          state: 'ready',
          kind: 'ota',
          availableVersion: pendingMeta.bundleVersion,
          notes: pendingMeta.notes || manifest.notes || 'Mise à jour prête à appliquer instantanément.',
          progress: 100,
        });
      }

      if (
        minOk &&
        notDowngrade &&
        manifest.bundleVersion &&
        manifest.downloadUrl &&
        isAllowedOtaUrl(manifest.downloadUrl) &&
        manifest.sha256 &&
        manifest.bundleVersion !== installedBundle
      ) {
        emitStatus({
          state: 'downloading',
          kind: 'ota',
          availableVersion: manifest.bundleVersion,
          notes: manifest.notes || 'Nouvelle mise à jour de l’interface GOATEX MUSIC.',
          progress: 10,
        });

        const zipRes = await fetch(manifest.downloadUrl, {
          signal: AbortSignal.timeout(45000),
          headers: { 'User-Agent': 'GOATEX-MUSIC-Updater' },
        });
        if (!zipRes.ok) throw new Error(`Téléchargement OTA échoué (${zipRes.status})`);

        const total = Number(zipRes.headers.get('content-length') || 0);
        const reader = zipRes.body?.getReader();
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
                emitStatus({
                  state: 'downloading',
                  kind: 'ota',
                  progress: Math.min(88, 10 + Math.round((received / total) * 78)),
                });
              }
            }
          }
        }
        const zipBuf = Buffer.concat(chunks);

        // Verify SHA-256 cryptographic integrity before touching local files
        const actualHash = crypto.createHash('sha256').update(zipBuf).digest('hex').toLowerCase();
        if (actualHash !== manifest.sha256.toLowerCase()) {
          throw new Error('Vérification SHA-256 de la mise à jour échouée.');
        }

        const stagingDir = path.join(app.getPath('userData'), 'ota-www-staging');
        const pendingDir = getOtaPendingDir();
        fs.rmSync(stagingDir, { recursive: true, force: true });
        extractZipSafe(zipBuf, stagingDir);

        if (!fs.existsSync(path.join(stagingDir, 'index.html'))) {
          fs.rmSync(stagingDir, { recursive: true, force: true });
          throw new Error('Archive OTA incomplète (index.html manquant).');
        }

        // Stage into ota-pending without disturbing the currently running UI
        fs.rmSync(pendingDir, { recursive: true, force: true });
        fs.renameSync(stagingDir, pendingDir);

        const newMeta: OtaLocalMeta = {
          bundleVersion: manifest.bundleVersion,
          appVersion: app.getVersion(),
          installedAt: Date.now(),
          notes: manifest.notes,
        };
        fs.writeFileSync(getOtaPendingMetaPath(), JSON.stringify(newMeta, null, 2), 'utf-8');

        pendingKind = 'ota';
        return emitStatus({
          state: 'ready',
          kind: 'ota',
          availableVersion: manifest.bundleVersion,
          notes: manifest.notes || 'Mise à jour prête à appliquer instantanément.',
          progress: 100,
        });
      }
    }

    // 2. Also trigger native electron-updater check for full Windows binary releases (v2.1+)
    if (app.isPackaged) {
      initNativeElectronUpdater();
      try {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const { autoUpdater } = require('electron-updater');
        await autoUpdater.checkForUpdates();
      } catch {
        // Ignore if no native release published yet
      }
    }

    if (pendingKind) return currentStatus;
    return emitStatus({ state: silent ? 'idle' : 'up-to-date', error: undefined });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const isNetwork = /fetch|network|ENOTFOUND|ECONN|timeout|abort/i.test(msg);
    if (pendingKind) return currentStatus;
    if (silent) {
      return emitStatus({ state: 'idle' });
    }
    return emitStatus({
      state: isNetwork ? 'offline' : 'error',
      error: isNetwork ? 'Aucune connexion Internet — GOATEX MUSIC reste 100 % hors ligne.' : msg,
    });
  } finally {
    checkInFlight = false;
  }
}

export function applyUpdate(mainWindow: BrowserWindow | null): void {
  if (pendingKind === 'native' && app.isPackaged) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { autoUpdater } = require('electron-updater');
      autoUpdater.quitAndInstall(false, true);
      return;
    } catch {
      // Fallback to reload
    }
  }
  promotePendingOta();
  pendingKind = null;
  emitStatus({ state: 'up-to-date', availableVersion: undefined, progress: undefined });
  if (mainWindow && !mainWindow.isDestroyed()) {
    void mainWindow.loadFile(getActiveIndexHtmlPath());
  }
}

export function rollbackOta(mainWindow: BrowserWindow | null): void {
  clearAllOtaFiles();
  pendingKind = null;
  emitStatus({ state: 'idle', availableVersion: undefined, notes: undefined, progress: undefined });
  if (mainWindow && !mainWindow.isDestroyed()) {
    void mainWindow.loadFile(getActiveIndexHtmlPath());
  }
}
