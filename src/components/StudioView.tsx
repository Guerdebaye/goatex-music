import React, { useMemo } from 'react';
import { AudioWaveform, FileAudio, Play } from 'lucide-react';
import { useStudioStore } from '../store/useStudioStore';
import { formatTime } from '../utils/time';
import { ArtworkCover } from './ArtworkCover';
import { GoatexFox } from './GoatexFox';
import { LoopCutPanel } from './LoopCutPanel';
import { WaveformDeck } from './WaveformDeck';

export const StudioView: React.FC = () => {
  const tracks = useStudioStore((s) => s.tracks);
  const currentTrackId = useStudioStore((s) => s.currentTrackId);
  const loopEnabled = useStudioStore((s) => s.loop.enabled);
  const waveformLoading = useStudioStore((s) => s.waveformLoading);
  const playTrack = useStudioStore((s) => s.playTrack);
  const importFiles = useStudioStore((s) => s.importFiles);

  const currentTrack = useMemo(
    () => tracks.find((t) => t.id === currentTrackId) || null,
    [tracks, currentTrackId]
  );

  return (
    <div className="h-full overflow-y-auto px-6 lg:px-8 py-6 space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex items-center gap-3.5">
          <div className="hidden sm:flex w-11 h-11 items-center justify-center shrink-0">
            <GoatexFox
              expr={waveformLoading ? 'loading' : loopEnabled ? 'focus' : 'coding'}
              className="w-full h-full drop-shadow-[0_2px_6px_rgba(0,0,0,0.24)]"
            />
          </div>
          <div>
            <div className="flex items-center gap-2 text-[11px] font-mono-studio uppercase tracking-[0.18em] text-[var(--accent)] font-semibold">
              <AudioWaveform className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Atelier de Précision GOATEX</span>
            </div>
            <h1 className="font-display text-3xl font-bold text-[var(--text-primary)] mt-0.5">
              Studio A–B &amp; Découpe
            </h1>
          </div>
        </div>

        {currentTrack && (
          <div className="flex items-center gap-2.5 gx-surface rounded-full pl-1.5 pr-3.5 py-1.5">
            <ArtworkCover
              src={currentTrack.coverDataUrl}
              label={currentTrack.title}
              sizeClass="w-7 h-7"
              roundedClass="rounded-full"
            />
            <span className="text-xs font-semibold text-[var(--text-primary)] max-w-[200px] truncate">
              {currentTrack.title}
            </span>
            <span className="font-mono-studio text-[10px] text-[var(--accent)]">
              {currentTrack.format}
            </span>
          </div>
        )}
      </div>

      {/* Precision Zoomable Waveform & A-B Loop / Cut Console */}
      <WaveformDeck />
      <LoopCutPanel />

      {/* Quick Track Selector Strip for Instant Studio Switching */}
      <section className="space-y-2.5 pb-6">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-sm font-bold uppercase tracking-wider text-[var(--text-muted)]">
            Charger un autre morceau dans l’Atelier ({tracks.length})
          </h2>
          {tracks.length === 0 && (
            <button
              type="button"
              onClick={() => void importFiles()}
              className="cursor-pointer gx-btn-primary flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold"
            >
              <FileAudio className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Importer audio</span>
            </button>
          )}
        </div>

        {tracks.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {tracks.slice(0, 12).map((t) => {
              const active = t.id === currentTrackId;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => void playTrack(t.id)}
                  className={`cursor-pointer flex items-center gap-2.5 p-2 rounded-2xl border text-left transition-colors ${
                    active
                      ? 'bg-[var(--accent-soft)] border-[var(--accent-border)]'
                      : 'gx-surface hover:border-[var(--border-strong)]'
                  }`}
                >
                  <ArtworkCover
                    src={t.coverDataUrl}
                    label={t.title}
                    sizeClass="w-9 h-9"
                    roundedClass="rounded-xl"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
                      {t.title}
                    </div>
                    <div className="text-[10px] text-[var(--text-secondary)] truncate">
                      {t.artist}
                    </div>
                  </div>
                  <span className="font-mono-studio text-[10px] text-[var(--text-muted)]">
                    {formatTime(t.duration)}
                  </span>
                  <Play className="w-3 h-3 text-[var(--accent)] shrink-0" aria-hidden="true" />
                </button>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
