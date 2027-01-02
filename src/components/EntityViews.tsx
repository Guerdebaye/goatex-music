import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import {
  Disc3,
  Edit3,
  FileAudio,
  FolderOpen,
  Ghost,
  Heart,
  ListMusic,
  ListPlus,
  Play,
  Plus,
  Scissors,
  Shuffle,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { getPlatform, isAndroidApp } from '../platform/bridge';
import { useStudioStore } from '../store/useStudioStore';
import type { GhostClip, LibraryTab, PlaylistItem, Track } from '../types/audio';
import { buildAlbums, buildArtists, formatListenTime, getAlbumKey } from '../utils/library';
import { formatDurationShort, formatFileSize, formatTime } from '../utils/time';
import { ArtworkCover, PlayingBars, PlaylistMosaic } from './ArtworkCover';

/* --------------------------------------------------------------------------
   Shared Reusable Track Row & Ghost Clip Card (GOATEX Design Language)
   -------------------------------------------------------------------------- */
const TrackRow: React.FC<{
  track: Track;
  index?: number;
  queueTracks: Track[];
  showAlbum?: boolean;
}> = React.memo(({ track, index, queueTracks, showAlbum = true }) => {
  const currentTrackId = useStudioStore((s) => s.currentTrackId);
  const activeGhostId = useStudioStore((s) => s.activeGhostId);
  const isPlaying = useStudioStore((s) => s.isPlaying);
  const playlists = useStudioStore((s) => s.playlists);

  const playTrack = useStudioStore((s) => s.playTrack);
  const toggleTrackFavorite = useStudioStore((s) => s.toggleTrackFavorite);
  const addItemToPlaylist = useStudioStore((s) => s.addItemToPlaylist);
  const removeTrack = useStudioStore((s) => s.removeTrack);
  const updateTrackMeta = useStudioStore((s) => s.updateTrackMeta);
  const openArtist = useStudioStore((s) => s.openArtist);
  const openAlbum = useStudioStore((s) => s.openAlbum);

  const [menuOpen, setMenuOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [editTitle, setEditTitle] = useState(track.title);
  const [editArtist, setEditArtist] = useState(track.artist);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const active = currentTrackId === track.id && !activeGhostId;
  const android = isAndroidApp();

  useEffect(() => {
    if (!menuOpen) return;
    const onOutside = (e: Event) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onOutside);
    window.addEventListener('touchstart', onOutside, { passive: true });
    return () => {
      window.removeEventListener('mousedown', onOutside);
      window.removeEventListener('touchstart', onOutside);
    };
  }, [menuOpen]);

  const handlePlay = () =>
    void playTrack(
      track.id,
      queueTracks.map((t) => ({ kind: 'track', trackId: t.id }))
    );

  return (
    <div
      style={{ contentVisibility: 'auto', containIntrinsicSize: '0 58px' }}
      className={`group flex items-center gap-3 px-3 py-2 rounded-2xl border transition-colors ${active
          ? 'bg-[var(--accent-soft)] border-[var(--accent-border)]'
          : 'border-transparent hover:bg-[var(--bg-surface-hover)]'
        }`}
    >
      {index !== undefined && (
        <span className="w-6 text-center font-mono-studio text-[11px] text-[var(--text-muted)] shrink-0">
          {active && isPlaying ? <PlayingBars className="text-[var(--accent)]" /> : index + 1}
        </span>
      )}

      <button
        type="button"
        onClick={handlePlay}
        aria-label={`Lire ${track.title}`}
        className="cursor-pointer relative shrink-0"
      >
        <ArtworkCover
          src={track.coverDataUrl}
          label={track.title}
          sizeClass="w-10 h-10"
          roundedClass="rounded-xl"
        />
        <span
          className={`absolute inset-0 rounded-xl bg-black/45 flex items-center justify-center transition-opacity ${active ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
            }`}
        >
          {active && isPlaying ? (
            <PlayingBars className="text-white" />
          ) : (
            <Play className="w-4 h-4 ml-0.5 text-white" fill="currentColor" aria-hidden="true" />
          )}
        </span>
      </button>

      <div onClick={handlePlay} className="min-w-0 flex-1 cursor-pointer">
        <div className="flex items-center gap-2">
          <span
            className={`text-[13px] font-semibold truncate ${active ? 'text-[var(--accent)]' : 'text-[var(--text-primary)]'
              }`}
          >
            {track.title}
          </span>
          {track.isVideo && (
            <span className="shrink-0 px-1.5 py-0.5 rounded-md bg-[var(--accent-soft)] text-[var(--accent)] font-mono-studio text-[9px] font-semibold">
              VIDÉO
            </span>
          )}
          {track.isExportedClip && (
            <span className="shrink-0 px-1.5 py-0.5 rounded-md bg-[var(--amber-soft)] text-[var(--amber)] font-mono-studio text-[9px] font-semibold">
              CLIP
            </span>
          )}
        </div>
        <div className="text-xs text-[var(--text-secondary)] truncate flex items-center gap-1.5">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              openArtist(track.artist);
            }}
            className="cursor-pointer hover:text-[var(--accent)] hover:underline truncate"
          >
            {track.artist}
          </button>
          {showAlbum && (
            <>
              <span className="opacity-40">•</span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  openAlbum(getAlbumKey(track.album, track.artist));
                }}
                className="cursor-pointer hover:text-[var(--accent)] hover:underline truncate text-[var(--text-muted)]"
              >
                {track.album}
              </button>
            </>
          )}
        </div>
      </div>

      <div className="flex items-center gap-1.5 sm:gap-2 font-mono-studio text-[10px] text-[var(--text-muted)] shrink-0">
        <span className="hidden lg:inline px-2 py-0.5 rounded-md bg-[var(--bg-well)] border border-[var(--border-subtle)] text-[var(--text-secondary)]">
          {track.format}
        </span>
        <span className="text-right">{formatFileSize(track.fileSize)}</span>
      </div>

      <span className="font-mono-studio text-xs text-[var(--text-muted)] w-12 text-right">
        {formatTime(track.duration)}
      </span>

      <div className="flex items-center gap-0.5 relative">
        <button
          type="button"
          onClick={() => toggleTrackFavorite(track.id)}
          aria-label="Basculer favori"
          className={`cursor-pointer p-1.5 rounded-lg transition-transform active:scale-90 ${track.isFavorite
              ? 'text-[var(--crimson)]'
              : 'text-[var(--text-muted)] opacity-50 group-hover:opacity-100 hover:text-[var(--crimson)]'
            }`}
        >
          <Heart
            className="w-4 h-4"
            fill={track.isFavorite ? 'currentColor' : 'none'}
            aria-hidden="true"
          />
        </button>

        <div className="relative" ref={menuRef}>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setMenuOpen((v) => !v);
            }}
            aria-label="Ajouter à une playlist"
            title="Ajouter à une playlist"
            className="cursor-pointer p-1.5 rounded-lg text-[var(--text-muted)] opacity-75 md:opacity-0 md:group-hover:opacity-100 hover:text-[var(--accent)] hover:bg-[var(--bg-well)]"
          >
            <ListPlus className="w-4 h-4" aria-hidden="true" />
          </button>

          {menuOpen && (
            <div className="absolute right-0 top-8 w-48 gx-elevated rounded-xl p-1.5 z-40 space-y-0.5">
              {playlists.length === 0 ? (
                <div className="px-2.5 py-2 text-[11px] text-[var(--text-muted)]">
                  Crée d’abord une playlist dans la barre latérale.
                </div>
              ) : (
                playlists.map((pl) => (
                  <button
                    key={pl.id}
                    type="button"
                    onClick={() => {
                      addItemToPlaylist(pl.id, { kind: 'track', trackId: track.id });
                      setMenuOpen(false);
                    }}
                    className="cursor-pointer w-full text-left px-2.5 py-1.5 rounded-lg text-xs text-[var(--text-primary)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)] truncate"
                  >
                    {pl.name}
                  </button>
                ))
              )}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => {
            setEditTitle(track.title);
            setEditArtist(track.artist);
            setEditOpen(true);
          }}
          title="Modifier le titre ou l’auteur"
          aria-label={`Modifier ${track.title}`}
          className="cursor-pointer p-1.5 rounded-lg text-[var(--text-muted)] opacity-75 md:opacity-0 md:group-hover:opacity-100 hover:text-[var(--accent)]"
        >
          <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
        </button>

        {(!android || track.isExportedClip) && (
          <button
            type="button"
            onClick={() => void getPlatform().revealInFolder(track.filePath)}
            title="Afficher le fichier sur le disque"
            aria-label="Afficher dans le dossier"
            className="cursor-pointer p-1.5 rounded-lg text-[var(--text-muted)] opacity-75 md:opacity-0 md:group-hover:opacity-100 hover:text-[var(--text-primary)]"
          >
            <FolderOpen className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        )}

        <button
          type="button"
          onClick={() => removeTrack(track.id)}
          title="Retirer de la bibliothèque"
          aria-label={`Retirer ${track.title}`}
          className="cursor-pointer p-1.5 rounded-lg text-[var(--text-muted)] opacity-75 md:opacity-0 md:group-hover:opacity-100 hover:text-[var(--crimson)]"
        >
          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>

      {editOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            onClick={() => setEditOpen(false)}
          >
            <form
              onClick={(e) => e.stopPropagation()}
              onSubmit={(e) => {
                e.preventDefault();
                updateTrackMeta(track.id, { title: editTitle, artist: editArtist });
                setEditOpen(false);
              }}
              className="gx-elevated rounded-3xl w-full max-w-sm p-5 space-y-4 border border-[var(--border-subtle)]"
            >
              <h3 className="font-display font-bold text-sm text-[var(--text-primary)]">
                Modifier les informations
              </h3>
              <div className="space-y-3">
                <div className="space-y-1">
                  <label
                    htmlFor={`edit-title-${track.id}`}
                    className="block text-[11px] font-medium text-[var(--text-secondary)]"
                  >
                    Titre
                  </label>
                  <input
                    id={`edit-title-${track.id}`}
                    type="text"
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl bg-[var(--bg-well)] border border-[var(--border-subtle)] text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label
                    htmlFor={`edit-artist-${track.id}`}
                    className="block text-[11px] font-medium text-[var(--text-secondary)]"
                  >
                    Nom de l’auteur
                  </label>
                  <input
                    id={`edit-artist-${track.id}`}
                    type="text"
                    value={editArtist}
                    onChange={(e) => setEditArtist(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl bg-[var(--bg-well)] border border-[var(--border-subtle)] text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setEditOpen(false)}
                  className="cursor-pointer gx-btn px-4 py-1.5 rounded-full text-xs"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="cursor-pointer gx-btn-primary px-4 py-1.5 rounded-full text-xs font-semibold"
                >
                  Enregistrer
                </button>
              </div>
            </form>
          </div>,
          document.body
        )}
    </div>
  );
});

