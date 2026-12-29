import { contextBridge, ipcRenderer, webUtils } from 'electron';
import type { ExportAudioOptions, GoatexAPI, InterfaceMode, PersistedData } from '../src/types/audio';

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
};

contextBridge.exposeInMainWorld('goatex', api);
contextBridge.exposeInMainWorld('sonicforge', api);
