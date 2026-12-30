import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  AudioWaveform,
  Gauge,
  Ghost,
  Heart,
  ListOrdered,
  Lock,
  Maximize2,
  MessageSquareQuote,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Unlock,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { audioEngine } from '../audio/AudioEngine';
import { SPEED_PRESETS } from '../audio/presets';
import { useStudioStore } from '../store/useStudioStore';
import { getAlbumKey } from '../utils/library';
import { clamp, formatTime } from '../utils/time';
import { ArtworkCover } from './ArtworkCover';
import { VideoSurface } from './VideoSurface';

export const PlayerDock: React.FC = () => {
  const tracks = useStudioStore((s) => s.tracks);
  const ghostClips = useStudioStore((s) => s.ghostClips);
  const currentTrackId = useStudioStore((s) => s.currentTrackId);
  const activeGhostId = useStudioStore((s) => s.activeGhostId);
  const isPlaying = useStudioStore((s) => s.isPlaying);
  const currentTime = useStudioStore((s) => s.currentTime);
  const duration = useStudioStore((s) => s.duration);
  const volume = useStudioStore((s) => s.volume);
  const muted = useStudioStore((s) => s.muted);
  const shuffle = useStudioStore((s) => s.shuffle);
  const repeat = useStudioStore((s) => s.repeat);
  const speed = useStudioStore((s) => s.speed);
  const preservesPitch = useStudioStore((s) => s.preservesPitch);
  const loop = useStudioStore((s) => s.loop);
  const ramp = useStudioStore((s) => s.ramp);
  const queue = useStudioStore((s) => s.queue);
  const queueIndex = useStudioStore((s) => s.queueIndex);
  const navHistory = useStudioStore((s) => s.navHistory);
  const navIndex = useStudioStore((s) => s.navIndex);
  const resolvedTheme = useStudioStore((s) => s.resolvedTheme);

  const togglePlay = useStudioStore((s) => s.togglePlay);
  const playQueueIndex = useStudioStore((s) => s.playQueueIndex);
  const nextTrack = useStudioStore((s) => s.nextTrack);
  const prevTrack = useStudioStore((s) => s.prevTrack);
  const seek = useStudioStore((s) => s.seek);
  const setVolume = useStudioStore((s) => s.setVolume);
  const toggleMute = useStudioStore((s) => s.toggleMute);
  const toggleShuffle = useStudioStore((s) => s.toggleShuffle);
  const cycleRepeat = useStudioStore((s) => s.cycleRepeat);
  const setSpeed = useStudioStore((s) => s.setSpeed);
  const setPreservesPitch = useStudioStore((s) => s.setPreservesPitch);
  const toggleTrackFavorite = useStudioStore((s) => s.toggleTrackFavorite);
  const toggleLoopEnabled = useStudioStore((s) => s.toggleLoopEnabled);
  const setStageOpen = useStudioStore((s) => s.setStageOpen);
  const openArtist = useStudioStore((s) => s.openArtist);
  const openAlbum = useStudioStore((s) => s.openAlbum);
  const navigate = useStudioStore((s) => s.navigate);

  const [speedOpen, setSpeedOpen] = useState(false);
  const [queueOpen, setQueueOpen] = useState(false);
  const [hoverSeek, setHoverSeek] = useState<{ ratio: number; time: number } | null>(null);

  const speedBoxRef = useRef<HTMLDivElement | null>(null);
  const queueBoxRef = useRef<HTMLDivElement | null>(null);
  const vuCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const currentTrack = useMemo(
    () => tracks.find((t) => t.id === currentTrackId) || null,
    [tracks, currentTrackId]
  );
  const activeGhost = useMemo(
    () => ghostClips.find((g) => g.id === activeGhostId) || null,
    [ghostClips, activeGhostId]
  );
  const curSection = navHistory[navIndex]?.section || 'home';

  useEffect(() => {
    if (!speedOpen && !queueOpen) return;
    const onDown = (e: MouseEvent) => {
      if (speedOpen && speedBoxRef.current && !speedBoxRef.current.contains(e.target as Node)) {
        setSpeedOpen(false);
      }
      if (queueOpen && queueBoxRef.current && !queueBoxRef.current.contains(e.target as Node)) {
        setQueueOpen(false);
      }
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [speedOpen, queueOpen]);

  // Subtle 60fps Stereo VU Meter (adaptive to light/dark theme, paused when idle)
  useEffect(() => {
    const drawFrame = (holdL: number, holdR: number, peakL: number, peakR: number) => {
      const canvas = vuCanvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);
      const offColor = resolvedTheme === 'dark' ? 'rgba(255,255,255,0.1)' : 'rgba(15,26,42,0.12)';
      const drawRow = (level: number, peak: number, y: number) => {
        const segs = 16;
        const sw = w / segs;
        const lit = Math.round(level * segs);
        const pk = Math.min(segs - 1, Math.floor(peak * segs));
        for (let i = 0; i < segs; i++) {
          const r = i / segs;
          const col = r > 0.85 ? '#EF4444' : r > 0.65 ? '#F59E0B' : '#2F7BFF';
          ctx.fillStyle = i < lit || (peak > 0.04 && i === pk) ? col : offColor;
          ctx.fillRect(i * sw, y, Math.max(2, sw - 1.5), 5);
        }
      };
      drawRow(holdL, peakL, 2);
      drawRow(holdR, peakR, 10);
    };

    if (!isPlaying) {
      drawFrame(0, 0, 0, 0);
      return;
    }

    let raf = 0;
    let holdL = 0;
    let holdR = 0;
    const draw = () => {
      const m = audioEngine.getMeters();
      holdL = Math.max(m.leftRms, holdL * 0.91);
      holdR = Math.max(m.rightRms, holdR * 0.91);
      drawFrame(holdL, holdR, m.leftPeak, m.rightPeak);
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [resolvedTheme, isPlaying]);

  const scrubFromClientX = (el: HTMLDivElement, clientX: number) => {
    if (!duration) return;
    const rect = el.getBoundingClientRect();
    const ratio = clamp((clientX - rect.left) / Math.max(1, rect.width), 0, 1);
    seek(ratio * duration);
  };

  const progressPct = duration > 0 ? clamp((currentTime / duration) * 100, 0, 100) : 0;

  return (
    <footer className="shrink-0 gx-glass border-t border-[var(--border-subtle)] relative z-30">
      {/* Contextual Active A-B Loop Banner when browsing outside Studio */}
      {loop.enabled && curSection !== 'studio' && (
        <div className="px-4 py-1 bg-[var(--amber-soft)] border-b border-[var(--amber)]/30 flex items-center justify-between text-[11px]">
          <div className="flex items-center gap-2 font-mono-studio text-[var(--amber)]">
            <Repeat className="w-3.5 h-3.5" aria-hidden="true" />
            <span>
              Boucle A–B active : {formatTime(loop.start, true)} → {formatTime(loop.end, true)}
              {ramp.enabled ? ` • Rampe ${speed.toFixed(2)}x` : ''}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => navigate('studio')}
              className="cursor-pointer font-medium text-[var(--text-primary)] hover:underline"
            >
              Ouvrir l’Atelier
            </button>
            <button
              type="button"
              onClick={toggleLoopEnabled}
              className="cursor-pointer font-mono-studio text-[10px] px-2 py-0.5 rounded bg-[var(--amber)] text-white"
            >
              Arrêter
            </button>
          </div>
        </div>
      )}

      {/* Interactive Hover-Thickening Scrub Progress Strip (supports mouse & touch drag) */}
      <div
        onPointerDown={(e) => {
          if (!duration) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          scrubFromClientX(e.currentTarget, e.clientX);
        }}
        onPointerMove={(e) => {
          if (!duration) return;
          const rect = e.currentTarget.getBoundingClientRect();
          const ratio = clamp((e.clientX - rect.left) / Math.max(1, rect.width), 0, 1);
          setHoverSeek({ ratio, time: ratio * duration });
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            seek(ratio * duration);
          }
        }}
        onPointerUp={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
        }}
        onMouseLeave={() => setHoverSeek(null)}
        className="group/prog touch-none h-4 -mt-2 flex items-center cursor-pointer relative px-0"
        role="slider"
        aria-label="Position de lecture"
        aria-valuemin={0}
        aria-valuemax={Math.round(duration)}
        aria-valuenow={Math.round(currentTime)}
      >
        <div className="w-full h-[3px] group-hover/prog:h-[6px] transition-[height] duration-150 bg-[var(--border-subtle)] relative overflow-hidden">
          {/* A-B Loop Highlight Span */}
          {duration > 0 && loop.end > loop.start && loop.enabled && (
            <div
              className="absolute top-0 bottom-0 bg-[var(--amber)]/55"
              style={{
                left: `${(loop.start / duration) * 100}%`,
                width: `${((loop.end - loop.start) / duration) * 100}%`,
              }}
            />
          )}
          {/* Active Progress Fill */}
          <div
            className="h-full bg-[var(--accent)] transition-[width] duration-75"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        {hoverSeek && (
          <div
            className="pointer-events-none absolute -top-7 -translate-x-1/2 px-2 py-0.5 rounded-md gx-elevated font-mono-studio text-[10px] text-[var(--text-primary)]"
            style={{ left: `${clamp(hoverSeek.ratio * 100, 4, 96)}%` }}
          >
            {formatTime(hoverSeek.time)}
          </div>
        )}
      </div>

      {/* Mobile Touch Mini-Player (< md) */}
      <div className="md:hidden h-[64px] px-3 flex items-center justify-between gap-2.5">
        <div
          onClick={() => currentTrack && setStageOpen(true)}
          className="cursor-pointer flex items-center gap-2.5 min-w-0 flex-1"
        >
          {currentTrack?.isVideo ? (
            <div className="w-14 h-10 rounded-xl overflow-hidden shrink-0 border border-[var(--border-subtle)] bg-black">
              <VideoSurface slotId="dock-mobile" priority={3} fit="cover" />
            </div>
          ) : (
            <ArtworkCover
              src={currentTrack?.coverDataUrl}
              label={currentTrack?.title || 'GOATEX'}
              sizeClass="w-11 h-11"
              roundedClass="rounded-xl"
            />
          )}
          <div className="min-w-0 flex-1">
            <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
              {activeGhost ? activeGhost.name : currentTrack ? currentTrack.title : 'Prêt à écouter'}
            </div>
            <div className="text-[11px] text-[var(--text-secondary)] truncate">
              {currentTrack ? currentTrack.artist : 'Scanner ou importer audio'}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {currentTrack && (
            <button
              type="button"
              onClick={() => toggleTrackFavorite(currentTrack.id)}
              aria-label="Favori"
              className={`cursor-pointer p-2 rounded-full ${
                currentTrack.isFavorite ? 'text-[var(--crimson)]' : 'text-[var(--text-muted)]'
              }`}
            >
              <Heart
                className="w-4 h-4"
                fill={currentTrack.isFavorite ? 'currentColor' : 'none'}
                aria-hidden="true"
              />
            </button>
          )}
          <button
            type="button"
            onClick={togglePlay}
            aria-label={isPlaying ? 'Pause' : 'Lecture'}
            className="cursor-pointer gx-btn-primary w-10 h-10 rounded-full flex items-center justify-center"
          >
            {isPlaying ? (
              <Pause className="w-4 h-4 text-white" fill="currentColor" aria-hidden="true" />
            ) : (
              <Play className="w-4 h-4 ml-0.5 text-white" fill="currentColor" aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            onClick={() => void nextTrack()}
            aria-label="Morceau suivant"
            className="cursor-pointer p-2 rounded-full text-[var(--text-primary)]"
          >
            <SkipForward className="w-4 h-4" fill="currentColor" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Main Desktop Dock Controls (>= md) */}
      <div className="hidden md:flex h-[74px] px-4 items-center justify-between gap-4">
        {/* Left: Living Artwork & Clickable Track Meta */}
        <div className="flex items-center gap-3 w-[270px] lg:w-[320px] min-w-0">
          <motion.button
            type="button"
            whileHover={{ scale: 1.04 }}
            whileTap={{ scale: 0.96 }}
            onClick={() => currentTrack && setStageOpen(true)}
            aria-label="Ouvrir le lecteur plein écran GOATEX Stage"
            title={currentTrack?.isVideo ? 'Afficher la vidéo en grand (GOATEX Stage)' : 'Ouvrir GOATEX Stage (Plein écran)'}
            className="cursor-pointer shrink-0 relative rounded-xl overflow-hidden"
            style={{
              boxShadow: currentTrack
                ? '0 6px 20px rgba(var(--artwork-rgb), 0.32)'
                : undefined,
            }}
          >
            {currentTrack?.isVideo ? (
              <div className="w-16 h-11 rounded-xl overflow-hidden border border-[var(--border-subtle)] bg-black">
                <VideoSurface slotId="dock-desktop" priority={2} fit="cover" />
              </div>
            ) : (
              <ArtworkCover
                src={currentTrack?.coverDataUrl}
                label={currentTrack?.title || 'GOATEX'}
                sizeClass="w-12 h-12"
                roundedClass="rounded-xl"
              />
            )}
          </motion.button>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  currentTrack && openAlbum(getAlbumKey(currentTrack.album, currentTrack.artist))
                }
                className="cursor-pointer text-[13px] font-semibold text-[var(--text-primary)] hover:text-[var(--accent)] truncate text-left"
              >
                {activeGhost
                  ? activeGhost.name
                  : currentTrack
                    ? currentTrack.title
                    : 'Prêt à écouter'}
              </button>
              {activeGhost && (
                <span className="shrink-0 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-[var(--cyan-soft)] text-[var(--cyan)] font-mono-studio text-[9px]">
                  <Ghost className="w-2.5 h-2.5" aria-hidden="true" />
                  FANTÔME
                </span>
              )}
            </div>
            <div className="text-xs text-[var(--text-secondary)] truncate mt-0.5">
              {currentTrack ? (
                <button
                  type="button"
                  onClick={() => openArtist(currentTrack.artist)}
                  className="cursor-pointer hover:text-[var(--accent)] hover:underline truncate"
                >
                  {currentTrack.artist}
                </button>
              ) : (
                'Importe un fichier audio local'
              )}
            </div>
          </div>

          {currentTrack && (
            <motion.button
              type="button"
              whileTap={{ scale: 0.82 }}
              onClick={() => toggleTrackFavorite(currentTrack.id)}
              aria-label={currentTrack.isFavorite ? 'Retirer des favoris' : 'Ajouter aux favoris'}
              className={`cursor-pointer p-2 rounded-full transition-colors ${
                currentTrack.isFavorite
                  ? 'text-[var(--crimson)] bg-[var(--crimson)]/10'
                  : 'text-[var(--text-muted)] hover:text-[var(--crimson)] hover:bg-[var(--bg-surface-hover)]'
              }`}
            >
              <Heart
                className="w-4 h-4"
                fill={currentTrack.isFavorite ? 'currentColor' : 'none'}
                aria-hidden="true"
              />
            </motion.button>
          )}
        </div>

        {/* Center: Clean Editorial Transport + Monospace Timecode */}
        <div className="flex flex-col items-center gap-1">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={toggleShuffle}
              aria-label="Lecture aléatoire"
              className={`cursor-pointer p-2 rounded-full transition-colors ${
                shuffle
                  ? 'text-[var(--accent)] bg-[var(--accent-soft)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]'
              }`}
            >
              <Shuffle className="w-3.5 h-3.5" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => void prevTrack()}
              aria-label="Morceau précédent"
              title="Morceau précédent (P, Maj+← ou Ctrl+←)"
              className="cursor-pointer p-2 rounded-full text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] transition-colors"
            >
              <SkipBack className="w-4 h-4" fill="currentColor" aria-hidden="true" />
            </button>

            <motion.button
              type="button"
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.94 }}
              onClick={togglePlay}
              aria-label={isPlaying ? 'Mettre en pause' : 'Lire'}
              title={isPlaying ? 'Mettre en pause (Espace)' : 'Lire (Espace)'}
              className="cursor-pointer gx-btn-primary w-10 h-10 rounded-full flex items-center justify-center mx-1"
            >
              {isPlaying ? (
                <Pause className="w-4 h-4 text-white" fill="currentColor" aria-hidden="true" />
              ) : (
                <Play className="w-4 h-4 ml-0.5 text-white" fill="currentColor" aria-hidden="true" />
              )}
            </motion.button>

            <button
              type="button"
              onClick={() => void nextTrack()}
              aria-label="Morceau suivant"
              title="Morceau suivant (N, Maj+→ ou Ctrl+→)"
              className="cursor-pointer p-2 rounded-full text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] transition-colors"
            >
              <SkipForward className="w-4 h-4" fill="currentColor" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={cycleRepeat}
              aria-label="Mode de répétition"
              className={`cursor-pointer p-2 rounded-full transition-colors ${
                repeat !== 'off'
                  ? 'text-[var(--accent)] bg-[var(--accent-soft)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]'
              }`}
            >
              {repeat === 'one' ? (
                <Repeat1 className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <Repeat className="w-3.5 h-3.5" aria-hidden="true" />
              )}
            </button>
          </div>

          <div className="font-mono-studio text-[10px] text-[var(--text-muted)] flex items-center gap-1.5">
            <span className="text-[var(--text-secondary)]">{formatTime(currentTime)}</span>
            <span>/</span>
            <span>{formatTime(duration)}</span>
          </div>
        </div>

        {/* Right: Lyrics, Studio, Queue, Speed/Pitch, Volume, VU & Stage Expand */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setStageOpen(true, 'lyrics')}
            title="Paroles (tags & fichiers .lrc)"
            aria-label="Afficher les paroles"
            className="cursor-pointer p-2 rounded-xl text-[var(--text-secondary)] hover:text-[var(--accent)] hover:bg-[var(--bg-surface-hover)] transition-colors"
          >
            <MessageSquareQuote className="w-4 h-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => navigate('studio')}
            title="Atelier A–B & Découpe"
            aria-label="Ouvrir l'atelier A-B et découpe"
            className={`cursor-pointer p-2 rounded-xl transition-colors ${
              loop.enabled || curSection === 'studio'
                ? 'text-[var(--amber)] bg-[var(--amber-soft)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]'
            }`}
          >
            <AudioWaveform className="w-4 h-4" aria-hidden="true" />
          </button>

          {/* Queue Popover */}
          <div className="relative" ref={queueBoxRef}>
            <button
              type="button"
              onClick={() => setQueueOpen((v) => !v)}
              title="File d'attente"
              aria-label="Afficher la file d'attente"
              className={`cursor-pointer p-2 rounded-xl transition-colors ${
                queueOpen
                  ? 'text-[var(--accent)] bg-[var(--accent-soft)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]'
              }`}
            >
              <ListOrdered className="w-4 h-4" aria-hidden="true" />
            </button>

            {queueOpen && (
              <div className="absolute bottom-12 right-0 w-72 max-h-80 gx-elevated rounded-2xl p-3 z-50 flex flex-col">
                <div className="text-[11px] font-mono-studio uppercase tracking-wider text-[var(--text-muted)] pb-2 border-b border-[var(--border-subtle)]">
                  File d’attente ({queue.length})
                </div>
                <div className="overflow-y-auto mt-2 space-y-1">
                  {queue.length === 0 ? (
                    <p className="text-xs text-[var(--text-muted)] py-5 text-center">File vide</p>
                  ) : (
                    queue.map((item, idx) => {
                      const isCurrent = idx === queueIndex;
                      const tr = tracks.find((t) => t.id === item.trackId);
                      const gh = item.ghostId
                        ? ghostClips.find((g) => g.id === item.ghostId)
                        : null;
                      return (
                        <button
                          key={`${item.trackId}-${item.ghostId || 't'}-${idx}`}
                          type="button"
                          onClick={() => {
                            void playQueueIndex(idx);
                            setQueueOpen(false);
                          }}
                          className={`cursor-pointer w-full flex items-center gap-2 px-2.5 py-1.5 rounded-xl text-left text-xs ${
                            isCurrent
                              ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-semibold'
                              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          <span className="font-mono-studio text-[10px] opacity-60 w-4">{idx + 1}</span>
                          {gh && <Ghost className="w-3 h-3 text-[var(--cyan)] shrink-0" aria-hidden="true" />}
                          <span className="truncate flex-1">{gh ? gh.name : tr?.title || 'Piste'}</span>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Speed & Pitch Lock Popover */}
          <div className="relative" ref={speedBoxRef}>
            <button
              type="button"
              onClick={() => setSpeedOpen((v) => !v)}
              title="Vitesse de lecture & Pitch Lock"
              className={`cursor-pointer flex items-center gap-1 px-2.5 py-1.5 rounded-full font-mono-studio text-[11px] border transition-colors ${
                Math.abs(speed - 1.0) > 0.01 || ramp.enabled
                  ? 'bg-[var(--accent-soft)] border-[var(--accent-border)] text-[var(--accent)] font-semibold'
                  : 'gx-btn text-[var(--text-secondary)]'
              }`}
            >
              <Gauge className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{speed.toFixed(2)}x</span>
              {preservesPitch ? (
                <Lock className="w-2.5 h-2.5 text-[var(--cyan)]" aria-hidden="true" />
              ) : (
                <Unlock className="w-2.5 h-2.5 text-[var(--crimson)]" aria-hidden="true" />
              )}
            </button>

            {speedOpen && (
              <div className="absolute bottom-12 right-0 w-72 gx-elevated rounded-2xl p-4 z-50 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-mono-studio uppercase tracking-wider text-[var(--text-muted)]">
                    Vitesse &amp; Pitch
                  </span>
                  <button
                    type="button"
                    onClick={() => setSpeed(1.0)}
                    className="cursor-pointer text-[11px] font-mono-studio text-[var(--accent)] hover:underline"
                  >
                    Reset 1.00x
                  </button>
                </div>

                <div className="flex items-center gap-2.5">
                  <input
                    type="range"
                    min={0.25}
                    max={3.0}
                    step={0.01}
                    value={speed}
                    onChange={(e) => setSpeed(Number(e.target.value))}
                    aria-label="Vitesse de lecture"
                    className="gx-slider flex-1"
                  />
                  <span className="font-mono-studio text-xs font-bold text-[var(--accent)] w-12 text-right">
                    {speed.toFixed(2)}x
                  </span>
                </div>

                <div className="grid grid-cols-5 gap-1">
                  {SPEED_PRESETS.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setSpeed(p)}
                      className={`cursor-pointer py-1 rounded-lg text-[10px] font-mono-studio border transition-colors ${
                        Math.abs(speed - p) < 0.015
                          ? 'bg-[var(--accent)] text-white border-[var(--accent)]'
                          : 'gx-well text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {p}x
                    </button>
                  ))}
                </div>

                <div className="pt-2.5 border-t border-[var(--border-subtle)] flex items-center justify-between">
                  <div>
                    <div className="text-xs font-semibold text-[var(--text-primary)]">
                      Conserver la voix
                    </div>
                    <div className="text-[10px] text-[var(--text-muted)]">
                      {preservesPitch ? 'Vitesse Pure (pitch verrouillé)' : 'Vinyle / Nightcore (pitch libre)'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPreservesPitch(!preservesPitch)}
                    className={`cursor-pointer px-2.5 py-1 rounded-full text-[10px] font-mono-studio font-semibold border ${
                      preservesPitch
                        ? 'bg-[var(--cyan-soft)] border-[var(--cyan)]/40 text-[var(--cyan)]'
                        : 'bg-[var(--crimson)]/12 border-[var(--crimson)]/40 text-[var(--crimson)]'
                    }`}
                  >
                    {preservesPitch ? 'LOCK ON' : 'LIBRE'}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Volume */}
          <div className="hidden md:flex items-center gap-1.5 pl-1">
            <button
              type="button"
              onClick={toggleMute}
              aria-label={muted ? 'Rétablir le son' : 'Couper le son'}
              className="cursor-pointer p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              {muted || volume === 0 ? (
                <VolumeX className="w-4 h-4 text-[var(--crimson)]" aria-hidden="true" />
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
              className="gx-slider w-20"
            />
          </div>

          {/* Compact Stereo VU */}
          <canvas
            ref={vuCanvasRef}
            width={68}
            height={17}
            className="hidden xl:block ml-1 rounded-xs opacity-90"
          />

          {/* Expand Full-Screen GOATEX Stage */}
          <button
            type="button"
            onClick={() => setStageOpen(true)}
            title="Ouvrir GOATEX Stage (Lecteur immersif)"
            aria-label="Ouvrir le lecteur immersif plein écran"
            className="cursor-pointer p-2 rounded-xl text-[var(--text-secondary)] hover:text-[var(--accent)] hover:bg-[var(--bg-surface-hover)] transition-colors"
          >
            <Maximize2 className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </footer>
  );
};
