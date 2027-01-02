import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ClipboardPaste,
  Clock,
  Download,
  Film,
  FolderOpen,
  History,
  Link2,
  Loader2,
  Music2,
  Pencil,
  Play,
  RotateCcw,
  Scissors,
  Search,
  Sparkles,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { getPlatform, isAndroidApp } from '../platform/bridge';
import { useStudioStore } from '../store/useStudioStore';
import type { DownloadAudioFormat } from '../types/audio';
import { clamp, formatFileSize, formatTime, parseTimecode } from '../utils/time';
import { ArtworkCover } from './ArtworkCover';
import { DualRangeSlider } from './DualRangeSlider';
import { GoatexFox } from './GoatexFox';

type HistoryFilter = 'all' | 'active' | 'video' | 'audio';

function formatHistoryDate(ts?: number): string {
  if (!ts) return '';
  try {
    return new Intl.DateTimeFormat('fr-FR', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ts));
  } catch {
    return '';
  }
}

export const DownloadView: React.FC = () => {
  const tracks = useStudioStore((s) => s.tracks);
  const status = useStudioStore((s) => s.downloaderStatus);
  const urlInput = useStudioStore((s) => s.downloadUrlInput);
  const inspecting = useStudioStore((s) => s.downloadInspecting);
  const inspectResult = useStudioStore((s) => s.downloadInspectResult);
  const customTitle = useStudioStore((s) => s.downloadCustomTitle);
  const customArtist = useStudioStore((s) => s.downloadCustomArtist);
  const trimEnabled = useStudioStore((s) => s.downloadTrimEnabled);
  const trimStartSec = useStudioStore((s) => s.downloadTrimStartSec);
  const trimEndSec = useStudioStore((s) => s.downloadTrimEndSec);
  const mode = useStudioStore((s) => s.downloadMode);
  const videoQuality = useStudioStore((s) => s.downloadVideoQuality);
  const audioFormat = useStudioStore((s) => s.downloadAudioFormat);
  const customDir = useStudioStore((s) => s.downloadDir);
  const history = useStudioStore((s) => s.downloadHistory);
  const highlightedId = useStudioStore((s) => s.highlightedDownloadId);

  const setUrlInput = useStudioStore((s) => s.setDownloadUrlInput);
  const setCustomTitle = useStudioStore((s) => s.setDownloadCustomTitle);
  const resetCustomTitle = useStudioStore((s) => s.resetDownloadCustomTitle);
  const setCustomArtist = useStudioStore((s) => s.setDownloadCustomArtist);
  const resetCustomArtist = useStudioStore((s) => s.resetDownloadCustomArtist);
  const setTrimEnabled = useStudioStore((s) => s.setDownloadTrimEnabled);
  const setTrimRange = useStudioStore((s) => s.setDownloadTrimRange);
  const setMode = useStudioStore((s) => s.setDownloadMode);
  const setVideoQuality = useStudioStore((s) => s.setDownloadVideoQuality);
  const setAudioFormat = useStudioStore((s) => s.setDownloadAudioFormat);
  const chooseDownloadDir = useStudioStore((s) => s.chooseDownloadDir);
  const inspectDownloadUrl = useStudioStore((s) => s.inspectDownloadUrl);
  const startDownload = useStudioStore((s) => s.startDownload);
  const redownloadRecord = useStudioStore((s) => s.redownloadRecord);
  const cancelDownload = useStudioStore((s) => s.cancelDownload);
  const removeDownloadRecord = useStudioStore((s) => s.removeDownloadRecord);
  const clearCompletedDownloads = useStudioStore((s) => s.clearCompletedDownloads);
  const openDownloadedItem = useStudioStore((s) => s.openDownloadedItem);
  const clearHighlightedDownload = useStudioStore((s) => s.clearHighlightedDownload);
  const addToast = useStudioStore((s) => s.addToast);

  const [filter, setFilter] = useState<HistoryFilter>('all');
  const [historyQuery, setHistoryQuery] = useState('');
  const [trimStartInput, setTrimStartInput] = useState('0:00');
  const [trimEndInput, setTrimEndInput] = useState('0:30');
  const highlightRef = useRef<HTMLDivElement | null>(null);
  const android = isAndroidApp();

  const trackMetaMap = useMemo(() => {
    const m = new Map<string, { cover?: string; fileSize?: number }>();
    for (const t of tracks) {
      m.set(t.id, { cover: t.coverDataUrl, fileSize: t.fileSize });
    }
    return m;
  }, [tracks]);

  useEffect(() => {
    setTrimStartInput(formatTime(trimStartSec));
  }, [trimStartSec]);

  useEffect(() => {
    setTrimEndInput(formatTime(trimEndSec));
  }, [trimEndSec]);

  useEffect(() => {
    if (!highlightedId) return;
    setFilter('all');
    const tScroll = setTimeout(() => {
      highlightRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 80);
    const tClear = setTimeout(() => {
      clearHighlightedDownload();
    }, 4500);
    return () => {
      clearTimeout(tScroll);
      clearTimeout(tClear);
    };
  }, [highlightedId, clearHighlightedDownload]);

  const activeCount = useMemo(
    () =>
      history.filter(
        (j) => j.status === 'preparing' || j.status === 'downloading' || j.status === 'processing'
      ).length,
    [history]
  );

  const filteredHistory = useMemo(() => {
    const q = historyQuery.trim().toLowerCase();
    return history.filter((item) => {
      if (filter === 'active') {
        if (item.status !== 'preparing' && item.status !== 'downloading' && item.status !== 'processing') {
          return false;
        }
      } else if (filter === 'video' && item.mode !== 'video') {
        return false;
      } else if (filter === 'audio' && item.mode !== 'audio') {
        return false;
      }
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        (item.uploader || '').toLowerCase().includes(q) ||
        (item.extractor || '').toLowerCase().includes(q) ||
        item.badge.toLowerCase().includes(q)
      );
    });
  }, [history, filter, historyQuery]);

  const handlePaste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text?.trim()) {
        const cleaned = text.trim();
        setUrlInput(cleaned);
        if (!inspecting && /https?:\/\//i.test(cleaned)) {
          void inspectDownloadUrl(cleaned);
        }
      }
    } catch {
      addToast({ title: 'Colle ton lien dans le champ ci-dessous', tone: 'info' });
    }
  };

  const handleAnalyzeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void inspectDownloadUrl();
  };

  const audioFormatChoices: { id: DownloadAudioFormat; label: string }[] = android
    ? [
        { id: 'm4a', label: 'M4A (Rapide)' },
        { id: 'mp3', label: 'MP3 (Si disponible)' },
      ]
    : [
        { id: 'mp3', label: 'MP3 (Standard)' },
        { id: 'm4a', label: 'M4A (Léger)' },
        { id: 'wav', label: 'WAV (Qualité maximale)' },
        { id: 'flac', label: 'FLAC (Haute fidélité)' },
      ];

  const totalInspectDuration =
    inspectResult?.success && typeof inspectResult.duration === 'number' && inspectResult.duration > 0
      ? inspectResult.duration
      : 0;
  const trimDuration = Math.max(1, trimEndSec - trimStartSec);
  const trimFactor =
    trimEnabled && totalInspectDuration > 0
      ? clamp(trimDuration / totalInspectDuration, 0.01, 1)
      : 1;

  const estimateVideoBytes = (qualityId: string): number | undefined => {
    const sizes = inspectResult?.formatSizes;
    if (!sizes) return undefined;
    let base: number | undefined;
    if (qualityId === 'best') {
      const vals = Object.values(sizes).filter((v) => typeof v === 'number' && v > 0);
      if (vals.length > 0) base = Math.max(...vals);
    } else {
      base = sizes[qualityId];
    }
    if (!base || base <= 0) return undefined;
    return Math.round(base * trimFactor);
  };

  const estimateAudioBytes = (fmt: DownloadAudioFormat): number | undefined => {
    const targetDur = trimEnabled ? trimDuration : totalInspectDuration;
    if (fmt === 'wav') {
      return targetDur > 0 ? Math.round(targetDur * 176_400) : undefined;
    }
    if (fmt === 'flac') {
      return targetDur > 0 ? Math.round(targetDur * 95_000) : undefined;
    }
    const base = inspectResult?.audioEstimatedBytes;
    if (base && base > 0) {
      return Math.round(base * trimFactor);
    }
    return targetDur > 0 ? Math.round(targetDur * (fmt === 'mp3' ? 40_000 : 20_000)) : undefined;
  };

  const selectedEstimatedBytes =
    mode === 'video' ? estimateVideoBytes(videoQuality) : estimateAudioBytes(audioFormat);

  const commitStartInput = () => {
    const parsed = parseTimecode(trimStartInput);
    if (parsed === null) {
      setTrimStartInput(formatTime(trimStartSec));
      return;
    }
    const maxAllowed = totalInspectDuration > 0 ? Math.max(0, totalInspectDuration - 1) : 36000;
    const nextStart = clamp(parsed, 0, maxAllowed);
    const nextEnd = trimEndSec <= nextStart + 1 ? Math.min(totalInspectDuration || 36000, nextStart + 10) : trimEndSec;
    setTrimRange(nextStart, nextEnd);
  };

  const commitEndInput = () => {
    const parsed = parseTimecode(trimEndInput);
    if (parsed === null) {
      setTrimEndInput(formatTime(trimEndSec));
      return;
    }
    const ceiling = totalInspectDuration > 0 ? totalInspectDuration : 36000;
    const nextEnd = clamp(parsed, trimStartSec + 1, ceiling);
    setTrimRange(trimStartSec, nextEnd);
  };

  return (
    <div className="h-full overflow-y-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-6 space-y-6 max-w-5xl">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="hidden sm:flex w-12 h-12 items-center justify-center shrink-0">
            <GoatexFox
              expr={activeCount > 0 || inspecting ? 'loading' : 'guiding'}
              trackCursor
              className="w-full h-full drop-shadow-[0_3px_8px_rgba(0,0,0,0.28)]"
            />
          </div>
          <div>
            <div className="flex items-center gap-2 text-[11px] font-mono-studio uppercase tracking-[0.18em] text-[var(--accent)] font-semibold">
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Téléchargeur GOATEX</span>
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[var(--text-primary)] mt-0.5">
              Télécharger Vidéo &amp; Musique
            </h1>
            <p className="text-xs text-[var(--text-secondary)] mt-1">
              YouTube, TikTok, Facebook &amp; liens directs — renomme, choisis un passage précis,
              vidéo ou son seulement, et continue d’écouter pendant le téléchargement.
            </p>
          </div>
        </div>

        {/* Ready Status Pill */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-mono-studio gx-surface">
            <Sparkles className="w-3 h-3 text-[var(--accent)]" aria-hidden="true" />
            <span>
              {status?.updating
                ? `Préparation ${status.progress ?? 0}%…`
                : status?.engineReady
                  ? 'Prêt à télécharger'
                  : 'Prêt au premier lien'}
            </span>
          </span>
        </div>
      </div>

      {/* URL Paste & Analyze Form */}
      <section className="gx-surface rounded-3xl p-4 sm:p-5 lg:p-6 space-y-3">
        <form onSubmit={handleAnalyzeSubmit} className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1 flex items-center">
            <Link2
              className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              inputMode="url"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="Colle un lien YouTube, TikTok, Facebook…"
              aria-label="URL vidéo ou musique à télécharger"
              className="w-full pl-10 pr-24 py-3 rounded-2xl text-sm bg-[var(--bg-well)] border border-[var(--border-subtle)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => void handlePaste()}
              className="cursor-pointer absolute right-2 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-medium bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-[var(--border-subtle)]"
            >
              <ClipboardPaste className="w-3 h-3" aria-hidden="true" />
              <span>Coller</span>
            </button>
          </div>

          <button
            type="submit"
            disabled={!urlInput.trim() || inspecting}
            className="cursor-pointer gx-btn-primary flex items-center justify-center gap-2 px-6 py-3 rounded-2xl text-sm font-semibold disabled:opacity-50 shrink-0"
          >
            {inspecting ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <Search className="w-4 h-4" aria-hidden="true" />
            )}
            <span>{inspecting ? 'Analyse rapide…' : 'Analyser le lien'}</span>
          </button>
        </form>

        {status?.updating && (
          <div className="space-y-1.5 pt-1">
            <div className="flex justify-between text-[11px] font-mono-studio text-[var(--text-secondary)]">
              <span>{status.detail || 'Préparation du téléchargement…'}</span>
              <span>{status.progress ?? 0}%</span>
            </div>
            <div className="h-1.5 rounded-full bg-[var(--bg-well)] overflow-hidden">
              <div
                className="h-full bg-[var(--accent)] transition-all duration-200"
                style={{ width: `${status.progress ?? 10}%` }}
              />
            </div>
          </div>
        )}

        {inspectResult && !inspectResult.success && (
          <div className="rounded-2xl bg-[var(--crimson)]/10 border border-[var(--crimson)]/30 px-4 py-3 text-xs text-[var(--text-primary)]">
            {inspectResult.error}
          </div>
        )}
      </section>

      {/* Media Preview & Mode Choice Card */}
      {inspectResult && inspectResult.success && (
        <section className="gx-elevated rounded-3xl p-4 sm:p-5 lg:p-6 grid grid-cols-1 md:grid-cols-12 gap-5 border border-[var(--accent-border)]">
          {/* Thumbnail & Media Meta */}
          <div className="md:col-span-5 space-y-3">
            <div className="relative aspect-video rounded-2xl overflow-hidden border border-[var(--border-subtle)] bg-black">
              <ArtworkCover
                src={inspectResult.thumbnailDataUrl}
                label={inspectResult.title || 'Média'}
                sizeClass="w-full h-full"
                roundedClass="rounded-2xl"
                className="!border-0"
              />
              {inspectResult.extractor && (
                <span className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-full text-[10px] font-mono-studio uppercase tracking-wider bg-black/75 text-white border border-white/15">
                  {inspectResult.extractor}
                </span>
              )}
              {typeof inspectResult.duration === 'number' && inspectResult.duration > 0 && (
                <span className="absolute bottom-2.5 right-2.5 px-2 py-0.5 rounded-md text-[11px] font-mono-studio bg-black/80 text-white">
                  {formatTime(inspectResult.duration)}
                </span>
              )}
            </div>

            <div>
              <h2 className="font-display text-base font-bold text-[var(--text-primary)] line-clamp-2">
                {inspectResult.title}
              </h2>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5 truncate">
                {inspectResult.uploader}
              </p>
            </div>
          </div>

          {/* Format / Rename / Cut Selector & Download Trigger */}
          <div className="md:col-span-7 flex flex-col justify-between gap-4">
            <div className="space-y-4">
              {/* Custom Filename & Author Inputs */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <label
                      htmlFor="dl-custom-title"
                      className="inline-flex items-center gap-1.5 text-[11px] font-mono-studio uppercase tracking-wider text-[var(--text-muted)]"
                    >
                      <Pencil className="w-3 h-3" aria-hidden="true" />
                      <span>Nom du fichier</span>
                    </label>
                    {customTitle.trim() !== (inspectResult.title || '').trim() && (
                      <button
                        type="button"
                        onClick={resetCustomTitle}
                        className="cursor-pointer inline-flex items-center gap-1 text-[11px] text-[var(--accent)] hover:underline"
                      >
                        <RotateCcw className="w-3 h-3" aria-hidden="true" />
                        <span>Origine</span>
                      </button>
                    )}
                  </div>
                  <input
                    id="dl-custom-title"
                    type="text"
                    value={customTitle}
                    onChange={(e) => setCustomTitle(e.target.value)}
                    placeholder={inspectResult.title || 'Nom du fichier'}
                    className="w-full px-3.5 py-2.5 rounded-2xl text-xs sm:text-sm bg-[var(--bg-well)] border border-[var(--border-subtle)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <label
                      htmlFor="dl-custom-artist"
                      className="inline-flex items-center gap-1.5 text-[11px] font-mono-studio uppercase tracking-wider text-[var(--text-muted)]"
                    >
                      <User className="w-3 h-3" aria-hidden="true" />
                      <span>Nom de l’auteur</span>
                    </label>
                    {customArtist.trim() !== (inspectResult.uploader || '').trim() && (
                      <button
                        type="button"
                        onClick={resetCustomArtist}
                        className="cursor-pointer inline-flex items-center gap-1 text-[11px] text-[var(--accent)] hover:underline"
                      >
                        <RotateCcw className="w-3 h-3" aria-hidden="true" />
                        <span>Origine</span>
                      </button>
                    )}
                  </div>
                  <input
                    id="dl-custom-artist"
                    type="text"
                    value={customArtist}
                    onChange={(e) => setCustomArtist(e.target.value)}
                    placeholder={inspectResult.uploader || 'Nom de l’auteur'}
                    className="w-full px-3.5 py-2.5 rounded-2xl text-xs sm:text-sm bg-[var(--bg-well)] border border-[var(--border-subtle)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>
              </div>

              {/* Video vs Audio Only Toggle */}
              <div>
                <div className="text-[11px] font-mono-studio uppercase tracking-wider text-[var(--text-muted)] mb-2">
                  Que veux-tu télécharger ?
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setMode('video')}
                    className={`cursor-pointer flex items-center justify-center gap-2 px-3 sm:px-4 py-3 rounded-2xl text-xs font-semibold border transition-all ${
                      mode === 'video'
                        ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)]'
                        : 'gx-well border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <Film className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Vidéo + Son</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode('audio')}
                    className={`cursor-pointer flex items-center justify-center gap-2 px-3 sm:px-4 py-3 rounded-2xl text-xs font-semibold border transition-all ${
                      mode === 'audio'
                        ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)]'
                        : 'gx-well border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <Music2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Son seulement</span>
                  </button>
                </div>
              </div>

              {/* Quality or Format Options with Estimated Sizes */}
              {mode === 'video' ? (
                <div>
                  <div className="text-[11px] font-mono-studio uppercase tracking-wider text-[var(--text-muted)] mb-2">
                    Qualité vidéo
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {[
                      { id: 'best', label: 'Meilleure' },
                      ...(inspectResult.videoHeights || [1080, 720, 480, 360]).map((h) => ({
                        id: String(h),
                        label: `${h}p${h >= 2160 ? ' 4K' : h === 1080 ? ' HD' : ''}`,
                      })),
                    ].map((q) => {
                      const est = estimateVideoBytes(q.id);
                      return (
                        <button
                          key={q.id}
                          type="button"
                          onClick={() => setVideoQuality(q.id)}
                          className={`cursor-pointer px-3.5 py-1.5 rounded-full text-xs font-mono-studio border transition-colors ${
                            videoQuality === q.id
                              ? 'bg-[var(--accent)] text-white border-[var(--accent)]'
                              : 'gx-btn'
                          }`}
                        >
                          {q.label}
                          {est ? ` (~${formatFileSize(est)})` : ''}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div>
                  <div className="text-[11px] font-mono-studio uppercase tracking-wider text-[var(--text-muted)] mb-2">
                    Format audio
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {audioFormatChoices.map((fmt) => {
                      const est = estimateAudioBytes(fmt.id);
                      return (
                        <button
                          key={fmt.id}
                          type="button"
                          onClick={() => setAudioFormat(fmt.id)}
                          className={`cursor-pointer px-3.5 py-1.5 rounded-full text-xs font-mono-studio border transition-colors ${
                            audioFormat === fmt.id
                              ? 'bg-[var(--accent)] text-white border-[var(--accent)]'
                              : 'gx-btn'
                          }`}
                        >
                          {fmt.label}
                          {est ? ` (~${formatFileSize(est)})` : ''}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Interval / Target Cut Selector */}
              <div className="gx-well rounded-2xl p-3.5 space-y-3 border border-[var(--border-subtle)]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-mono-studio uppercase tracking-wider text-[var(--text-muted)]">
                    <Scissors className="w-3.5 h-3.5 text-[var(--accent)]" aria-hidden="true" />
                    <span>Passage à télécharger</span>
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setTrimEnabled(false)}
                      className={`cursor-pointer px-3 py-1 rounded-full text-[11px] font-medium border transition-colors ${
                        !trimEnabled
                          ? 'bg-[var(--accent)] text-white border-[var(--accent)]'
                          : 'gx-btn text-[var(--text-secondary)]'
                      }`}
                    >
                      Tout le média
                    </button>
                    <button
                      type="button"
                      onClick={() => setTrimEnabled(true)}
                      className={`cursor-pointer px-3 py-1 rounded-full text-[11px] font-medium border transition-colors ${
                        trimEnabled
                          ? 'bg-[var(--accent)] text-white border-[var(--accent)]'
                          : 'gx-btn text-[var(--text-secondary)]'
                      }`}
                    >
                      Couper un passage
                    </button>
                  </div>
                </div>

                {trimEnabled && (
                  <div className="space-y-2.5 pt-1">
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label
                          htmlFor="dl-trim-start"
                          className="text-[10px] font-mono-studio uppercase tracking-wider text-[var(--text-muted)] block mb-1"
                        >
                          Début
                        </label>
                        <input
                          id="dl-trim-start"
                          type="text"
                          value={trimStartInput}
                          onChange={(e) => setTrimStartInput(e.target.value)}
                          onBlur={commitStartInput}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              commitStartInput();
                            }
                          }}
                          placeholder="0:00"
                          className="w-full px-3 py-1.5 rounded-xl font-mono-studio text-xs bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="dl-trim-end"
                          className="text-[10px] font-mono-studio uppercase tracking-wider text-[var(--text-muted)] block mb-1"
                        >
                          Fin
                        </label>
                        <input
                          id="dl-trim-end"
                          type="text"
                          value={trimEndInput}
                          onChange={(e) => setTrimEndInput(e.target.value)}
                          onBlur={commitEndInput}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              commitEndInput();
                            }
                          }}
                          placeholder="0:30"
                          className="w-full px-3 py-1.5 rounded-xl font-mono-studio text-xs bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                        />
                      </div>
                    </div>

                    {totalInspectDuration > 2 && (
                      <DualRangeSlider
                        min={0}
                        max={Math.max(1, Math.floor(totalInspectDuration))}
                        start={trimStartSec}
                        end={trimEndSec}
                        step={1}
                        minGap={1}
                        onChange={(nextS, nextE) => setTrimRange(nextS, nextE)}
                        formatLabel={(v) => formatTime(v)}
                      />
                    )}

                    <div className="flex items-center justify-between text-[11px] font-mono-studio text-[var(--text-secondary)]">
                      <span>Durée sélectionnée : {formatTime(trimDuration)}</span>
                      {selectedEstimatedBytes && (
                        <span>Taille estimée : ~{formatFileSize(selectedEstimatedBytes)}</span>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Destination Folder */}
              <div className="flex items-center justify-between gap-2 gx-well rounded-2xl px-3.5 py-2.5 text-xs">
                <div className="min-w-0">
                  <span className="text-[10px] font-mono-studio uppercase tracking-wider text-[var(--text-muted)] block">
                    Dossier de destination
                  </span>
                  <span className="font-mono-studio text-[11px] text-[var(--text-primary)] truncate block">
                    {customDir ||
                      (android
                        ? 'Download/GOATEX Téléchargements'
                        : 'Téléchargements\\GOATEX Téléchargements')}
                  </span>
                </div>
                {!android && (
                  <button
                    type="button"
                    onClick={() => void chooseDownloadDir()}
                    className="cursor-pointer gx-btn px-3 py-1.5 rounded-xl text-[11px] font-medium shrink-0"
                  >
                    Changer
                  </button>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={() => void startDownload()}
              className="cursor-pointer gx-btn-primary w-full flex items-center justify-center gap-2 py-3 rounded-2xl text-sm font-semibold"
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              <span>
                {mode === 'video'
                  ? `Télécharger la Vidéo (${videoQuality === 'best' ? 'Max' : `${videoQuality}p`}`
                  : `Télécharger l’Audio (${audioFormat.toUpperCase()}`}
                {trimEnabled ? ` • ${formatTime(trimStartSec)}–${formatTime(trimEndSec)}` : ''}
                {selectedEstimatedBytes ? ` • ~${formatFileSize(selectedEstimatedBytes)}` : ''}
                {')'}
              </span>
            </button>
          </div>
        </section>
      )}

      {/* Persistent Download Queue & Complete History */}
      <section className="space-y-3 pb-8">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-[var(--accent)]" aria-hidden="true" />
            <h2 className="font-display text-sm font-bold uppercase tracking-wider text-[var(--text-primary)]">
              Historique &amp; File ({history.length})
            </h2>
            {activeCount > 0 && (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-mono-studio bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--accent-border)]">
                {activeCount} en cours
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: 'Tout' },
                { id: 'active', label: `En cours${activeCount ? ` (${activeCount})` : ''}` },
                { id: 'video', label: 'Vidéos' },
                { id: 'audio', label: 'Audio' },
              ] as { id: HistoryFilter; label: string }[]
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`cursor-pointer px-3 py-1 rounded-full text-[11px] font-medium border transition-colors ${
                  filter === tab.id
                    ? 'bg-[var(--accent)] text-white border-[var(--accent)]'
                    : 'gx-btn text-[var(--text-secondary)]'
                }`}
              >
                {tab.label}
              </button>
            ))}

            {history.some(
              (j) => j.status === 'done' || j.status === 'error' || j.status === 'canceled'
            ) && (
              <button
                type="button"
                onClick={clearCompletedDownloads}
                className="cursor-pointer flex items-center gap-1 px-2.5 py-1 text-xs text-[var(--text-muted)] hover:text-[var(--crimson)]"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Effacer terminés</span>
              </button>
            )}
          </div>
        </div>

        {history.length > 4 && (
          <div className="relative">
            <Search
              className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              value={historyQuery}
              onChange={(e) => setHistoryQuery(e.target.value)}
              placeholder="Filtrer l’historique par titre, artiste ou format…"
              className="w-full pl-9 pr-3 py-2 rounded-xl text-xs bg-[var(--bg-well)] border border-[var(--border-subtle)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
            />
          </div>
        )}

        {filteredHistory.length === 0 ? (
          <div className="gx-surface rounded-2xl p-6 text-center text-xs text-[var(--text-muted)] space-y-1">
            <Clock className="w-5 h-5 mx-auto opacity-50 mb-1" aria-hidden="true" />
            <p>
              {history.length === 0
                ? 'Aucun téléchargement dans l’historique pour le moment.'
                : 'Aucun téléchargement ne correspond à ce filtre.'}
            </p>
            <p className="text-[11px] opacity-80">
              Tu peux changer d’onglet et écouter ta musique librement pendant un téléchargement :
              il continue sans interruption et reste sauvegardé ici.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {filteredHistory.map((job) => {
              const st = job.status;
              const isBusy = st === 'preparing' || st === 'downloading' || st === 'processing';
              const isHighlighted = highlightedId === job.jobId;
              const trackMeta = job.trackId ? trackMetaMap.get(job.trackId) : undefined;
              const coverSrc = trackMeta?.cover || job.thumbnailDataUrl;
              const displaySize = job.fileSize || trackMeta?.fileSize;

              return (
                <div
                  key={job.jobId}
                  ref={isHighlighted ? highlightRef : undefined}
                  style={{ contentVisibility: 'auto', containIntrinsicSize: '0 84px' }}
                  className={`gx-surface rounded-2xl p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center gap-3.5 transition-all ${
                    isHighlighted
                      ? 'ring-2 ring-[var(--accent)] border-[var(--accent)] bg-[var(--accent-soft)]'
                      : ''
                  }`}
                >
                  <ArtworkCover
                    src={coverSrc}
                    label={job.title}
                    isVideo={job.mode === 'video'}
                    sizeClass="w-16 h-12"
                    roundedClass="rounded-xl"
                  />

                  <div className="flex-1 min-w-0 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
                          {job.title}
                        </div>
                        {job.uploader && (
                          <div className="text-[11px] text-[var(--text-secondary)] truncate">
                            {job.uploader}
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {job.extractor && (
                          <span className="hidden sm:inline px-2 py-0.5 rounded-md bg-[var(--bg-well)] font-mono-studio text-[10px] text-[var(--text-muted)]">
                            {job.extractor}
                          </span>
                        )}
                        <span className="px-2 py-0.5 rounded-md bg-[var(--bg-well)] font-mono-studio text-[10px] text-[var(--accent)]">
                          {job.badge}
                        </span>
                      </div>
                    </div>

                    {isBusy ? (
                      <>
                        <div className="h-1.5 rounded-full bg-[var(--bg-well)] overflow-hidden">
                          <div
                            className="h-full bg-[var(--accent)] transition-all duration-200"
                            style={{ width: `${job.percent}%` }}
                          />
                        </div>
                        <div className="flex items-center justify-between text-[11px] font-mono-studio text-[var(--text-secondary)]">
                          <span className="truncate">{job.detail || 'En cours…'}</span>
                          <span className="shrink-0 ml-2">
                            {job.percent}%
                            {job.speed ? ` • ${job.speed}` : ''}
                            {job.eta ? ` • Reste ${job.eta}` : ''}
                          </span>
                        </div>
                      </>
                    ) : st === 'done' ? (
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[var(--emerald)]">
                        <span className="inline-flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>Téléchargé</span>
                        </span>
                        <span className="font-mono-studio text-[var(--text-primary)] font-semibold">
                          • {displaySize && displaySize > 0 ? formatFileSize(displaySize) : 'Taille inconnue'}
                        </span>
                        {job.duration && job.duration > 0 && (
                          <span className="font-mono-studio text-[var(--text-muted)]">
                            • {formatTime(job.duration)}
                          </span>
                        )}
                        <span className="font-mono-studio text-[var(--text-muted)]">
                          • {formatHistoryDate(job.completedAt || job.createdAt)}
                        </span>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2 text-[11px] text-[var(--crimson)]">
                        <span className="truncate">{job.error || job.detail || 'Annulé'}</span>
                        <span className="font-mono-studio text-[10px] text-[var(--text-muted)] shrink-0">
                          • {formatHistoryDate(job.completedAt || job.createdAt)}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {isBusy && (
                      <button
                        type="button"
                        onClick={() => void cancelDownload(job.jobId)}
                        aria-label="Annuler"
                        title="Annuler le téléchargement"
                        className="cursor-pointer gx-btn p-2 rounded-xl text-[var(--text-secondary)] hover:text-[var(--crimson)]"
                      >
                        <X className="w-4 h-4" aria-hidden="true" />
                      </button>
                    )}

                    {st === 'done' && (
                      <button
                        type="button"
                        onClick={() => void openDownloadedItem(job)}
                        className="cursor-pointer gx-btn-primary flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold"
                      >
                        <Play className="w-3.5 h-3.5" fill="currentColor" aria-hidden="true" />
                        <span>Lire</span>
                      </button>
                    )}

                    {st === 'done' && job.outputPath && (
                      <button
                        type="button"
                        onClick={() => void getPlatform().revealInFolder(job.outputPath!)}
                        title={android ? 'Ouvrir avec un lecteur externe' : 'Ouvrir dans l’Explorateur'}
                        className="cursor-pointer gx-btn p-2 rounded-xl text-[var(--text-secondary)]"
                      >
                        <FolderOpen className="w-4 h-4" aria-hidden="true" />
                      </button>
                    )}

                    {!isBusy && job.url && (
                      <button
                        type="button"
                        onClick={() => redownloadRecord(job)}
                        title="Ré-analyser / retélécharger ce lien"
                        aria-label="Retélécharger"
                        className="cursor-pointer gx-btn p-2 rounded-xl text-[var(--text-secondary)] hover:text-[var(--accent)]"
                      >
                        <RotateCcw className="w-4 h-4" aria-hidden="true" />
                      </button>
                    )}

                    {!isBusy && (
                      <button
                        type="button"
                        onClick={() => removeDownloadRecord(job.jobId)}
                        title="Supprimer de l’historique"
                        aria-label="Supprimer"
                        className="cursor-pointer gx-btn p-2 rounded-xl text-[var(--text-muted)] hover:text-[var(--crimson)]"
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
