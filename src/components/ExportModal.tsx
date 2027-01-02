import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { CheckCircle2, FolderOpen, Loader2, Play, Scissors, X } from 'lucide-react';
import { getPlatform, isAndroidApp } from '../platform/bridge';
import { useStudioStore } from '../store/useStudioStore';
import type { ExportAudioOptions, Track } from '../types/audio';
import { clamp, formatDurationShort, formatFileSize, formatTime, parseTimecode } from '../utils/time';
import { DualRangeSlider } from './DualRangeSlider';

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
  const [artistName, setArtistName] = useState('');
  const [cutStart, setCutStart] = useState(0);
  const [cutEnd, setCutEnd] = useState(30);
  const [cutStartText, setCutStartText] = useState('0:00');
  const [cutEndText, setCutEndText] = useState('0:30');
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
    const maxDur = track.duration > 0 ? track.duration : 30;
    const hasLoop = loop.end > loop.start + 0.2;
    const initialStart = hasLoop ? clamp(loop.start, 0, Math.max(0, maxDur - 0.5)) : 0;
    const initialEnd = hasLoop
      ? clamp(loop.end, initialStart + 0.5, maxDur)
      : maxDur;
    setCutStart(initialStart);
    setCutEnd(initialEnd);
    setCutStartText(formatTime(initialStart));
    setCutEndText(formatTime(initialEnd));
    setFileName(
      `${track.title} [${formatTime(initialStart).replace(':', '-')} a ${formatTime(initialEnd).replace(':', '-')}]`
    );
    setArtistName(track.artist || '');
    setFormat(track.isVideo ? 'mp4' : android ? 'wav' : 'mp3');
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

  const clipDuration = Math.max(0.1, cutEnd - cutStart);

  const updateCutRange = (nextS: number, nextE: number) => {
    if (!track) return;
    const maxDur = track.duration > 0 ? track.duration : 36000;
    const safeS = clamp(nextS, 0, Math.max(0, maxDur - 0.5));
    const safeE = clamp(nextE, safeS + 0.5, maxDur);
    setCutStart(safeS);
    setCutEnd(safeE);
    setCutStartText(formatTime(safeS));
    setCutEndText(formatTime(safeE));
  };

  const commitStartText = () => {
    const p = parseTimecode(cutStartText);
    if (p === null) {
      setCutStartText(formatTime(cutStart));
      return;
    }
    updateCutRange(p, Math.max(p + 0.5, cutEnd));
  };

  const commitEndText = () => {
    const p = parseTimecode(cutEndText);
    if (p === null) {
      setCutEndText(formatTime(cutEnd));
      return;
    }
    updateCutRange(cutStart, Math.max(cutStart + 0.5, p));
  };

  const handleExport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!track) return;
    setExporting(true);
    setErrorMsg(null);
    setProgress(5);

    const res = await getPlatform().exportAudioClip({
      sourcePath: track.filePath,
      outputDir: clipsExportDir,
      fileName: fileName.trim() || `${track.title}-extrait`,
      artist: artistName.trim() || track.artist || undefined,
      format,
      start: cutStart,
      end: cutEnd,
      fadeInSec: format === 'mp4' ? 0 : fadeInSec,
      fadeOutSec: format === 'mp4' ? 0 : fadeOutSec,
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
        title: format === 'mp4' ? 'Extrait vidéo sauvegardé' : 'Extrait découpé et sauvegardé',
        detail: `${fileName}.${format} ajouté à tes Clips.`,
        tone: 'success',
      });
    } else {
      setErrorMsg(res.error || 'Impossible de découper cet extrait.');
    }
  };

  const formatChoices: { id: ExportAudioOptions['format']; label: string; sub: string }[] = android
    ? [
        ...(track?.isVideo
          ? [{ id: 'mp4' as const, label: 'Vidéo MP4', sub: 'Image + Son' }]
          : []),
        { id: 'wav' as const, label: 'Audio WAV', sub: 'Qualité maximale' },
      ]
    : [
        ...(track?.isVideo
          ? [{ id: 'mp4' as const, label: 'MP4', sub: 'Vidéo' }]
          : []),
        { id: 'mp3' as const, label: 'MP3', sub: 'Standard' },
        { id: 'wav' as const, label: 'WAV', sub: 'Optimal' },
        { id: 'flac' as const, label: 'FLAC', sub: 'Fidèle' },
        { id: 'ogg' as const, label: 'OGG', sub: 'Souple' },
        { id: 'm4a' as const, label: 'M4A', sub: 'Léger' },
      ];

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
                  {track.isVideo ? 'Couper & Enregistrer un Extrait Vidéo / Audio' : 'Couper & Enregistrer un Extrait'}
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
              <div className="gx-well rounded-2xl p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-[10px] font-mono-studio uppercase text-[var(--text-muted)]">
                      Passage choisi
                    </div>
                    <div className="font-mono-studio text-xs font-semibold text-[var(--accent)] mt-0.5">
                      {formatTime(cutStart, true)} → {formatTime(cutEnd, true)} ({formatDurationShort(clipDuration)})
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => seek(cutStart)}
                    className="cursor-pointer gx-btn flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium"
                  >
                    <Play className="w-3 h-3 text-[var(--accent)]" fill="currentColor" aria-hidden="true" />
                    <span>Écouter début</span>
                  </button>
                </div>

                {track.duration > 1 && (
                  <DualRangeSlider
                    min={0}
                    max={Math.max(1, Number(track.duration.toFixed(1)))}
                    start={cutStart}
                    end={cutEnd}
                    step={0.5}
                    minGap={0.5}
                    onChange={(nextS, nextE) => updateCutRange(nextS, nextE)}
                    formatLabel={(v) => formatTime(v)}
                  />
                )}

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label htmlFor="clip-cut-start" className="block text-[10px] font-mono-studio uppercase text-[var(--text-muted)] mb-1">
                      Début
                    </label>
                    <input
                      id="clip-cut-start"
                      type="text"
                      value={cutStartText}
                      onChange={(e) => setCutStartText(e.target.value)}
                      onBlur={commitStartText}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          commitStartText();
                        }
                      }}
                      className="w-full px-3 py-1.5 rounded-xl font-mono-studio text-xs bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="clip-cut-end" className="block text-[10px] font-mono-studio uppercase text-[var(--text-muted)] mb-1">
                      Fin
                    </label>
                    <input
                      id="clip-cut-end"
                      type="text"
                      value={cutEndText}
                      onChange={(e) => setCutEndText(e.target.value)}
                      onBlur={commitEndText}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          commitEndText();
                        }
                      }}
                      className="w-full px-3 py-1.5 rounded-xl font-mono-studio text-xs bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
                  <label htmlFor="clip-artist" className="block text-xs font-medium text-[var(--text-secondary)]">
                    Nom de l’auteur
                  </label>
                  <input
                    id="clip-artist"
                    type="text"
                    value={artistName}
                    onChange={(e) => setArtistName(e.target.value)}
                    placeholder={track.artist || 'Nom de l’auteur'}
                    className="w-full px-3.5 py-2 text-xs rounded-xl bg-[var(--bg-well)] border border-[var(--border-subtle)] text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-[var(--text-secondary)]">
                  Format d’enregistrement
                </span>
                <div
                  className="grid gap-1.5"
                  style={{ gridTemplateColumns: `repeat(${formatChoices.length}, minmax(0, 1fr))` }}
                >
                  {formatChoices.map((f) => (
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

              {format !== 'mp4' && (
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
              )}

              <label className="flex items-center justify-between p-3 rounded-2xl gx-well cursor-pointer">
                <div>
                  <div className="text-xs font-medium text-[var(--text-primary)]">
                    Appliquer la vitesse actuelle ({speed.toFixed(2)}x) au fichier
                  </div>
                  <div className="text-[10px] text-[var(--text-muted)]">
                    {preservesPitch ? 'Voix naturelle conservée' : 'Vitesse et hauteur liées'}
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
                      Découpage en cours…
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
                    <span>
                      Extrait sauvegardé
                      {doneTrack?.fileSize ? ` (${formatFileSize(doneTrack.fileSize)})` : ''} !
                    </span>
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
