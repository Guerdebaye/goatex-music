import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Activity,
  ChevronDown,
  Ghost,
  Heart,
  History,
  ListOrdered,
  MessageSquareQuote,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Sliders,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { audioEngine } from '../audio/AudioEngine';
import { BUILTIN_SOUND_MODES } from '../audio/presets';
import { useStudioStore, type StageTab } from '../store/useStudioStore';
import { clamp, formatTime } from '../utils/time';
import { ArtworkCover } from './ArtworkCover';
import { GoatexLogo } from './GoatexLogo';
import { VideoSurface } from './VideoSurface';

type VizMode = 'hybrid' | 'radial' | 'scope';

export const GoatexStage: React.FC = () => {
  const stageOpen = useStudioStore((s) => s.stageOpen);
  return <AnimatePresence>{stageOpen && <GoatexStageInner />}</AnimatePresence>;
};

const GoatexStageInner: React.FC = () => {
  const stageTab = useStudioStore((s) => s.stageTab);
  const setStageOpen = useStudioStore((s) => s.setStageOpen);
  const setStageTab = useStudioStore((s) => s.setStageTab);

  const tracks = useStudioStore((s) => s.tracks);
  const ghostClips = useStudioStore((s) => s.ghostClips);
  const currentTrackId = useStudioStore((s) => s.currentTrackId);
  const activeGhostId = useStudioStore((s) => s.activeGhostId);
  const queue = useStudioStore((s) => s.queue);
  const queueIndex = useStudioStore((s) => s.queueIndex);
  const isPlaying = useStudioStore((s) => s.isPlaying);
  const currentTime = useStudioStore((s) => s.currentTime);
  const duration = useStudioStore((s) => s.duration);
  const volume = useStudioStore((s) => s.volume);
  const muted = useStudioStore((s) => s.muted);
  const shuffle = useStudioStore((s) => s.shuffle);
  const repeat = useStudioStore((s) => s.repeat);
  const speed = useStudioStore((s) => s.speed);
  const loop = useStudioStore((s) => s.loop);
  const lyrics = useStudioStore((s) => s.lyrics);
  const lyricsLoading = useStudioStore((s) => s.lyricsLoading);
  const activeModeId = useStudioStore((s) => s.activeModeId);
  const artworkRgb = useStudioStore((s) => s.artworkRgb);
  const artworkSecondaryRgb = useStudioStore((s) => s.artworkSecondaryRgb);

  const togglePlay = useStudioStore((s) => s.togglePlay);
  const nextTrack = useStudioStore((s) => s.nextTrack);
  const prevTrack = useStudioStore((s) => s.prevTrack);
  const seek = useStudioStore((s) => s.seek);
  const setVolume = useStudioStore((s) => s.setVolume);
  const toggleMute = useStudioStore((s) => s.toggleMute);
  const toggleShuffle = useStudioStore((s) => s.toggleShuffle);
  const cycleRepeat = useStudioStore((s) => s.cycleRepeat);
  const toggleTrackFavorite = useStudioStore((s) => s.toggleTrackFavorite);
  const toggleLoopEnabled = useStudioStore((s) => s.toggleLoopEnabled);
  const triggerInstantCapture = useStudioStore((s) => s.triggerInstantCapture);
  const saveCurrentAsGhostClip = useStudioStore((s) => s.saveCurrentAsGhostClip);
  const selectSoundMode = useStudioStore((s) => s.selectSoundMode);
  const playQueueIndex = useStudioStore((s) => s.playQueueIndex);

  const [vizMode, setVizMode] = useState<VizMode>('hybrid');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const canvasWrapRef = useRef<HTMLDivElement | null>(null);
  const videoWrapRef = useRef<HTMLDivElement | null>(null);
  const activeLyricRef = useRef<HTMLButtonElement | null>(null);

  const track = useMemo(
    () => tracks.find((t) => t.id === currentTrackId) || null,
    [tracks, currentTrackId]
  );
  const activeGhost = useMemo(
    () => ghostClips.find((g) => g.id === activeGhostId) || null,
    [ghostClips, activeGhostId]
  );

  // Determine current active synced lyric index
  const activeLyricIdx = useMemo(() => {
    if (!lyrics.synced || lyrics.lines.length === 0) return -1;
    let idx = -1;
    for (let i = 0; i < lyrics.lines.length; i++) {
      const t = lyrics.lines[i].time ?? 0;
      if (currentTime + 0.12 >= t) idx = i;
      else break;
    }
    return idx;
  }, [lyrics, currentTime]);

  useEffect(() => {
    if (stageTab === 'lyrics' && activeLyricRef.current) {
      activeLyricRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [activeLyricIdx, stageTab]);

  // Escape key closes Stage
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setStageOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setStageOpen]);

  // 60fps Acoustic Visualizer Canvas when visualizer tab is visible
  useEffect(() => {
    if (stageTab !== 'visualizer') return;
    let raf = 0;

    const draw = () => {
      const canvas = canvasRef.current;
      const wrap = canvasWrapRef.current;
      if (canvas && wrap) {
        const rect = wrap.getBoundingClientRect();
        const w = Math.max(240, Math.floor(rect.width));
        const h = Math.max(200, Math.floor(rect.height));
        const dpr = window.devicePixelRatio || 1;
        if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
          canvas.width = Math.floor(w * dpr);
          canvas.height = Math.floor(h * dpr);
        }
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.clearRect(0, 0, w, h);
          const fft = audioEngine.getFrequencyData();
          const wave = audioEngine.getTimeDomainData();

          if (vizMode === 'radial') {
            const cx = w / 2;
            const cy = h / 2;
            const baseR = Math.min(w, h) * 0.22;
            const bars = 84;
            for (let i = 0; i < bars; i++) {
              const ang = (i / bars) * Math.PI * 2 - Math.PI / 2;
              const bin = Math.floor((i / bars) * fft.length * 0.65);
              const mag = (fft[bin] || 0) / 255;
              const len = 8 + mag * Math.min(w, h) * 0.22;
              ctx.strokeStyle = i % 2 === 0 ? `rgba(${artworkRgb}, ${0.4 + mag * 0.6})` : `rgba(56, 232, 255, ${0.35 + mag * 0.65})`;
              ctx.lineWidth = 2.5;
              ctx.beginPath();
              ctx.moveTo(cx + Math.cos(ang) * baseR, cy + Math.sin(ang) * baseR);
              ctx.lineTo(cx + Math.cos(ang) * (baseR + len), cy + Math.sin(ang) * (baseR + len));
              ctx.stroke();
            }
          } else {
            if (vizMode === 'hybrid') {
              const barCount = 64;
              const step = w / barCount;
              const baseY = h * 0.74;
              for (let i = 0; i < barCount; i++) {
                const bin = Math.floor(Math.pow(i / barCount, 1.45) * fft.length * 0.75);
                const mag = (fft[bin] || 0) / 255;
                const bh = Math.max(2, mag * h * 0.45);
                const grad = ctx.createLinearGradient(0, baseY - bh, 0, baseY);
                grad.addColorStop(0, `rgb(${artworkRgb})`);
                grad.addColorStop(0.55, '#38E8FF');
                grad.addColorStop(1, 'rgba(56, 232, 255, 0.1)');
                ctx.fillStyle = grad;
                ctx.fillRect(i * step + 1, baseY - bh, Math.max(2, step - 3), bh);
              }
            }
            const midY = vizMode === 'scope' ? h * 0.5 : h * 0.34;
            const scale = vizMode === 'scope' ? h * 0.3 : h * 0.14;
            ctx.strokeStyle = '#FFFFFF';
            ctx.lineWidth = 2;
            ctx.shadowColor = `rgba(${artworkRgb}, 0.8)`;
            ctx.shadowBlur = 12;
            ctx.beginPath();
            for (let i = 0; i < wave.length; i++) {
              const x = (i / (wave.length - 1)) * w;
              const y = midY + ((wave[i] - 128) / 128) * scale;
              if (i === 0) ctx.moveTo(x, y);
              else ctx.lineTo(x, y);
            }
            ctx.stroke();
            ctx.shadowBlur = 0;
          }
        }
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [stageTab, vizMode, artworkRgb]);

  const progressPct = duration > 0 ? clamp((currentTime / duration) * 100, 0, 100) : 0;

  return (
        <motion.div
          initial={{ opacity: 0, y: 28 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 28 }}
          transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
          className="fixed inset-0 z-50 bg-[#06080E] text-white flex flex-col overflow-hidden"
        >
          {/* Living Atmospheric Cover-Art Backdrop */}
          <div
            className="pointer-events-none absolute inset-0 transition-all duration-700"
            style={{
              background: `
                radial-gradient(circle at 24% 38%, rgba(${artworkRgb}, 0.42), transparent 58%),
                radial-gradient(circle at 82% 72%, rgba(${artworkSecondaryRgb}, 0.26), transparent 56%),
                linear-gradient(180deg, #070A12 0%, #05070C 100%)
              `,
            }}
          />

          {/* Top Stage Header */}
          <header className="relative z-10 h-16 px-6 flex items-center justify-between shrink-0">
            <div className="flex items-center gap-3">
              <GoatexLogo
                variant="capsule"
                expr={stageTab === 'lyrics' ? 'reading' : isPlaying ? 'listening' : 'focus'}
              />
              <span className="font-mono-studio text-[10px] uppercase tracking-[0.24em] text-white/60">
                GOATEX STAGE
              </span>
            </div>

            <div className="flex items-center gap-2">
              <div className="inline-flex items-center p-1 rounded-full bg-white/8 border border-white/12 backdrop-blur-md">
                {(
                  [
                    {
                      id: 'lyrics',
                      label: 'Paroles',
                      icon: <MessageSquareQuote className="w-3.5 h-3.5" aria-hidden="true" />,
                    },
                    {
                      id: 'queue',
                      label: 'File',
                      icon: <ListOrdered className="w-3.5 h-3.5" aria-hidden="true" />,
                    },
                    {
                      id: 'visualizer',
                      label: 'Spectre',
                      icon: <Activity className="w-3.5 h-3.5" aria-hidden="true" />,
                    },
                  ] as { id: StageTab; label: string; icon: React.ReactNode }[]
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setStageTab(t.id)}
                    className={`cursor-pointer flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium transition-colors ${
                      stageTab === t.id
                        ? 'bg-white text-[#0B0F19]'
                        : 'text-white/70 hover:text-white'
                    }`}
                  >
                    {t.icon}
                    <span>{t.label}</span>
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setStageOpen(false)}
                aria-label="Fermer GOATEX Stage"
                className="cursor-pointer p-2 rounded-full bg-white/8 hover:bg-white/16 border border-white/12 text-white/85 transition-colors"
              >
                <ChevronDown className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>
          </header>

          {/* Main 2-Column Stage */}
          <div className="relative z-10 flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-8 px-6 lg:px-12 pb-8 pt-2 overflow-hidden">
            {/* Left Column: Living Video Player OR Monumental Artwork + Full Player Controls */}
            <div className="lg:col-span-6 flex flex-col items-center justify-center gap-6 min-h-0">
              {track?.isVideo ? (
                <div
                  ref={videoWrapRef}
                  onDoubleClick={() => {
                    if (document.fullscreenElement) {
                      void document.exitFullscreen();
                    } else {
                      void videoWrapRef.current?.requestFullscreen?.();
                    }
                  }}
                  className="group relative w-full max-w-2xl aspect-video rounded-3xl overflow-hidden border border-white/15 bg-black"
                  style={{
                    boxShadow: `0 28px 80px rgba(${artworkRgb}, 0.42), 0 12px 32px rgba(0,0,0,0.65)`,
                  }}
                >
                  <VideoSurface slotId="stage" priority={10} fit="contain" />
                  <button
                    type="button"
                    onClick={() => {
                      if (document.fullscreenElement) {
                        void document.exitFullscreen();
                      } else {
                        void videoWrapRef.current?.requestFullscreen?.();
                      }
                    }}
                    title="Plein écran vidéo (Double-clic)"
                    aria-label="Basculer en plein écran vidéo"
                    className="cursor-pointer absolute bottom-3 right-3 px-2.5 py-1.5 rounded-xl bg-black/65 hover:bg-black/85 border border-white/20 text-[11px] font-medium text-white opacity-85 group-hover:opacity-100 transition-opacity flex items-center gap-1.5"
                  >
                    <Activity className="w-3.5 h-3.5 text-[var(--accent)] hidden" aria-hidden="true" />
                    <span>Plein écran</span>
                  </button>
                </div>
              ) : (
                <AnimatePresence mode="wait">
                  <motion.div
                    key={track?.id || 'empty'}
                    initial={{ opacity: 0, scale: 0.92 }}
                    animate={{ opacity: 1, scale: isPlaying ? 1 : 0.95 }}
                    exit={{ opacity: 0, scale: 0.92 }}
                    transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
                    className="w-60 h-60 sm:w-72 sm:h-72 xl:w-80 xl:h-80 rounded-3xl"
                    style={{
                      boxShadow: `0 28px 80px rgba(${artworkRgb}, 0.42), 0 12px 32px rgba(0,0,0,0.6)`,
                    }}
                  >
                    <ArtworkCover
                      src={track?.coverDataUrl}
                      label={track?.title || 'GOATEX MUSIC'}
                      roundedClass="rounded-3xl"
                    />
                  </motion.div>
                </AnimatePresence>
              )}

              {/* Title, Artist & Meta */}
              <div className="w-full max-w-md space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="font-display text-2xl font-bold text-white truncate">
                      {activeGhost ? activeGhost.name : track?.title || 'Aucun morceau chargé'}
                    </h2>
                    <p className="text-sm text-white/70 truncate mt-0.5">
                      {track ? `${track.artist} • ${track.album}` : 'Importe un morceau local'}
                    </p>
                  </div>
                  {track && (
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.8 }}
                      onClick={() => toggleTrackFavorite(track.id)}
                      aria-label="Favori"
                      className={`cursor-pointer p-2.5 rounded-full bg-white/8 hover:bg-white/15 ${
                        track.isFavorite ? 'text-rose-400' : 'text-white/65'
                      }`}
                    >
                      <Heart
                        className="w-5 h-5"
                        fill={track.isFavorite ? 'currentColor' : 'none'}
                        aria-hidden="true"
                      />
                    </motion.button>
                  )}
                </div>

                {/* Progress Scrubber (mouse & touch drag) */}
                <div className="space-y-1.5">
                  <div
                    onPointerDown={(e) => {
                      if (!duration) return;
                      e.currentTarget.setPointerCapture(e.pointerId);
                      const r = e.currentTarget.getBoundingClientRect();
                      seek(clamp((e.clientX - r.left) / Math.max(1, r.width), 0, 1) * duration);
                    }}
                    onPointerMove={(e) => {
                      if (!duration || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
                      const r = e.currentTarget.getBoundingClientRect();
                      seek(clamp((e.clientX - r.left) / Math.max(1, r.width), 0, 1) * duration);
                    }}
                    onPointerUp={(e) => {
                      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                        e.currentTarget.releasePointerCapture(e.pointerId);
                      }
                    }}
                    className="touch-none h-3 rounded-full bg-white/15 cursor-pointer relative overflow-hidden"
                  >
                    {duration > 0 && loop.enabled && loop.end > loop.start && (
                      <div
                        className="absolute top-0 bottom-0 bg-amber-400/60"
                        style={{
                          left: `${(loop.start / duration) * 100}%`,
                          width: `${((loop.end - loop.start) / duration) * 100}%`,
                        }}
                      />
                    )}
                    <div
                      className="h-full bg-white rounded-full transition-[width] duration-75"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                  <div className="flex justify-between font-mono-studio text-[11px] text-white/55">
                    <span>{formatTime(currentTime)}</span>
                    <span>
                      {track?.format || 'AUDIO'} • {speed.toFixed(2)}x
                    </span>
                    <span>{formatTime(duration)}</span>
                  </div>
                </div>

                {/* Main Transport */}
                <div className="flex items-center justify-center gap-4">
                  <button
                    type="button"
                    onClick={toggleShuffle}
                    aria-label="Aléatoire"
                    className={`cursor-pointer p-2 rounded-full ${shuffle ? 'text-sky-300' : 'text-white/55 hover:text-white'}`}
                  >
                    <Shuffle className="w-4 h-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void prevTrack()}
                    aria-label="Précédent"
                    className="cursor-pointer p-2.5 rounded-full text-white/85 hover:text-white hover:bg-white/10"
                  >
                    <SkipBack className="w-6 h-6" fill="currentColor" aria-hidden="true" />
                  </button>
                  <motion.button
                    type="button"
                    whileHover={{ scale: 1.06 }}
                    whileTap={{ scale: 0.94 }}
                    onClick={togglePlay}
                    aria-label={isPlaying ? 'Pause' : 'Lecture'}
                    className="cursor-pointer w-14 h-14 rounded-full bg-white text-[#070A12] flex items-center justify-center shadow-2xl"
                  >
                    {isPlaying ? (
                      <Pause className="w-6 h-6" fill="currentColor" aria-hidden="true" />
                    ) : (
                      <Play className="w-6 h-6 ml-0.5" fill="currentColor" aria-hidden="true" />
                    )}
                  </motion.button>
                  <button
                    type="button"
                    onClick={() => void nextTrack()}
                    aria-label="Suivant"
                    className="cursor-pointer p-2.5 rounded-full text-white/85 hover:text-white hover:bg-white/10"
                  >
                    <SkipForward className="w-6 h-6" fill="currentColor" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={cycleRepeat}
                    aria-label="Répéter"
                    className={`cursor-pointer p-2 rounded-full ${repeat !== 'off' ? 'text-sky-300' : 'text-white/55 hover:text-white'}`}
                  >
                    {repeat === 'one' ? (
                      <Repeat1 className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <Repeat className="w-4 h-4" aria-hidden="true" />
                    )}
                  </button>
                </div>

                {/* Volume + Quick Studio Pills */}
                <div className="flex items-center justify-between gap-3 pt-1">
                  <div className="flex items-center gap-2 flex-1 max-w-[160px]">
                    <button
                      type="button"
                      onClick={toggleMute}
                      aria-label="Muet"
                      className="cursor-pointer text-white/70 hover:text-white"
                    >
                      {muted || volume === 0 ? (
                        <VolumeX className="w-4 h-4" aria-hidden="true" />
                      ) : (
                        <Volume2 className="w-4 h-4" aria-hidden="true" />
                      )}
                    </button>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.01}
                      value={muted ? 0 : volume}
                      onChange={(e) => setVolume(Number(e.target.value))}
                      aria-label="Volume"
                      className="gx-slider flex-1"
                    />
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={toggleLoopEnabled}
                      className={`cursor-pointer px-2.5 py-1 rounded-full text-[11px] font-mono-studio border transition-colors ${
                        loop.enabled
                          ? 'bg-amber-400 text-[#090C12] border-amber-300 font-bold'
                          : 'bg-white/8 border-white/15 text-white/80 hover:bg-white/14'
                      }`}
                    >
                      A–B
                    </button>
                    <button
                      type="button"
                      onClick={triggerInstantCapture}
                      title="Capture rétroactive"
                      className="cursor-pointer px-2.5 py-1 rounded-full text-[11px] bg-rose-500/20 border border-rose-400/40 text-rose-200 hover:bg-rose-500/30 flex items-center gap-1"
                    >
                      <History className="w-3 h-3" aria-hidden="true" />
                      <span>Capture</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => saveCurrentAsGhostClip()}
                      title="Sauver en Clip Fantôme"
                      className="cursor-pointer px-2.5 py-1 rounded-full text-[11px] bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 hover:bg-cyan-500/30 flex items-center gap-1"
                    >
                      <Ghost className="w-3 h-3" aria-hidden="true" />
                      <span>Fantôme</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Right Column: Contextual Panel (Synced Lyrics / Queue / Visualizer) */}
            <div className="lg:col-span-6 flex flex-col min-h-0 rounded-3xl bg-white/[0.05] border border-white/10 backdrop-blur-xl overflow-hidden">
              {stageTab === 'lyrics' && (
                <div className="flex-1 min-h-0 flex flex-col p-6 overflow-y-auto">
                  {lyricsLoading ? (
                    <div className="flex-1 flex flex-col justify-center gap-3 max-w-md mx-auto w-full">
                      {[1, 2, 3, 4].map((n) => (
                        <div key={n} className="h-6 rounded-lg bg-white/10 gx-shimmer" />
                      ))}
                    </div>
                  ) : lyrics.lines.length === 0 ? (
                    <div className="flex-1 flex flex-col items-center justify-center text-center px-6 space-y-2.5">
                      <MessageSquareQuote className="w-10 h-10 text-white/30" aria-hidden="true" />
                      <div className="font-display text-lg font-semibold text-white/85">
                        Aucune parole locale détectée
                      </div>
                      <p className="text-xs text-white/55 max-w-sm leading-relaxed">
                        GOATEX MUSIC lit automatiquement les paroles intégrées aux tags audio ainsi que
                        tout fichier <code className="px-1.5 py-0.5 rounded bg-white/10">.lrc</code>{' '}
                        synchronisé placé dans le même dossier que le morceau (100 % hors ligne).
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-4 py-8">
                      <div className="text-[10px] font-mono-studio uppercase tracking-[0.2em] text-white/45 mb-4">
                        {lyrics.synced ? 'Paroles synchronisées (.lrc)' : 'Paroles locales'}
                      </div>
                      {lyrics.lines.map((line, i) => {
                        const isActive = lyrics.synced && i === activeLyricIdx;
                        const isPast = lyrics.synced && i < activeLyricIdx;
                        return (
                          <button
                            key={i}
                            ref={isActive ? activeLyricRef : undefined}
                            type="button"
                            disabled={!lyrics.synced || line.time === undefined}
                            onClick={() => line.time !== undefined && seek(line.time)}
                            className={`block w-full text-left font-display transition-all duration-300 ${
                              lyrics.synced ? 'cursor-pointer' : 'cursor-default'
                            } ${
                              isActive
                                ? 'text-2xl sm:text-3xl font-bold text-white scale-[1.01] origin-left'
                                : isPast
                                  ? 'text-lg sm:text-xl font-semibold text-white/35 hover:text-white/70'
                                  : 'text-lg sm:text-xl font-semibold text-white/60 hover:text-white/90'
                            }`}
                          >
                            {line.text}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {stageTab === 'queue' && (
                <div className="flex-1 min-h-0 flex flex-col p-5 overflow-y-auto space-y-1.5">
                  <div className="text-[11px] font-mono-studio uppercase tracking-[0.18em] text-white/50 pb-2">
                    À suivre ({queue.length})
                  </div>
                  {queue.length === 0 ? (
                    <div className="flex-1 flex items-center justify-center text-xs text-white/45">
                      La file d’attente est vide.
                    </div>
                  ) : (
                    queue.map((item, idx) => {
                      const tr = tracks.find((t) => t.id === item.trackId);
                      const gh = item.ghostId
                        ? ghostClips.find((g) => g.id === item.ghostId)
                        : null;
                      const current = idx === queueIndex;
                      return (
                        <button
                          key={`${item.trackId}-${item.ghostId || 't'}-${idx}`}
                          type="button"
                          onClick={() => void playQueueIndex(idx)}
                          className={`cursor-pointer w-full flex items-center gap-3 p-2.5 rounded-2xl text-left transition-colors ${
                            current ? 'bg-white/15 text-white' : 'hover:bg-white/8 text-white/75'
                          }`}
                        >
                          <ArtworkCover
                            src={tr?.coverDataUrl}
                            label={gh ? gh.name : tr?.title || 'Piste'}
                            sizeClass="w-10 h-10"
                            roundedClass="rounded-xl"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-semibold truncate">
                              {gh ? gh.name : tr?.title}
                            </div>
                            <div className="text-[11px] text-white/55 truncate">
                              {gh ? 'Clip Fantôme' : tr?.artist}
                            </div>
                          </div>
                          {tr && (
                            <span className="font-mono-studio text-[10px] text-white/45">
                              {formatTime(tr.duration)}
                            </span>
                          )}
                        </button>
                      );
                    })
                  )}
                </div>
              )}

              {stageTab === 'visualizer' && (
                <div className="flex-1 min-h-0 flex flex-col p-4">
                  <div className="flex items-center justify-between pb-3">
                    <span className="text-[11px] font-mono-studio uppercase tracking-[0.18em] text-white/55">
                      Analyseur Acoustique Temps Réel
                    </span>
                    <div className="inline-flex p-0.5 rounded-full bg-white/8 border border-white/10">
                      {(
                        [
                          { id: 'hybrid', label: 'Hybride' },
                          { id: 'radial', label: 'Radial' },
                          { id: 'scope', label: 'Scope' },
                        ] as { id: VizMode; label: string }[]
                      ).map((v) => (
                        <button
                          key={v.id}
                          type="button"
                          onClick={() => setVizMode(v.id)}
                          className={`cursor-pointer px-2.5 py-0.5 rounded-full text-[11px] ${
                            vizMode === v.id ? 'bg-white text-[#070A12] font-semibold' : 'text-white/65'
                          }`}
                        >
                          {v.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div ref={canvasWrapRef} className="flex-1 min-h-0">
                    <canvas ref={canvasRef} className="w-full h-full block" />
                  </div>
                </div>
              )}

              {/* Bottom Sound Alchemy Quick Switcher Bar */}
              <div className="px-4 py-3 border-t border-white/10 bg-black/20 flex items-center gap-2 overflow-x-auto">
                <Sliders className="w-3.5 h-3.5 text-white/50 shrink-0" aria-hidden="true" />
                {BUILTIN_SOUND_MODES.slice(0, 6).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => selectSoundMode(m.id, true)}
                    className={`cursor-pointer shrink-0 px-2.5 py-1 rounded-full text-[11px] border transition-colors ${
                      activeModeId === m.id
                        ? 'bg-white text-[#070A12] border-white font-semibold'
                        : 'bg-white/6 border-white/12 text-white/75 hover:bg-white/14'
                    }`}
                  >
                    {m.name}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </motion.div>
  );
};
