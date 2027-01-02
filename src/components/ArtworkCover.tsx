import React from 'react';
import { Disc3, Film, Play } from 'lucide-react';
import type { Playlist, Track } from '../types/audio';

const FALLBACK_TONES = [
  ['#0F1A2A', '#0057FF'],
  ['#121C2D', '#0284C7'],
  ['#1B1632', '#4F46E5'],
  ['#132528', '#0D9488'],
  ['#241720', '#E11D48'],
  ['#1F1C14', '#D97706'],
];

function hashString(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) {
    h = (h * 31 + s.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

export const PlayingBars: React.FC<{ className?: string }> = ({ className = '' }) => (
  <span className={`inline-flex items-end gap-[2px] h-3 ${className}`} aria-hidden="true">
    <span className="w-[2.5px] h-full rounded-full bg-current gx-eq-bar" style={{ animationDelay: '0ms' }} />
    <span className="w-[2.5px] h-full rounded-full bg-current gx-eq-bar" style={{ animationDelay: '180ms' }} />
    <span className="w-[2.5px] h-full rounded-full bg-current gx-eq-bar" style={{ animationDelay: '340ms' }} />
  </span>
);

interface ArtworkCoverProps {
  src?: string;
  label: string;
  sizeClass?: string;
  roundedClass?: string;
  showPlayOnHover?: boolean;
  isPlaying?: boolean;
  isVideo?: boolean;
  onPlay?: (e: React.MouseEvent) => void;
  className?: string;
}

export const ArtworkCover: React.FC<ArtworkCoverProps> = ({
  src,
  label,
  sizeClass = 'w-full aspect-square',
  roundedClass = 'rounded-xl',
  showPlayOnHover = false,
  isPlaying = false,
  isVideo = false,
  onPlay,
  className = '',
}) => {
  const pair = FALLBACK_TONES[hashString(label || 'GOATEX') % FALLBACK_TONES.length];
  const initial = (label || 'G').trim().slice(0, 2).toUpperCase();

  return (
    <div
      className={`group/art relative overflow-hidden shrink-0 border border-[var(--border-subtle)] ${sizeClass} ${roundedClass} ${className}`}
      style={
        !src
          ? { background: `linear-gradient(135deg, ${pair[0]} 0%, ${pair[1]} 100%)` }
          : undefined
      }
    >
      {src ? (
        <img
          src={src}
          alt={label}
          loading="lazy"
          decoding="async"
          draggable={false}
          className="w-full h-full object-cover transition-transform duration-300 ease-out group-hover/art:scale-[1.03]"
        />
      ) : (
        <div className="w-full h-full flex flex-col items-center justify-center text-white/90 select-none">
          <Disc3 className="w-1/3 h-1/3 opacity-30 mb-1" aria-hidden="true" />
          <span className="font-display font-bold tracking-wider text-xs opacity-75">
            {initial}
          </span>
        </div>
      )}

      {isVideo && (
        <span className="pointer-events-none absolute top-1.5 left-1.5 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-black/70 backdrop-blur-xs text-[9px] font-mono-studio font-semibold text-white border border-white/15">
          <Film className="w-2.5 h-2.5 text-[var(--accent)]" aria-hidden="true" />
          <span>VIDÉO</span>
        </span>
      )}

      {showPlayOnHover && onPlay && (
        <button
          type="button"
          onClick={onPlay}
          aria-label={`Lire ${label}`}
          className={`cursor-pointer absolute bottom-2.5 right-2.5 w-10 h-10 rounded-full gx-btn-primary flex items-center justify-center transition-all duration-200 ${
            isPlaying
              ? 'opacity-100 translate-y-0'
              : 'opacity-0 translate-y-2 group-hover/art:opacity-100 group-hover/art:translate-y-0'
          }`}
        >
          {isPlaying ? (
            <PlayingBars className="text-white" />
          ) : (
            <Play className="w-4 h-4 ml-0.5 text-white" fill="currentColor" aria-hidden="true" />
          )}
        </button>
      )}
    </div>
  );
};

interface PlaylistMosaicProps {
  playlist: Playlist;
  trackMap: Map<string, Track>;
  ghostTrackMap: Map<string, string>;
  sizeClass?: string;
  roundedClass?: string;
}

export const PlaylistMosaic: React.FC<PlaylistMosaicProps> = ({
  playlist,
  trackMap,
  ghostTrackMap,
  sizeClass = 'w-full aspect-square',
  roundedClass = 'rounded-xl',
}) => {
  const covers: string[] = [];
  for (const item of playlist.items) {
    const tid = item.kind === 'track' ? item.trackId : ghostTrackMap.get(item.ghostId);
    const tr = tid ? trackMap.get(tid) : undefined;
    if (tr?.coverDataUrl && !covers.includes(tr.coverDataUrl)) {
      covers.push(tr.coverDataUrl);
      if (covers.length === 4) break;
    }
  }

  if (covers.length < 4) {
    return (
      <ArtworkCover
        src={covers[0]}
        label={playlist.name}
        sizeClass={sizeClass}
        roundedClass={roundedClass}
      />
    );
  }

  return (
    <div
      className={`grid grid-cols-2 grid-rows-2 overflow-hidden shrink-0 border border-[var(--border-subtle)] ${sizeClass} ${roundedClass}`}
    >
      {covers.map((c, idx) => (
        <img
          key={idx}
          src={c}
          alt=""
          loading="lazy"
          decoding="async"
          draggable={false}
          className="w-full h-full object-cover"
        />
      ))}
    </div>
  );
};
