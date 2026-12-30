import React, { useEffect, useMemo, useRef } from 'react';
import {
  History,
  Maximize2,
  Pause,
  Play,
  Repeat,
  SkipBack,
  SkipForward,
  Sparkles,
  X,
} from 'lucide-react';
import { audioEngine } from '../audio/AudioEngine';
import { getPlatform } from '../platform/bridge';
import { useStudioStore } from '../store/useStudioStore';
import { formatTime } from '../utils/time';
import { ArtworkCover } from './ArtworkCover';
import { GoatexLogo } from './GoatexLogo';
import { VideoSurface } from './VideoSurface';

export const CapsuleView: React.FC = () => {
  const tracks = useStudioStore((s) => s.tracks);
  const currentTrackId = useStudioStore((s) => s.currentTrackId);
  const isPlaying = useStudioStore((s) => s.isPlaying);
  const currentTime = useStudioStore((s) => s.currentTime);
  const duration = useStudioStore((s) => s.duration);
  const speed = useStudioStore((s) => s.speed);
  const loop = useStudioStore((s) => s.loop);
  const captureLookbackSec = useStudioStore((s) => s.captureLookbackSec);
  const resolvedTheme = useStudioStore((s) => s.resolvedTheme);

  const togglePlay = useStudioStore((s) => s.togglePlay);
  const prevTrack = useStudioStore((s) => s.prevTrack);
  const nextTrack = useStudioStore((s) => s.nextTrack);
  const toggleLoopEnabled = useStudioStore((s) => s.toggleLoopEnabled);
  const triggerInstantCapture = useStudioStore((s) => s.triggerInstantCapture);
  const setInterfaceMode = useStudioStore((s) => s.setInterfaceMode);
  const seek = useStudioStore((s) => s.seek);
  const updateStatus = useStudioStore((s) => s.updateStatus);
  const applyUpdate = useStudioStore((s) => s.applyUpdate);

  const miniCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const track = useMemo(
    () => tracks.find((t) => t.id === currentTrackId) || null,
    [tracks, currentTrackId]
  );

  useEffect(() => {
    const drawSpectrum = (active: boolean) => {
      const canvas = miniCanvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);
      const fft = active ? audioEngine.getFrequencyData() : null;
      const bars = 20;
      const bw = w / bars;
      for (let i = 0; i < bars; i++) {
        const mag = fft ? (fft[i * 4] || 0) / 255 : 0;
        const bh = Math.max(2, mag * (h - 2));
        ctx.fillStyle =
          mag > 0.72
            ? resolvedTheme === 'dark'
              ? '#38E8FF'
              : '#0057FF'
            : resolvedTheme === 'dark'
              ? '#2F7BFF'
              : '#0284C7';
        ctx.fillRect(i * bw + 1, h - bh, Math.max(2, bw - 2), bh);
      }
    };

    if (!isPlaying) {
      drawSpectrum(false);
      return;
    }

    let raf = 0;
    const draw = () => {
      drawSpectrum(true);
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [resolvedTheme, isPlaying]);

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <div className="h-screen w-screen bg-[var(--bg-canvas)] border border-[var(--border-strong)] flex flex-col justify-between p-3 select-none app-drag overflow-hidden">
      {/* Top Row: Official White-Backed GOATEX Badge + Track + Mini Spectrum + Restore */}
      <div className="flex items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          {track ? (
            track.isVideo ? (
              <div className="w-14 h-9 rounded-xl overflow-hidden shrink-0 border border-[var(--border-subtle)] bg-black">
                <VideoSurface slotId="capsule" priority={5} fit="cover" />
              </div>
            ) : (
              <ArtworkCover
                src={track.coverDataUrl}
                label={track.title}
                sizeClass="w-9 h-9"
                roundedClass="rounded-xl"
              />
            )
          ) : (
            <GoatexLogo variant="capsule" />
          )}
          <div className="min-w-0 flex-1">
            <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
              {track ? track.title : 'GOATEX MUSIC'}
            </div>
            <div className="font-mono-studio text-[10px] text-[var(--text-muted)] truncate">
              {formatTime(currentTime)} / {formatTime(duration)} • {speed.toFixed(2)}x
            </div>
          </div>
        </div>

        <canvas
          ref={miniCanvasRef}
          width={76}
          height={24}
          className="rounded-md bg-[var(--bg-well)] border border-[var(--border-subtle)] shrink-0"
        />

        <div className="flex items-center gap-1 app-no-drag shrink-0">
          {updateStatus.state === 'ready' && (
            <button
              type="button"
              onClick={() => void applyUpdate()}
              title={`Mettre à jour (${updateStatus.availableVersion || 'nouvelle'})`}
              className="cursor-pointer flex items-center gap-1 px-2 py-1 rounded-full text-[10px] font-semibold gx-btn-primary"
            >
              <Sparkles className="w-3 h-3" aria-hidden="true" />
              <span>MàJ</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => void setInterfaceMode('studio')}
            title="Revenir à GOATEX MUSIC"
            aria-label="Restaurer la fenêtre principale"
            className="cursor-pointer p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--accent)] hover:bg-[var(--bg-surface-hover)]"
          >
            <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => getPlatform().windowClose()}
            aria-label="Fermer"
            className="cursor-pointer p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-white hover:bg-red-600"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Scrub Progress */}
      <div
        onPointerDown={(e) => {
          if (!duration) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          const rect = e.currentTarget.getBoundingClientRect();
          seek(Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width))) * duration);
        }}
        onPointerMove={(e) => {
          if (!duration || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
          const rect = e.currentTarget.getBoundingClientRect();
          seek(Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width))) * duration);
        }}
        onPointerUp={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
        }}
        className="app-no-drag touch-none h-2 w-full rounded-full bg-[var(--bg-well)] overflow-hidden cursor-pointer relative"
      >
        {duration > 0 && loop.enabled && loop.end > loop.start && (
          <div
            className="absolute top-0 bottom-0 bg-[var(--amber)]/55"
            style={{
              left: `${(loop.start / duration) * 100}%`,
              width: `${((loop.end - loop.start) / duration) * 100}%`,
            }}
          />
        )}
        <div
          className="h-full bg-[var(--accent)] transition-[width] duration-75"
          style={{ width: `${progressPct}%` }}
        />
      </div>

      {/* Bottom Controls */}
      <div className="flex items-center justify-between gap-2 app-no-drag">
        <div className="flex items-center gap-1.5">
          <GoatexLogo variant="capsule" className="mr-1" />
          <button
            type="button"
            onClick={() => void prevTrack()}
            aria-label="Précédent"
            className="cursor-pointer gx-btn p-1.5 rounded-full"
          >
            <SkipBack className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={togglePlay}
            aria-label={isPlaying ? 'Pause' : 'Lecture'}
            className="cursor-pointer gx-btn-primary w-8 h-8 rounded-full flex items-center justify-center"
          >
            {isPlaying ? (
              <Pause className="w-3.5 h-3.5 text-white" fill="currentColor" aria-hidden="true" />
            ) : (
              <Play className="w-3.5 h-3.5 ml-0.5 text-white" fill="currentColor" aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            onClick={() => void nextTrack()}
            aria-label="Suivant"
            className="cursor-pointer gx-btn p-1.5 rounded-full"
          >
            <SkipForward className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={toggleLoopEnabled}
            className={`cursor-pointer flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-mono-studio border ${loop.enabled
                ? 'bg-[var(--amber)] text-white border-[var(--amber)] font-bold'
                : 'gx-btn text-[var(--text-secondary)]'
              }`}
          >
            <Repeat className="w-3 h-3" aria-hidden="true" />
            <span>A–B</span>
          </button>

          <button
            type="button"
            onClick={triggerInstantCapture}
            className="cursor-pointer flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-mono-studio bg-[var(--crimson)]/12 border border-[var(--crimson)]/35 text-[var(--crimson)]"
          >
            <History className="w-3 h-3" aria-hidden="true" />
            <span>-{captureLookbackSec}s</span>
          </button>
        </div>
      </div>
    </div>
  );
};