const GhostClipCard: React.FC<{ ghost: GhostClip; trackMap: Map<string, Track> }> = ({
  ghost,
  trackMap,
}) => {
  const activeGhostId = useStudioStore((s) => s.activeGhostId);
  const playlists = useStudioStore((s) => s.playlists);
  const playGhostClip = useStudioStore((s) => s.playGhostClip);
  const toggleGhostFavorite = useStudioStore((s) => s.toggleGhostFavorite);
  const deleteGhostClip = useStudioStore((s) => s.deleteGhostClip);
  const addItemToPlaylist = useStudioStore((s) => s.addItemToPlaylist);

  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const srcTrack = trackMap.get(ghost.trackId);
  const active = activeGhostId === ghost.id;

  useEffect(() => {
    if (!menuOpen) return;
    const onOutside = (e: Event) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onOutside);
    window.addEventListener('touchstart', onOutside, { passive: true });
    return () => {
      window.removeEventListener('mousedown', onOutside);
      window.removeEventListener('touchstart', onOutside);
    };
  }, [menuOpen]);

  return (
    <div
      className={`rounded-2xl p-3 border flex items-center justify-between gap-3 transition-all ${active
          ? 'bg-[var(--cyan-soft)] border-[var(--cyan)]/40'
          : 'gx-surface hover:border-[var(--border-strong)]'
        }`}
    >
      <div
        onClick={() => void playGhostClip(ghost.id, false)}
        className="cursor-pointer flex items-center gap-3 min-w-0 flex-1"
      >
        <div
          className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
          style={{ backgroundColor: `${ghost.color}20`, border: `1px solid ${ghost.color}55` }}
        >
          <Play
            className="w-4 h-4 ml-0.5"
            style={{ color: ghost.color }}
            fill="currentColor"
            aria-hidden="true"
          />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-[var(--text-primary)] truncate">
              {ghost.name}
            </span>
            <span className="font-mono-studio text-[10px] px-2 py-0.5 rounded-full bg-[var(--cyan-soft)] text-[var(--cyan)] shrink-0">
              {formatDurationShort(ghost.end - ghost.start)}
            </span>
          </div>
          <div className="font-mono-studio text-[10px] text-[var(--text-muted)] truncate mt-0.5">
            {srcTrack ? srcTrack.title : 'Source supprimée'} • {formatTime(ghost.start, true)} →{' '}
            {formatTime(ghost.end, true)} • {ghost.speed.toFixed(2)}x
          </div>
        </div>
      </div>

      <div className="flex items-center gap-0.5 shrink-0 relative" ref={menuRef}>
        <button
          type="button"
          onClick={() => toggleGhostFavorite(ghost.id)}
          aria-label="Favori Clip Fantôme"
          className={`cursor-pointer p-1.5 rounded-lg ${ghost.isFavorite ? 'text-[var(--crimson)]' : 'text-[var(--text-muted)] hover:text-[var(--crimson)]'
            }`}
        >
          <Heart
            className="w-3.5 h-3.5"
            fill={ghost.isFavorite ? 'currentColor' : 'none'}
            aria-hidden="true"
          />
        </button>

        <button
          type="button"
          onClick={() => setMenuOpen((v) => !v)}
          aria-label="Ajouter ce Clip Fantôme à une playlist"
          className="cursor-pointer p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--accent)]"
        >
          <ListPlus className="w-3.5 h-3.5" aria-hidden="true" />
        </button>

        {menuOpen && (
          <div className="absolute right-0 top-8 w-44 gx-elevated rounded-xl p-1.5 z-40 space-y-0.5">
            {playlists.length === 0 ? (
              <div className="px-2 py-1.5 text-[11px] text-[var(--text-muted)]">Aucune playlist</div>
            ) : (
              playlists.map((pl) => (
                <button
                  key={pl.id}
                  type="button"
                  onClick={() => {
                    const item: PlaylistItem = { kind: 'ghost', ghostId: ghost.id };
                    addItemToPlaylist(pl.id, item);
                    setMenuOpen(false);
                  }}
                  className="cursor-pointer w-full text-left px-2 py-1.5 rounded-lg text-xs hover:bg-[var(--accent-soft)] hover:text-[var(--accent)] truncate"
                >
                  {pl.name}
                </button>
              ))
            )}
          </div>
        )}

        <button
          type="button"
          onClick={() => deleteGhostClip(ghost.id)}
          aria-label={`Supprimer ${ghost.name}`}
          className="cursor-pointer p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--crimson)]"
        >
          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
};

