import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ClipboardPaste,
  Download,
  Film,
  FolderOpen,
  Link2,
  Loader2,
  Music2,
  Play,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { getPlatform, isAndroidApp } from '../platform/bridge';
import { useStudioStore } from '../store/useStudioStore';
import type {
  DownloadAudioFormat,
  DownloadMode,
  DownloadProgressEvent,
  DownloaderStatus,
  MediaInspectResult,
} from '../types/audio';
import { formatTime } from '../utils/time';
import { ArtworkCover } from './ArtworkCover';
import { GoatexFox } from './GoatexFox';

interface DownloadJobItem {
  jobId: string;
  title: string;
  url: string;
  mode: DownloadMode;
  badge: string;
  thumbnailDataUrl?: string;
  progress: DownloadProgressEvent;
}

export const DownloadView: React.FC = () => {
  const addTracks = useStudioStore((s) => s.addTracks);
  const playTrack = useStudioStore((s) => s.playTrack);
  const setStageOpen = useStudioStore((s) => s.setStageOpen);
  const addToast = useStudioStore((s) => s.addToast);
  const importFolder = useStudioStore((s) => s.importFolder);
  const importFiles = useStudioStore((s) => s.importFiles);

  const android = isAndroidApp();
  const [status, setStatus] = useState<DownloaderStatus | null>(null);
  const [urlInput, setUrlInput] = useState('');
  const [inspecting, setInspecting] = useState(false);
  const [inspectResult, setInspectResult] = useState<MediaInspectResult | null>(null);
  const [mode, setMode] = useState<DownloadMode>('video');
  const [videoQuality, setVideoQuality] = useState<string>('1080');
  const [audioFormat, setAudioFormat] = useState<DownloadAudioFormat>('mp3');
  const [customDir, setCustomDir] = useState<string>('');
  const [jobs, setJobs] = useState<DownloadJobItem[]>([]);

  useEffect(() => {
    const plat = getPlatform();
    void plat.getDownloaderStatus().then((st) => {
      setStatus(st);
      if (st.defaultDownloadDir) setCustomDir(st.defaultDownloadDir);
    });
    const offStatus = plat.onDownloaderStatus((st) => setStatus(st));
    const offProg = plat.onDownloadProgress((ev) => {
      setJobs((prev) =>
        prev.map((j) => (j.jobId === ev.jobId ? { ...j, progress: ev } : j))
      );
    });
    return () => {
      offStatus();
      offProg();
    };
  }, []);

  const activeCount = jobs.filter(
    (j) =>
      j.progress.status === 'preparing' ||
      j.progress.status === 'downloading' ||
      j.progress.status === 'processing'
  ).length;

  const handlePaste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text?.trim()) {
        const cleaned = text.trim();
        setUrlInput(cleaned);
        if (!inspecting && /https?:\/\//i.test(cleaned)) {
          void handleInspect(undefined, cleaned);
        }
      }
    } catch {
      addToast({ title: 'Colle ton lien dans le champ ci-dessous (Ctrl + V)', tone: 'info' });
    }
  };

  const handleInspect = async (e?: React.FormEvent, explicitUrl?: string) => {
    e?.preventDefault();
    const cleaned = (explicitUrl ?? urlInput).trim();
    if (!cleaned || inspecting) return;
    setInspecting(true);
    setInspectResult(null);
    const res = await getPlatform().inspectMediaUrl(cleaned);
    setInspecting(false);
    setInspectResult(res);
    if (res.success && res.videoHeights && res.videoHeights.length > 0) {
      const preferred = res.videoHeights.includes(1080)
        ? '1080'
        : String(res.videoHeights[0]);
      setVideoQuality(preferred);
    }
    const refreshed = await getPlatform().getDownloaderStatus();
    setStatus(refreshed);
  };

  const handleChooseDir = async () => {
    const dir = await getPlatform().chooseDownloadDir();
    if (dir) setCustomDir(dir);
  };

  const handleStartDownload = async () => {
    if (!inspectResult?.success) return;
    const jobId = `dl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const badge =
      mode === 'video'
        ? videoQuality === 'best'
          ? 'MP4 Max'
          : `MP4 ${videoQuality}p`
        : audioFormat.toUpperCase();

    const newItem: DownloadJobItem = {
      jobId,
      title: inspectResult.title || 'Téléchargement GOATEX',
      url: inspectResult.url,
      mode,
      badge,
      thumbnailDataUrl: inspectResult.thumbnailDataUrl,
      progress: {
        jobId,
        status: 'preparing',
        percent: 1,
        detail: 'Démarrage du téléchargement…',
      },
    };
    setJobs((prev) => [newItem, ...prev]);

    const res = await getPlatform().startMediaDownload({
      jobId,
      url: inspectResult.url,
      mode,
      videoQuality,
      audioFormat,
      outputDir: customDir || undefined,
    });

    setJobs((prev) =>
      prev.map((j) => (j.jobId === jobId ? { ...j, progress: res } : j))
    );
    if (res.status === 'done' && res.track) {
      addTracks([res.track]);
      addToast({
        title: `Téléchargement terminé : ${res.track.title}`,
        detail: 'Ajouté automatiquement à ta bibliothèque GOATEX MUSIC',
        tone: 'success',
      });
    } else if (res.status === 'error') {
      addToast({
        title: 'Échec du téléchargement',
        detail: res.error || 'Vérifie ta connexion ou mets à jour yt-dlp.',
        tone: 'warning',
      });
    }
  };

  if (android) {
    return (
      <div className="h-full overflow-y-auto px-5 py-6 space-y-5 max-w-3xl mx-auto">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 shrink-0 flex items-center justify-center">
            <GoatexFox expr="guiding" className="w-full h-full" />
          </div>
          <div>
            <div className="text-[11px] font-mono-studio uppercase tracking-[0.18em] text-[var(--accent)] font-semibold">
              Téléchargeur Média
            </div>
            <h1 className="font-display text-2xl font-bold text-[var(--text-primary)]">
              YouTube, TikTok &amp; Facebook
            </h1>
          </div>
        </div>

        <div className="gx-surface rounded-3xl p-5 space-y-3">
          <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
            Le téléchargement direct multi-sites (`yt-dlp` + FFmpeg) fonctionne nativement sur{' '}
            <strong className="text-[var(--text-primary)]">GOATEX MUSIC Windows PC</strong> sans
            serveur tiers. Sur Android, tu peux scanner et lire toutes tes vidéos (`.mp4`, `.webm`,
            `.mkv`) et musiques locales avec l’Alchimie Sonore.
          </p>
          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              onClick={() => void importFolder()}
              className="cursor-pointer gx-btn-primary flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold"
            >
              <FolderOpen className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Scanner musiques &amp; vidéos</span>
            </button>
            <button
              type="button"
              onClick={() => void importFiles()}
              className="cursor-pointer gx-btn flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-medium"
            >
              <span>Choisir des fichiers</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full overflow-y-auto px-6 lg:px-8 py-6 space-y-6 max-w-5xl">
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
              <span>Extracteur Direct — Style ClipGrab</span>
            </div>
            <h1 className="font-display text-3xl font-bold text-[var(--text-primary)] mt-0.5">
              Télécharger Vidéo &amp; Musique
            </h1>
            <p className="text-xs text-[var(--text-secondary)] mt-1">
              YouTube, TikTok, Facebook, Instagram &amp; +1 000 sites — choisis Vidéo MP4 ou Audio
              seul avant de télécharger.
            </p>
          </div>
        </div>

        {/* Engine Status & One-Click yt-dlp Self-Update */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-mono-studio gx-surface">
            <Sparkles className="w-3 h-3 text-[var(--accent)]" aria-hidden="true" />
            <span>
              {status?.updating
                ? `Moteur ${status.progress ?? 0}%…`
                : status?.engineReady
                  ? `Moteur yt-dlp ${status.engineVersion ? `v${status.engineVersion}` : 'prêt'}`
                  : 'Moteur prêt à installer au 1er lien'}
            </span>
          </span>
          <button
            type="button"
            disabled={Boolean(status?.updating)}
            onClick={() => void getPlatform().updateDownloaderEngine()}
            title="Mettre à jour yt-dlp si un site (YouTube/TikTok) a changé"
            className="cursor-pointer gx-btn flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium disabled:opacity-50"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 text-[var(--cyan)] ${status?.updating ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>Mettre à jour moteur</span>
          </button>
        </div>
      </div>

      {/* URL Paste & Analyze Form */}
      <section className="gx-surface rounded-3xl p-5 lg:p-6 space-y-3">
        <form onSubmit={(e) => void handleInspect(e)} className="flex flex-col sm:flex-row gap-2.5">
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
            <span>{inspecting ? 'Analyse…' : 'Analyser le lien'}</span>
          </button>
        </form>

        {status?.updating && (
          <div className="space-y-1.5 pt-1">
            <div className="flex justify-between text-[11px] font-mono-studio text-[var(--text-secondary)]">
              <span>{status.detail || 'Préparation du moteur de téléchargement…'}</span>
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

      {/* Media Preview & Mode Choice Card (ClipGrab Picker) */}
      {inspectResult && inspectResult.success && (
        <section className="gx-elevated rounded-3xl p-5 lg:p-6 grid grid-cols-1 md:grid-cols-12 gap-5 border border-[var(--accent-border)]">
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

          {/* Format / Quality Selector & Download Trigger */}
          <div className="md:col-span-7 flex flex-col justify-between gap-4">
            <div className="space-y-4">
              {/* Video vs Audio Only Toggle */}
              <div>
                <div className="text-[11px] font-mono-studio uppercase tracking-wider text-[var(--text-muted)] mb-2">
                  Que veux-tu télécharger ?
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setMode('video')}
                    className={`cursor-pointer flex items-center justify-center gap-2 px-4 py-3 rounded-2xl text-xs font-semibold border transition-all ${
                      mode === 'video'
                        ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)]'
                        : 'gx-well border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <Film className="w-4 h-4" aria-hidden="true" />
                    <span>Vidéo + Audio (MP4)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode('audio')}
                    className={`cursor-pointer flex items-center justify-center gap-2 px-4 py-3 rounded-2xl text-xs font-semibold border transition-all ${
                      mode === 'audio'
                        ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)]'
                        : 'gx-well border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <Music2 className="w-4 h-4" aria-hidden="true" />
                    <span>Son seulement (Audio)</span>
                  </button>
                </div>
              </div>

              {/* Quality or Format Options */}
              {mode === 'video' ? (
                <div>
                  <div className="text-[11px] font-mono-studio uppercase tracking-wider text-[var(--text-muted)] mb-2">
                    Qualité vidéo (MP4 compatible)
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {[
                      { id: 'best', label: 'Meilleure' },
                      ...(inspectResult.videoHeights || [1080, 720, 480, 360]).map((h) => ({
                        id: String(h),
                        label: `${h}p${h >= 2160 ? ' 4K' : h === 1080 ? ' HD' : ''}`,
                      })),
                    ].map((q) => (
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
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div>
                  <div className="text-[11px] font-mono-studio uppercase tracking-wider text-[var(--text-muted)] mb-2">
                    Format audio
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {(
                      [
                        { id: 'mp3', label: 'MP3 (320 kbps)' },
                        { id: 'm4a', label: 'M4A (AAC)' },
                        { id: 'wav', label: 'WAV (Sans perte)' },
                        { id: 'flac', label: 'FLAC (Studio)' },
                      ] as { id: DownloadAudioFormat; label: string }[]
                    ).map((fmt) => (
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
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Destination Folder */}
              <div className="flex items-center justify-between gap-2 gx-well rounded-2xl px-3.5 py-2.5 text-xs">
                <div className="min-w-0">
                  <span className="text-[10px] font-mono-studio uppercase tracking-wider text-[var(--text-muted)] block">
                    Dossier de destination
                  </span>
                  <span className="font-mono-studio text-[11px] text-[var(--text-primary)] truncate block">
                    {customDir || 'Téléchargements\\GOATEX Téléchargements'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => void handleChooseDir()}
                  className="cursor-pointer gx-btn px-3 py-1.5 rounded-xl text-[11px] font-medium shrink-0"
                >
                  Changer
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={() => void handleStartDownload()}
              className="cursor-pointer gx-btn-primary w-full flex items-center justify-center gap-2 py-3 rounded-2xl text-sm font-semibold"
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              <span>
                {mode === 'video'
                  ? `Télécharger la Vidéo (${videoQuality === 'best' ? 'Max' : `${videoQuality}p`})`
                  : `Télécharger l’Audio (${audioFormat.toUpperCase()})`}
              </span>
            </button>
          </div>
        </section>
      )}

      {/* Downloads Queue */}
      {jobs.length > 0 && (
        <section className="space-y-3 pb-6">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-bold uppercase tracking-wider text-[var(--text-muted)]">
              Téléchargements ({jobs.length})
            </h2>
            {jobs.some((j) => j.progress.status === 'done' || j.progress.status === 'error' || j.progress.status === 'canceled') && (
              <button
                type="button"
                onClick={() =>
                  setJobs((prev) =>
                    prev.filter(
                      (j) =>
                        j.progress.status === 'preparing' ||
                        j.progress.status === 'downloading' ||
                        j.progress.status === 'processing'
                    )
                  )
                }
                className="cursor-pointer flex items-center gap-1 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Effacer terminés</span>
              </button>
            )}
          </div>

          <div className="space-y-2.5">
            {jobs.map((job) => {
              const st = job.progress.status;
              const isBusy = st === 'preparing' || st === 'downloading' || st === 'processing';
              return (
                <div
                  key={job.jobId}
                  className="gx-surface rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center gap-4"
                >
                  <ArtworkCover
                    src={job.progress.track?.coverDataUrl || job.thumbnailDataUrl}
                    label={job.title}
                    isVideo={job.mode === 'video'}
                    sizeClass="w-16 h-12"
                    roundedClass="rounded-xl"
                  />

                  <div className="flex-1 min-w-0 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[var(--text-primary)] truncate">
                        {job.progress.track?.title || job.title}
                      </span>
                      <span className="shrink-0 px-2 py-0.5 rounded-md bg-[var(--bg-well)] font-mono-studio text-[10px] text-[var(--accent)]">
                        {job.badge}
                      </span>
                    </div>

                    {isBusy ? (
                      <>
                        <div className="h-1.5 rounded-full bg-[var(--bg-well)] overflow-hidden">
                          <div
                            className="h-full bg-[var(--accent)] transition-all duration-200"
                            style={{ width: `${job.progress.percent}%` }}
                          />
                        </div>
                        <div className="flex items-center justify-between text-[11px] font-mono-studio text-[var(--text-secondary)]">
                          <span>{job.progress.detail || 'En cours…'}</span>
                          <span>
                            {job.progress.percent}%
                            {job.progress.speed ? ` • ${job.progress.speed}` : ''}
                            {job.progress.eta ? ` • ETA ${job.progress.eta}` : ''}
                          </span>
                        </div>
                      </>
                    ) : st === 'done' ? (
                      <div className="flex items-center gap-1.5 text-[11px] text-[var(--emerald)]">
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span className="truncate">{job.progress.detail}</span>
                      </div>
                    ) : (
                      <div className="text-[11px] text-[var(--crimson)] truncate">
                        {job.progress.error || job.progress.detail || 'Annulé'}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {isBusy && (
                      <button
                        type="button"
                        onClick={() => void getPlatform().cancelMediaDownload(job.jobId)}
                        aria-label="Annuler"
                        className="cursor-pointer gx-btn p-2 rounded-xl text-[var(--text-secondary)] hover:text-[var(--crimson)]"
                      >
                        <X className="w-4 h-4" aria-hidden="true" />
                      </button>
                    )}

                    {st === 'done' && job.progress.track && (
                      <button
                        type="button"
                        onClick={() => {
                          void playTrack(job.progress.track!.id);
                          if (job.progress.track!.isVideo) setStageOpen(true);
                        }}
                        className="cursor-pointer gx-btn-primary flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold"
                      >
                        <Play className="w-3.5 h-3.5" fill="currentColor" aria-hidden="true" />
                        <span>Lire</span>
                      </button>
                    )}

                    {st === 'done' && job.progress.outputPath && (
                      <button
                        type="button"
                        onClick={() => void getPlatform().revealInFolder(job.progress.outputPath!)}
                        title="Ouvrir dans l’Explorateur"
                        className="cursor-pointer gx-btn p-2 rounded-xl text-[var(--text-secondary)]"
                      >
                        <FolderOpen className="w-4 h-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};
