import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { CheckCircle2, FolderOpen, Loader2, Play, Scissors, X } from 'lucide-react';
import { getPlatform, isAndroidApp } from '../platform/bridge';
import { useStudioStore } from '../store/useStudioStore';
import type { ExportAudioOptions, Track } from '../types/audio';
import { formatDurationShort, formatTime } from '../utils/time';

export const ExportModal: React.FC = () => {
  const open = useStudioStore((s) => s.exportModalOpen);
  const setOpen = useStudioStore((s) => s.setExportModalOpen);
  const tracks = useStudioStore((s) => s.tracks);
  const currentTrackId = useStudioStore((s) => s.currentTrackId);
  const loop = useStudioStore((s) => s.loop);
  const speed = useStudioStore((s) => s.speed);
  const preservesPitch = useStudioStore((s) => s.preservesPitch);
  const clipsExportDir = useStudioStore((s) => s.clipsExportDir);
  const chooseExportDir = useStudioStore((s) => s.chooseExportDir);
  const addExportedTrack = useStudioStore((s) => s.addExportedTrack);
  const playTrack = useStudioStore((s) => s.playTrack);
  const seek = useStudioStore((s) => s.seek);
  const addToast = useStudioStore((s) => s.addToast);

  const track = useMemo(
    () => tracks.find((t) => t.id === currentTrackId) || null,
    [tracks, currentTrackId]
  );

  const android = isAndroidApp();
  const [fileName, setFileName] = useState('');
  const [format, setFormat] = useState<ExportAudioOptions['format']>(android ? 'wav' : 'mp3');
  const [fadeInSec, setFadeInSec] = useState(0);
  const [fadeOutSec, setFadeOutSec] = useState(0);
  const [bakeSpeed, setBakeSpeed] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [doneTrack, setDoneTrack] = useState<Track | null>(null);
  const [donePath, setDonePath] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !track) return;
    setFileName(
      `${track.title} [${formatTime(loop.start).replace(':', '-')} a ${formatTime(loop.end).replace(':', '-')}]`
    );
    if (android) setFormat('wav');
    setBakeSpeed(Math.abs(speed - 1.0) > 0.01);
    setExporting(false);
    setProgress(0);
    setDoneTrack(null);
    setDonePath(null);
    setErrorMsg(null);
  }, [open, track, loop.start, loop.end, speed, android]);

  useEffect(() => {
    if (!open) return;
    return getPlatform().onExportProgress((pct) => setProgress(pct));
  }, [open]);

  const clipDuration = Math.max(0.1, loop.end - loop.start);

  const handleExport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!track) return;
    setExporting(true);
    setErrorMsg(null);
    setProgress(5);

    const res = await getPlatform().exportAudioClip({
      sourcePath: track.filePath,
      outputDir: clipsExportDir,
      fileName: fileName.trim() || `${track.title}-clip`,
      format,
      start: loop.start,
      end: loop.end,
      fadeInSec,
      fadeOutSec,
      bakeSpeed,
      speed,
      preservesPitch,
    });

    setExporting(false);
    if (res.success && res.outputPath) {
      setDonePath(res.outputPath);
      if (res.track) {
        addExportedTrack(res.track);
        setDoneTrack(res.track);
      }
      addToast({
        title: 'Extrait découpé et sauvegardé',
        detail: `${fileName}.${format} ajouté à tes Clips.`,
        tone: 'success',
      });
    } else {
      setErrorMsg(res.error || 'Erreur lors de l’exportation audio.');
    }
  };

  return (
    <AnimatePresence>
      {open && track && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="export-modal-title"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="gx-elevated rounded-3xl w-full max-w-lg overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Scissors className="w-4 h-4 text-[var(--accent)]" aria-hidden="true" />
                <h2
                  id="export-modal-title"
                  className="font-display font-bold text-sm text-[var(--text-primary)]"
                >
                  Couper &amp; Exporter l’Extrait Audio
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Fermer"
                className="cursor-pointer p-1.5 rounded-full text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleExport} className="p-5 space-y-4">
              <div className="gx-well rounded-2xl p-3.5 flex items-center justify-between">
                <div>
                  <div className="text-[10px] font-mono-studio uppercase text-[var(--text-muted)]">
                    Segment sélectionné
                  </div>
                  <div className="font-mono-studio text-xs font-semibold text-[var(--accent)] mt-0.5">
                    {formatTime(loop.start, true)} → {formatTime(loop.end, true)} ({formatDurationShort(clipDuration)})
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => seek(loop.start)}
                  className="cursor-pointer gx-btn flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium"
                >
                  <Play className="w-3 h-3 text-[var(--accent)]" fill="currentColor" aria-hidden="true" />
                  <span>Écouter A</span>
                </button>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="clip-filename" className="block text-xs font-medium text-[var(--text-secondary)]">
                  Nom du fichier coupé
                </label>
                <input
                  id="clip-filename"
                  type="text"
                  value={fileName}
                  onChange={(e) => setFileName(e.target.value)}
                  className="w-full px-3.5 py-2 text-xs rounded-xl bg-[var(--bg-well)] border border-[var(--border-subtle)] text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-[var(--text-secondary)]">
                  {android ? 'Format (WAV Lossless hors ligne sur Android)' : 'Format'}
                </span>
                <div className={android ? 'grid grid-cols-1 gap-1.5' : 'grid grid-cols-5 gap-1.5'}>
                  {(android
                    ? [{ id: 'wav' as const, label: 'WAV Lossless', sub: '16-bit PCM Studio • Music/GOATEX Clips' }]
                    : [
                        { id: 'mp3' as const, label: 'MP3', sub: '320k' },
                        { id: 'wav' as const, label: 'WAV', sub: 'Lossless' },
                        { id: 'flac' as const, label: 'FLAC', sub: 'Lossless' },
                        { id: 'ogg' as const, label: 'OGG', sub: 'Vorbis' },
                        { id: 'm4a' as const, label: 'M4A', sub: 'AAC' },
                      ]
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setFormat(f.id)}
                      className={`cursor-pointer py-2 px-1 rounded-xl border text-center transition-colors ${
                        format === f.id
                          ? 'bg-[var(--accent)] text-white border-[var(--accent)]'
                          : 'gx-well text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <div className="font-mono-studio text-xs font-bold">{f.label}</div>
                      <div className={`text-[9px] ${format === f.id ? 'text-white/80' : 'text-[var(--text-muted)]'}`}>
                        {f.sub}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-[var(--text-secondary)]">Fondu entrée</span>
                    <span className="font-mono-studio text-[var(--accent)]">{fadeInSec.toFixed(1)}s</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={4}
                    step={0.1}
                    value={fadeInSec}
                    onChange={(e) => setFadeInSec(Number(e.target.value))}
                    className="gx-slider w-full"
                  />
                </div>
                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-[var(--text-secondary)]">Fondu sortie</span>
                    <span className="font-mono-studio text-[var(--accent)]">{fadeOutSec.toFixed(1)}s</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={4}
                    step={0.1}
                    value={fadeOutSec}
                    onChange={(e) => setFadeOutSec(Number(e.target.value))}
                    className="gx-slider w-full"
                  />
                </div>
              </div>

              <label className="flex items-center justify-between p-3 rounded-2xl gx-well cursor-pointer">
                <div>
                  <div className="text-xs font-medium text-[var(--text-primary)]">
                    Graver la vitesse actuelle ({speed.toFixed(2)}x) dans l’export
                  </div>
                  <div className="text-[10px] text-[var(--text-muted)]">
                    {preservesPitch ? 'Voix naturelle conservée' : 'Vitesse + pitch liés'}
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={bakeSpeed}
                  onChange={(e) => setBakeSpeed(e.target.checked)}
                  className="accent-[var(--accent)] w-4 h-4"
                />
              </label>

              <div className="flex items-center gap-2">
                <div className="flex-1 min-w-0 px-3 py-2 rounded-xl gx-well">
                  <div className="text-[9px] font-mono-studio uppercase text-[var(--text-muted)]">
                    Dossier de destination
                  </div>
                  <div className="font-mono-studio text-[11px] text-[var(--text-secondary)] truncate">
                    {clipsExportDir}
                  </div>
                </div>
                {!android && (
                  <button
                    type="button"
                    onClick={() => void chooseExportDir()}
                    className="cursor-pointer gx-btn px-3.5 py-2.5 rounded-xl text-xs font-medium flex items-center gap-1.5 shrink-0"
                  >
                    <FolderOpen className="w-3.5 h-3.5 text-[var(--accent)]" aria-hidden="true" />
                    <span>Changer</span>
                  </button>
                )}
              </div>

              {exporting && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-1.5 text-[var(--accent)]">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      Découpage FFmpeg hors ligne…
                    </span>
                    <span className="font-mono-studio text-[var(--accent)]">{progress}%</span>
                  </div>
                  <div className="h-1.5 w-full rounded-full gx-well overflow-hidden">
                    <div
                      className="h-full bg-[var(--accent)] transition-all duration-150"
                      style={{ width: `${progress}%` }}
                    />
                  </div>
                </div>
              )}

              {errorMsg && (
                <div className="p-3 rounded-xl bg-[var(--crimson)]/10 border border-[var(--crimson)]/35 text-xs text-[var(--crimson)]">
                  {errorMsg}
                </div>
              )}

              {donePath && (
                <div className="p-3 rounded-2xl bg-[var(--emerald)]/12 border border-[var(--emerald)]/35 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-medium text-[var(--emerald)]">
                    <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Clip sauvegardé dans tes Clips !</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {doneTrack && (
                      <button
                        type="button"
                        onClick={() => {
                          void playTrack(doneTrack.id);
                          setOpen(false);
                        }}
                        className="cursor-pointer px-3 py-1 rounded-full text-[11px] font-semibold bg-[var(--emerald)] text-white"
                      >
                        Écouter
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void getPlatform().revealInFolder(donePath)}
                      className="cursor-pointer gx-btn px-3 py-1 rounded-full text-[11px]"
                    >
                      Dossier
                    </button>
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-[var(--border-subtle)]">
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="cursor-pointer gx-btn px-4 py-2 rounded-full text-xs"
                >
                  Fermer
                </button>
                <button
                  type="submit"
                  disabled={exporting}
                  className="cursor-pointer disabled:opacity-40 gx-btn-primary flex items-center gap-1.5 px-5 py-2 rounded-full text-xs font-semibold"
                >
                  <Scissors className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{exporting ? 'Exportation…' : 'Couper & Enregistrer'}</span>
                </button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