/* --------------------------------------------------------------------------
   1. LIBRARY VIEW (Morceaux · Albums · Artistes)
   -------------------------------------------------------------------------- */
export const LibraryView: React.FC = () => {
  const tracks = useStudioStore((s) => s.tracks);
  const libraryTab = useStudioStore((s) => s.libraryTab);
  const setLibraryTab = useStudioStore((s) => s.setLibraryTab);
  const sortBy = useStudioStore((s) => s.sortBy);
  const setSortBy = useStudioStore((s) => s.setSortBy);
  const playTrack = useStudioStore((s) => s.playTrack);
  const openAlbum = useStudioStore((s) => s.openAlbum);
  const openArtist = useStudioStore((s) => s.openArtist);
  const importFiles = useStudioStore((s) => s.importFiles);
  const importFolder = useStudioStore((s) => s.importFolder);

  const sortedTracks = useMemo(() => {
    return [...tracks].sort((a, b) => {
      if (sortBy === 'title') return a.title.localeCompare(b.title);
      if (sortBy === 'artist') return a.artist.localeCompare(b.artist);
      if (sortBy === 'duration') return b.duration - a.duration;
      return b.addedAt - a.addedAt;
    });
  }, [tracks, sortBy]);

  const albums = useMemo(() => buildAlbums(tracks), [tracks]);
  const artists = useMemo(() => buildArtists(tracks), [tracks]);

  const tabs: { id: LibraryTab; label: string; count: number }[] = [
    { id: 'tracks', label: 'Morceaux', count: tracks.length },
    { id: 'albums', label: 'Albums', count: albums.length },
    { id: 'artists', label: 'Artistes', count: artists.length },
  ];

  return (
    <div className="h-full overflow-y-auto px-6 lg:px-8 py-6 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-[var(--text-primary)]">Bibliothèque</h1>
          <p className="text-xs text-[var(--text-secondary)] mt-1">
            {tracks.length} morceau{tracks.length > 1 ? 'x' : ''} • {albums.length} album
            {albums.length > 1 ? 's' : ''} • {artists.length} artiste{artists.length > 1 ? 's' : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Segmented Tabs with Spring Layout Indicator */}
          <div className="inline-flex items-center p-1 rounded-full bg-[var(--bg-well)] border border-[var(--border-subtle)]">
            {tabs.map((tab) => {
              const active = libraryTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setLibraryTab(tab.id)}
                  className={`cursor-pointer relative px-3.5 py-1.5 rounded-full text-xs font-medium transition-colors ${active ? 'text-[var(--on-accent)]' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                >
                  {active && (
                    <motion.span
                      layoutId="goatex-library-tab"
                      transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                      className="absolute inset-0 rounded-full bg-[var(--accent)]"
                    />
                  )}
                  <span className="relative z-10">
                    {tab.label} <span className="opacity-75 font-mono-studio text-[10px]">({tab.count})</span>
                  </span>
                </button>
              );
            })}
          </div>

          {libraryTab === 'tracks' && (
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              aria-label="Trier les morceaux"
              className="cursor-pointer px-3 py-1.5 rounded-full text-xs bg-[var(--bg-well)] border border-[var(--border-subtle)] text-[var(--text-primary)] focus:outline-none"
            >
              <option value="addedAt">Ajoutés récemment</option>
              <option value="title">Titre A–Z</option>
              <option value="artist">Artiste A–Z</option>
              <option value="duration">Durée</option>
            </select>
          )}
        </div>
      </div>

      {tracks.length === 0 ? (
        <div className="gx-surface rounded-3xl p-10 text-center max-w-xl mx-auto mt-8 space-y-3">
          <FileAudio className="w-10 h-10 text-[var(--accent)] mx-auto" aria-hidden="true" />
          <div className="font-display text-lg font-bold text-[var(--text-primary)]">
            Ta bibliothèque locale est vide
          </div>
          <p className="text-xs text-[var(--text-secondary)]">
            Importe des fichiers ou glisse un dossier audio directement dans GOATEX MUSIC.
          </p>
          <div className="flex justify-center gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => void importFiles()}
              className="cursor-pointer gx-btn-primary px-4 py-2 rounded-full text-xs font-semibold"
            >
              Importer fichiers
            </button>
            <button
              type="button"
              onClick={() => void importFolder()}
              className="cursor-pointer gx-btn px-4 py-2 rounded-full text-xs font-medium"
            >
              Importer dossier
            </button>
          </div>
        </div>
      ) : libraryTab === 'tracks' ? (
        <div className="space-y-1 pb-6">
          {sortedTracks.map((t, i) => (
            <TrackRow key={t.id} track={t} index={i} queueTracks={sortedTracks} />
          ))}
        </div>
      ) : libraryTab === 'albums' ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-5 pb-6">
          {albums.map((alb) => (
            <div
              key={alb.key}
              onClick={() => openAlbum(alb.key)}
              className="cursor-pointer group space-y-2.5"
            >
              <ArtworkCover
                src={alb.coverDataUrl}
                label={alb.name}
                showPlayOnHover
                onPlay={(e) => {
                  e.stopPropagation();
                  if (alb.tracks[0]) {
                    void playTrack(
                      alb.tracks[0].id,
                      alb.tracks.map((t) => ({ kind: 'track', trackId: t.id }))
                    );
                  }
                }}
              />
              <div className="px-0.5 min-w-0">
                <div className="text-sm font-semibold text-[var(--text-primary)] truncate group-hover:text-[var(--accent)] transition-colors">
                  {alb.name}
                </div>
                <div className="text-xs text-[var(--text-secondary)] truncate">{alb.artist}</div>
                <div className="font-mono-studio text-[10px] text-[var(--text-muted)] mt-0.5">
                  {alb.tracks.length} titre{alb.tracks.length > 1 ? 's' : ''} • {alb.formats[0]}
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-5 pb-6">
          {artists.map((art) => (
            <button
              key={art.name}
              type="button"
              onClick={() => openArtist(art.name)}
              className="cursor-pointer group gx-surface rounded-3xl p-4 flex flex-col items-center text-center gap-3 hover:border-[var(--border-strong)] transition-all"
            >
              <ArtworkCover
                src={art.coverDataUrl}
                label={art.name}
                sizeClass="w-24 h-24"
                roundedClass="rounded-full"
              />
              <div className="w-full min-w-0">
                <div className="font-display text-sm font-bold text-[var(--text-primary)] truncate group-hover:text-[var(--accent)]">
                  {art.name}
                </div>
                <div className="font-mono-studio text-[10px] text-[var(--text-muted)] mt-0.5">
                  {art.albums.length} album{art.albums.length > 1 ? 's' : ''} • {art.tracks.length} titre
                  {art.tracks.length > 1 ? 's' : ''}
                </div>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

/* --------------------------------------------------------------------------
   2. DEDICATED ALBUM PAGE
   -------------------------------------------------------------------------- */
export const AlbumDetailView: React.FC<{ albumKey?: string }> = ({ albumKey }) => {
  const tracks = useStudioStore((s) => s.tracks);
  const playTrack = useStudioStore((s) => s.playTrack);
  const openArtist = useStudioStore((s) => s.openArtist);

  const album = useMemo(
    () => buildAlbums(tracks).find((a) => a.key === albumKey) || null,
    [tracks, albumKey]
  );

  if (!album) {
    return (
      <div className="h-full flex items-center justify-center text-sm text-[var(--text-muted)]">
        Album introuvable.
      </div>
    );
  }

  const queue = album.tracks.map((t) => ({ kind: 'track' as const, trackId: t.id }));

  return (
    <div className="h-full overflow-y-auto px-6 lg:px-8 py-6 space-y-7">
      {/* Cinematic Album Hero */}
      <div
        className="rounded-3xl border border-[var(--border-subtle)] p-6 flex flex-col sm:flex-row items-center sm:items-end gap-6"
        style={{
          background: `radial-gradient(circle at 18% 25%, rgba(var(--artwork-rgb), 0.24), transparent 60%), var(--bg-surface)`,
        }}
      >
        <ArtworkCover
          src={album.coverDataUrl}
          label={album.name}
          sizeClass="w-40 h-40 lg:w-48 lg:h-48"
          roundedClass="rounded-2xl shadow-2xl"
        />
        <div className="flex-1 min-w-0 text-center sm:text-left">
          <div className="text-[11px] font-mono-studio uppercase tracking-[0.2em] text-[var(--accent)] font-semibold">
            Album • {album.formats.join(' / ')}
          </div>
          <h1 className="font-display text-3xl lg:text-4xl font-bold text-[var(--text-primary)] mt-1 leading-tight">
            {album.name}
          </h1>
          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 text-sm text-[var(--text-secondary)] mt-2">
            <button
              type="button"
              onClick={() => openArtist(album.artist)}
              className="cursor-pointer font-semibold text-[var(--text-primary)] hover:text-[var(--accent)] hover:underline"
            >
              {album.artist}
            </button>
            <span>•</span>
            <span className="font-mono-studio text-xs">
              {album.tracks.length} titre{album.tracks.length > 1 ? 's' : ''}
            </span>
            <span>•</span>
            <span className="font-mono-studio text-xs">{formatListenTime(album.totalDuration)}</span>
          </div>

          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5 mt-5">
            <button
              type="button"
              onClick={() => album.tracks[0] && void playTrack(album.tracks[0].id, queue)}
              className="cursor-pointer gx-btn-primary flex items-center gap-2 px-6 py-2.5 rounded-full text-xs font-semibold"
            >
              <Play className="w-3.5 h-3.5" fill="currentColor" aria-hidden="true" />
              <span>Lire l’album</span>
            </button>
            <button
              type="button"
              onClick={() => {
                const rand = album.tracks[Math.floor(Math.random() * album.tracks.length)];
                if (rand) {
                  useStudioStore.setState({ shuffle: true });
                  void playTrack(rand.id, queue);
                }
              }}
              className="cursor-pointer gx-btn flex items-center gap-2 px-5 py-2.5 rounded-full text-xs font-medium"
            >
              <Shuffle className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Aléatoire</span>
            </button>
          </div>
        </div>
      </div>

      {/* Numbered Tracklist */}
      <div className="space-y-1 pb-6">
        {album.tracks.map((tr, i) => (
          <TrackRow key={tr.id} track={tr} index={i} queueTracks={album.tracks} showAlbum={false} />
        ))}
      </div>
    </div>
  );
};

/* --------------------------------------------------------------------------
   3. DEDICATED ARTIST PAGE
   -------------------------------------------------------------------------- */
export const ArtistDetailView: React.FC<{ artistName?: string }> = ({ artistName }) => {
  const tracks = useStudioStore((s) => s.tracks);
  const playTrack = useStudioStore((s) => s.playTrack);
  const openAlbum = useStudioStore((s) => s.openAlbum);

  const artist = useMemo(
    () =>
      buildArtists(tracks).find(
        (a) => a.name.trim().toLowerCase() === (artistName || '').trim().toLowerCase()
      ) || null,
    [tracks, artistName]
  );

  if (!artist) {
    return (
      <div className="h-full flex items-center justify-center text-sm text-[var(--text-muted)]">
        Artiste introuvable.
      </div>
    );
  }

  const popularTracks = [...artist.tracks].sort((a, b) => (b.playCount || 0) - (a.playCount || 0));
  const queue = popularTracks.map((t) => ({ kind: 'track' as const, trackId: t.id }));

  return (
    <div className="h-full overflow-y-auto px-6 lg:px-8 py-6 space-y-7">
      {/* Artist Banner */}
      <div
        className="rounded-3xl border border-[var(--border-subtle)] p-6 flex flex-col sm:flex-row items-center gap-6"
        style={{
          background: `radial-gradient(circle at 15% 30%, rgba(var(--artwork-rgb), 0.24), transparent 60%), var(--bg-surface)`,
        }}
      >
        <ArtworkCover
          src={artist.coverDataUrl}
          label={artist.name}
          sizeClass="w-36 h-36"
          roundedClass="rounded-full shadow-2xl"
        />
        <div className="flex-1 min-w-0 text-center sm:text-left">
          <div className="text-[11px] font-mono-studio uppercase tracking-[0.2em] text-[var(--accent)] font-semibold">
            Artiste local
          </div>
          <h1 className="font-display text-3xl lg:text-4xl font-bold text-[var(--text-primary)] mt-1">
            {artist.name}
          </h1>
          <p className="font-mono-studio text-xs text-[var(--text-secondary)] mt-2">
            {artist.tracks.length} morceau{artist.tracks.length > 1 ? 'x' : ''} • {artist.albums.length}{' '}
            album{artist.albums.length > 1 ? 's' : ''} • {artist.totalPlays} écoute
            {artist.totalPlays > 1 ? 's' : ''}
          </p>
          <div className="mt-4 flex justify-center sm:justify-start gap-2.5">
            <button
              type="button"
              onClick={() => popularTracks[0] && void playTrack(popularTracks[0].id, queue)}
              className="cursor-pointer gx-btn-primary flex items-center gap-2 px-6 py-2.5 rounded-full text-xs font-semibold"
            >
              <Play className="w-3.5 h-3.5" fill="currentColor" aria-hidden="true" />
              <span>Tout écouter</span>
            </button>
          </div>
        </div>
      </div>

      {/* Popular Tracks */}
      <section className="space-y-3">
        <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">Morceaux</h2>
        <div className="space-y-1">
          {popularTracks.map((tr, i) => (
            <TrackRow key={tr.id} track={tr} index={i} queueTracks={popularTracks} />
          ))}
        </div>
      </section>

      {/* Discography */}
      {artist.albums.length > 0 && (
        <section className="space-y-3 pb-6">
          <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">Albums</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
            {artist.albums.map((alb) => (
              <div
                key={alb.key}
                onClick={() => openAlbum(alb.key)}
                className="cursor-pointer group space-y-2"
              >
                <ArtworkCover src={alb.coverDataUrl} label={alb.name} />
                <div className="text-xs font-semibold text-[var(--text-primary)] truncate group-hover:text-[var(--accent)]">
                  {alb.name}
                </div>
                <div className="font-mono-studio text-[10px] text-[var(--text-muted)]">
                  {alb.tracks.length} titre{alb.tracks.length > 1 ? 's' : ''}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};

/* --------------------------------------------------------------------------
   4. FAVORITES VIEW
   -------------------------------------------------------------------------- */
export const FavoritesView: React.FC = () => {
  const tracks = useStudioStore((s) => s.tracks);
  const ghostClips = useStudioStore((s) => s.ghostClips);
  const playTrack = useStudioStore((s) => s.playTrack);

  const trackMap = useMemo(() => new Map(tracks.map((t) => [t.id, t])), [tracks]);
  const favTracks = useMemo(() => tracks.filter((t) => t.isFavorite), [tracks]);
  const favGhosts = useMemo(() => ghostClips.filter((g) => g.isFavorite), [ghostClips]);

  return (
    <div className="h-full overflow-y-auto px-6 lg:px-8 py-6 space-y-7">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-[var(--text-primary)]">Favoris</h1>
          <p className="text-xs text-[var(--text-secondary)] mt-1">
            {favTracks.length} morceau{favTracks.length > 1 ? 'x' : ''} • {favGhosts.length} Clip
            {favGhosts.length > 1 ? 's' : ''} Fantôme{favGhosts.length > 1 ? 's' : ''}
          </p>
        </div>
        {favTracks.length > 0 && (
          <button
            type="button"
            onClick={() =>
              void playTrack(
                favTracks[0].id,
                favTracks.map((t) => ({ kind: 'track', trackId: t.id }))
              )
            }
            className="cursor-pointer gx-btn-primary flex items-center gap-2 px-5 py-2.5 rounded-full text-xs font-semibold"
          >
            <Play className="w-3.5 h-3.5" fill="currentColor" aria-hidden="true" />
            <span>Lire mes favoris</span>
          </button>
        )}
      </div>

      {favTracks.length === 0 && favGhosts.length === 0 ? (
        <div className="gx-surface rounded-3xl p-10 text-center max-w-lg mx-auto mt-8 space-y-2">
          <Heart className="w-9 h-9 text-[var(--crimson)] mx-auto opacity-80" aria-hidden="true" />
          <div className="font-display text-base font-bold text-[var(--text-primary)]">
            Aucun favori enregistré
          </div>
          <p className="text-xs text-[var(--text-secondary)]">
            Clique sur le cœur à côté de n’importe quel morceau ou Clip Fantôme pour le retrouver ici.
          </p>
        </div>
      ) : (
        <>
          {favGhosts.length > 0 && (
            <section className="space-y-3">
              <h2 className="font-display text-sm font-bold uppercase tracking-wider text-[var(--cyan)]">
                Clips Fantômes Favoris
              </h2>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
                {favGhosts.map((g) => (
                  <GhostClipCard key={g.id} ghost={g} trackMap={trackMap} />
                ))}
              </div>
            </section>
          )}

          {favTracks.length > 0 && (
            <section className="space-y-2 pb-6">
              <h2 className="font-display text-sm font-bold uppercase tracking-wider text-[var(--text-muted)]">
                Morceaux Favoris
              </h2>
              <div className="space-y-1">
                {favTracks.map((t, i) => (
                  <TrackRow key={t.id} track={t} index={i} queueTracks={favTracks} />
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
};

/* --------------------------------------------------------------------------
   5. PLAYLISTS GALLERY & DETAIL VIEW (with 2x2 Mosaic Covers)
   -------------------------------------------------------------------------- */
export const PlaylistsView: React.FC<{ playlistId?: string }> = ({ playlistId }) => {
  const playlists = useStudioStore((s) => s.playlists);
  const tracks = useStudioStore((s) => s.tracks);
  const ghostClips = useStudioStore((s) => s.ghostClips);
  const createPlaylist = useStudioStore((s) => s.createPlaylist);
  const renamePlaylist = useStudioStore((s) => s.renamePlaylist);
  const deletePlaylist = useStudioStore((s) => s.deletePlaylist);
  const playPlaylist = useStudioStore((s) => s.playPlaylist);
  const removeItemFromPlaylist = useStudioStore((s) => s.removeItemFromPlaylist);
  const navigate = useStudioStore((s) => s.navigate);

  const [newName, setNewName] = useState('');
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');

  const trackMap = useMemo(() => new Map(tracks.map((t) => [t.id, t])), [tracks]);
  const ghostMap = useMemo(() => new Map(ghostClips.map((g) => [g.id, g])), [ghostClips]);
  const ghostTrackMap = useMemo(
    () => new Map(ghostClips.map((g) => [g.id, g.trackId])),
    [ghostClips]
  );

  const selected = playlistId ? playlists.find((p) => p.id === playlistId) || null : null;

  if (selected) {
    return (
      <div className="h-full overflow-y-auto px-6 lg:px-8 py-6 space-y-7">
        {/* Playlist Editorial Header */}
        <div
          className="rounded-3xl border border-[var(--border-subtle)] p-6 flex flex-col sm:flex-row items-center sm:items-end gap-6"
          style={{
            background: `radial-gradient(circle at 18% 25%, rgba(var(--artwork-rgb), 0.2), transparent 60%), var(--bg-surface)`,
          }}
        >
          <PlaylistMosaic
            playlist={selected}
            trackMap={trackMap}
            ghostTrackMap={ghostTrackMap}
            sizeClass="w-40 h-40 lg:w-44 lg:h-44"
            roundedClass="rounded-2xl shadow-2xl"
          />

          <div className="flex-1 min-w-0 text-center sm:text-left">
            <div className="text-[11px] font-mono-studio uppercase tracking-[0.2em] text-[var(--accent)] font-semibold">
              Playlist GOATEX
            </div>

            {editing ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  renamePlaylist(selected.id, editName, editDesc);
                  setEditing(false);
                }}
                className="mt-2 space-y-2 max-w-md"
              >
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-xl bg-[var(--bg-well)] border border-[var(--accent-border)] text-sm font-semibold text-[var(--text-primary)]"
                />
                <input
                  type="text"
                  value={editDesc}
                  onChange={(e) => setEditDesc(e.target.value)}
                  placeholder="Description courte…"
                  className="w-full px-3 py-1.5 rounded-xl bg-[var(--bg-well)] border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)]"
                />
                <div className="flex gap-2">
                  <button
                    type="submit"
                    className="cursor-pointer gx-btn-primary px-4 py-1.5 rounded-full text-xs font-semibold"
                  >
                    Enregistrer
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditing(false)}
                    className="cursor-pointer gx-btn px-3 py-1.5 rounded-full text-xs"
                  >
                    Annuler
                  </button>
                </div>
              </form>
            ) : (
              <>
                <h1 className="font-display text-3xl lg:text-4xl font-bold text-[var(--text-primary)] mt-1">
                  {selected.name}
                </h1>
                {selected.description && (
                  <p className="text-xs text-[var(--text-secondary)] mt-1">{selected.description}</p>
                )}
                <p className="font-mono-studio text-xs text-[var(--text-muted)] mt-2">
                  {selected.items.length} élément{selected.items.length > 1 ? 's' : ''} (Morceaux &amp;
                  Clips Fantômes)
                </p>
                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5 mt-5">
                  <button
                    type="button"
                    disabled={selected.items.length === 0}
                    onClick={() => void playPlaylist(selected.id, 0)}
                    className="cursor-pointer disabled:opacity-40 gx-btn-primary flex items-center gap-2 px-6 py-2.5 rounded-full text-xs font-semibold"
                  >
                    <Play className="w-3.5 h-3.5" fill="currentColor" aria-hidden="true" />
                    <span>Lire la playlist</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditName(selected.name);
                      setEditDesc(selected.description || '');
                      setEditing(true);
                    }}
                    className="cursor-pointer gx-btn flex items-center gap-1.5 px-4 py-2.5 rounded-full text-xs font-medium"
                  >
                    <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Modifier</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => deletePlaylist(selected.id)}
                    className="cursor-pointer gx-btn flex items-center gap-1.5 px-4 py-2.5 rounded-full text-xs text-[var(--crimson)]"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Supprimer</span>
                  </button>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Playlist Items */}
        {selected.items.length === 0 ? (
          <div className="gx-surface rounded-3xl p-10 text-center text-xs text-[var(--text-secondary)]">
            Ajoute des morceaux ou des Clips Fantômes à cette playlist depuis le bouton « + Playlist ».
          </div>
        ) : (
          <div className="space-y-1 pb-6">
            {selected.items.map((item, idx) => {
              if (item.kind === 'ghost') {
                const g = ghostMap.get(item.ghostId);
                if (!g) return null;
                return (
                  <div
                    key={`${item.ghostId}-${idx}`}
                    className="group flex items-center justify-between gap-3 px-3 py-2.5 rounded-2xl hover:bg-[var(--bg-surface-hover)]"
                  >
                    <button
                      type="button"
                      onClick={() => void playPlaylist(selected.id, idx)}
                      className="cursor-pointer flex items-center gap-3 min-w-0 flex-1 text-left"
                    >
                      <span className="font-mono-studio text-[11px] text-[var(--text-muted)] w-5">
                        {idx + 1}
                      </span>
                      <div className="w-9 h-9 rounded-xl bg-[var(--cyan-soft)] flex items-center justify-center text-[var(--cyan)] shrink-0">
                        <Ghost className="w-4 h-4" aria-hidden="true" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold text-[var(--text-primary)] truncate">
                            {g.name}
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-[var(--cyan-soft)] text-[var(--cyan)] font-mono-studio text-[9px]">
                            CLIP FANTÔME
                          </span>
                        </div>
                        <div className="font-mono-studio text-[10px] text-[var(--text-muted)]">
                          {formatTime(g.start)} → {formatTime(g.end)} • {g.speed.toFixed(2)}x
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => removeItemFromPlaylist(selected.id, idx)}
                      aria-label="Retirer de la playlist"
                      className="cursor-pointer opacity-75 md:opacity-0 md:group-hover:opacity-100 p-1.5 text-[var(--text-muted)] hover:text-[var(--crimson)]"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                );
              }

              const tr = trackMap.get(item.trackId);
              if (!tr) return null;
              return (
                <div
                  key={`${item.trackId}-${idx}`}
                  className="group flex items-center justify-between gap-3 px-3 py-2 rounded-2xl hover:bg-[var(--bg-surface-hover)]"
                >
                  <button
                    type="button"
                    onClick={() => void playPlaylist(selected.id, idx)}
                    className="cursor-pointer flex items-center gap-3 min-w-0 flex-1 text-left"
                  >
                    <span className="font-mono-studio text-[11px] text-[var(--text-muted)] w-5">
                      {idx + 1}
                    </span>
                    <ArtworkCover
                      src={tr.coverDataUrl}
                      label={tr.title}
                      sizeClass="w-9 h-9"
                      roundedClass="rounded-lg"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
                        {tr.title}
                      </div>
                      <div className="text-[11px] text-[var(--text-secondary)] truncate">
                        {tr.artist}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 font-mono-studio text-[11px] text-[var(--text-muted)]">
                      <span>{formatFileSize(tr.fileSize)}</span>
                      <span>{formatTime(tr.duration)}</span>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => removeItemFromPlaylist(selected.id, idx)}
                    aria-label="Retirer de la playlist"
                    className="cursor-pointer opacity-75 md:opacity-0 md:group-hover:opacity-100 p-1.5 text-[var(--text-muted)] hover:text-[var(--crimson)]"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // Playlists Overview Gallery
  return (
    <div className="h-full overflow-y-auto px-6 lg:px-8 py-6 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-[var(--text-primary)]">Playlists</h1>
          <p className="text-xs text-[var(--text-secondary)] mt-1">
            Assemble tes morceaux et tes Clips Fantômes en sélections sur mesure.
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!newName.trim()) return;
            createPlaylist(newName.trim());
            setNewName('');
          }}
          className="flex items-center gap-2"
        >
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Nouvelle playlist…"
            className="w-48 px-3.5 py-2 rounded-full text-xs bg-[var(--bg-well)] border border-[var(--border-subtle)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
          />
          <button
            type="submit"
            disabled={!newName.trim()}
            className="cursor-pointer disabled:opacity-40 gx-btn-primary flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Créer</span>
          </button>
        </form>
      </div>

      {playlists.length === 0 ? (
        <div className="gx-surface rounded-3xl p-10 text-center max-w-lg mx-auto mt-8 space-y-2">
          <ListMusic className="w-9 h-9 text-[var(--accent)] mx-auto opacity-80" aria-hidden="true" />
          <div className="font-display text-base font-bold text-[var(--text-primary)]">
            Aucune playlist pour le moment
          </div>
          <p className="text-xs text-[var(--text-secondary)]">
            Saisis un nom ci-dessus pour créer ta première playlist GOATEX MUSIC.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-5 pb-6">
          {playlists.map((pl) => (
            <div
              key={pl.id}
              onClick={() => navigate('playlists', pl.id)}
              className="cursor-pointer group space-y-2.5"
            >
              <div className="relative">
                <PlaylistMosaic
                  playlist={pl}
                  trackMap={trackMap}
                  ghostTrackMap={ghostTrackMap}
                />
                {pl.items.length > 0 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void playPlaylist(pl.id, 0);
                    }}
                    aria-label={`Lire ${pl.name}`}
                    className="cursor-pointer absolute bottom-2.5 right-2.5 w-10 h-10 rounded-full gx-btn-primary flex items-center justify-center opacity-0 translate-y-2 group-hover:opacity-100 group-hover:translate-y-0 transition-all"
                  >
                    <Play className="w-4 h-4 ml-0.5 text-white" fill="currentColor" aria-hidden="true" />
                  </button>
                )}
              </div>
              <div className="px-0.5">
                <div className="text-sm font-semibold text-[var(--text-primary)] truncate group-hover:text-[var(--accent)]">
                  {pl.name}
                </div>
                <div className="font-mono-studio text-[10px] text-[var(--text-muted)]">
                  {pl.items.length} élément{pl.items.length > 1 ? 's' : ''}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

/* --------------------------------------------------------------------------
   6. CLIPS & GHOST CLIPS VAULT VIEW
   -------------------------------------------------------------------------- */
export const ClipsView: React.FC = () => {
  const tracks = useStudioStore((s) => s.tracks);
  const ghostClips = useStudioStore((s) => s.ghostClips);
  const playGhostClip = useStudioStore((s) => s.playGhostClip);
  const navigate = useStudioStore((s) => s.navigate);

  const trackMap = useMemo(() => new Map(tracks.map((t) => [t.id, t])), [tracks]);
  const exportedClips = useMemo(() => tracks.filter((t) => t.isExportedClip), [tracks]);

  return (
    <div className="h-full overflow-y-auto px-6 lg:px-8 py-6 space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-[var(--text-primary)]">
            Clips &amp; Fantômes
          </h1>
          <p className="text-xs text-[var(--text-secondary)] mt-1">
            Tes passages favoris mémorisés en 0 Ko et tes extraits découpés localement.
          </p>
        </div>

        <button
          type="button"
          onClick={() => navigate('studio')}
          className="cursor-pointer gx-btn flex items-center gap-2 px-4 py-2 rounded-full text-xs font-medium"
        >
          <Scissors className="w-3.5 h-3.5 text-[var(--accent)]" aria-hidden="true" />
          <span>Créer un clip dans l’Atelier</span>
        </button>
      </div>

      {/* Ghost Clips */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-lg font-bold text-[var(--text-primary)] flex items-center gap-2">
            <Ghost className="w-4 h-4 text-[var(--cyan)]" aria-hidden="true" />
            Clips Fantômes ({ghostClips.length})
          </h2>
          {ghostClips.length > 0 && (
            <button
              type="button"
              onClick={() => void playGhostClip(ghostClips[0].id, true)}
              className="cursor-pointer gx-btn-primary flex items-center gap-2 px-4 py-2 rounded-full text-xs font-semibold"
            >
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Enchaîner tous les Clips Fantômes</span>
            </button>
          )}
        </div>

        {ghostClips.length === 0 ? (
          <div className="gx-surface rounded-3xl p-8 text-center text-xs text-[var(--text-secondary)]">
            Dans l’Atelier A–B, sélectionne un passage exact puis clique sur « Clip Fantôme » pour le
            sauvegarder avec sa vitesse et son ambiance sonore sans dupliquer le fichier.
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {ghostClips.map((g) => (
              <GhostClipCard key={g.id} ghost={g} trackMap={trackMap} />
            ))}
          </div>
        )}
      </section>

      {/* Physical Exported Clips */}
      <section className="space-y-3 pb-6">
        <h2 className="font-display text-lg font-bold text-[var(--text-primary)] flex items-center gap-2">
          <Disc3 className="w-4 h-4 text-[var(--amber)]" aria-hidden="true" />
          Clips Audio Exportés ({exportedClips.length})
        </h2>

        {exportedClips.length === 0 ? (
          <div className="gx-surface rounded-3xl p-8 text-center text-xs text-[var(--text-secondary)]">
            Utilise « Couper &amp; Exporter » dans l’Atelier Studio pour enregistrer un extrait exact en
            MP3, WAV, FLAC, OGG ou M4A hors ligne.
          </div>
        ) : (
          <div className="space-y-1">
            {exportedClips.map((t, i) => (
              <TrackRow key={t.id} track={t} index={i} queueTracks={exportedClips} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
