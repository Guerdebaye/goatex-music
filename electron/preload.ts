import { contextBridge, ipcRenderer, webUtils } from 'electron';
import type {
  DownloadMediaOptions,
  ExportAudioOptions,
  GoatexAPI,
  InterfaceMode,
  PersistedData,
} from '../src/types/audio';

const api: GoatexAPI = {
  loadData: () => ipcRenderer.invoke('load-data'),
  saveData: (data: PersistedData) => ipcRenderer.invoke('save-data', data),
  importFiles: () => ipcRenderer.invoke('import-files'),
  importFolder: () => ipcRenderer.invoke('import-folder'),
  importPaths: (paths: string[]) => ipcRenderer.invoke('import-paths', paths),
  chooseExportDir: () => ipcRenderer.invoke('choose-export-dir'),
  getDefaultExportDir: () => ipcRenderer.invoke('get-default-export-dir'),
  getPlayableUrl: (filePath: string, needsTranscode?: boolean) =>
    ipcRenderer.invoke('get-playable-url', filePath, needsTranscode),
  extractWaveformPeaks: (filePath: string, buckets?: number) =>
    ipcRenderer.invoke('extract-waveform', filePath, buckets),
  getTrackLyrics: (filePath: string) => ipcRenderer.invoke('get-track-lyrics', filePath),
  exportAudioClip: (options: ExportAudioOptions) => ipcRenderer.invoke('export-audio-clip', options),
  revealInFolder: (filePath: string) => ipcRenderer.invoke('reveal-in-folder', filePath),
  setWindowMode: (mode: InterfaceMode) => ipcRenderer.invoke('set-window-mode', mode),
  windowMinimize: () => ipcRenderer.send('window-minimize'),
  windowToggleMaximize: () => ipcRenderer.send('window-toggle-maximize'),
  windowClose: () => ipcRenderer.send('window-close'),
  onGlobalCapture: (callback: () => void) => {
    const handler = () => callback();
    ipcRenderer.on('global-capture', handler);
    return () => ipcRenderer.removeListener('global-capture', handler);
  },
  onGlobalPlayPause: (callback: () => void) => {
    const handler = () => callback();
    ipcRenderer.on('global-play-pause', handler);
    return () => ipcRenderer.removeListener('global-play-pause', handler);
  },
  onGlobalNextTrack: (callback: () => void) => {
    const handler = () => callback();
    ipcRenderer.on('global-next-track', handler);
    return () => ipcRenderer.removeListener('global-next-track', handler);
  },
  onGlobalPrevTrack: (callback: () => void) => {
    const handler = () => callback();
    ipcRenderer.on('global-prev-track', handler);
    return () => ipcRenderer.removeListener('global-prev-track', handler);
  },
  onExportProgress: (callback: (percent: number) => void) => {
    const handler = (_ev: Electron.IpcRendererEvent, percent: number) => callback(percent);
    ipcRenderer.on('export-progress', handler);
    return () => ipcRenderer.removeListener('export-progress', handler);
  },
  getPathForFile: (file: File) => {
    try {
      return webUtils.getPathForFile(file);
    } catch {
      return '';
    }
  },
  getUpdateStatus: () => ipcRenderer.invoke('get-update-status'),
  checkForUpdates: (silent?: boolean) => ipcRenderer.invoke('check-for-updates', silent),
  applyUpdate: () => ipcRenderer.invoke('apply-update'),
  rollbackOta: () => ipcRenderer.invoke('rollback-ota'),
  onUpdateStatus: (callback) => {
    const handler = (_ev: Electron.IpcRendererEvent, status: import('../src/types/audio').UpdateStatus) =>
      callback(status);
    ipcRenderer.on('update-status', handler);
    return () => ipcRenderer.removeListener('update-status', handler);
  },
  getDownloaderStatus: () => ipcRenderer.invoke('downloader-status'),
  ensureDownloaderEngine: () => ipcRenderer.invoke('downloader-ensure-engine'),
  updateDownloaderEngine: () => ipcRenderer.invoke('downloader-update-engine'),
  chooseDownloadDir: () => ipcRenderer.invoke('downloader-choose-dir'),
  inspectMediaUrl: (url: string) => ipcRenderer.invoke('downloader-inspect', url),
  startMediaDownload: (options: DownloadMediaOptions) => ipcRenderer.invoke('downloader-start', options),
  cancelMediaDownload: (jobId: string) => ipcRenderer.invoke('downloader-cancel', jobId),
  onDownloadProgress: (callback) => {
    const handler = (
      _ev: Electron.IpcRendererEvent,
      ev: import('../src/types/audio').DownloadProgressEvent
    ) => callback(ev);
    ipcRenderer.on('download-progress', handler);
    return () => ipcRenderer.removeListener('download-progress', handler);
  },
  onDownloaderStatus: (callback) => {
    const handler = (
      _ev: Electron.IpcRendererEvent,
      st: import('../src/types/audio').DownloaderStatus
    ) => callback(st);
    ipcRenderer.on('downloader-status-event', handler);
    return () => ipcRenderer.removeListener('downloader-status-event', handler);
  },
  onDownloadNotificationClick: (callback) => {
    const handler = (
      _ev: Electron.IpcRendererEvent,
      payload: import('../src/types/audio').DownloadNotificationPayload
    ) => callback(payload);
    ipcRenderer.on('download-notification-click', handler);
    return () => ipcRenderer.removeListener('download-notification-click', handler);
  },
};

contextBridge.exposeInMainWorld('goatex', api);
contextBridge.exposeInMainWorld('sonicforge', api);
