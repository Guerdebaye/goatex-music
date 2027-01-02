import React, { useMemo } from 'react';
import { Ghost, ListMusic, Play, Search, X } from 'lucide-react';
import { useStudioStore } from '../store/useStudioStore';
import { buildAlbums, buildArtists } from '../utils/library';
import { formatDurationShort, formatFileSize, formatTime } from '../utils/time';
import { ArtworkCover, PlaylistMosaic } from './ArtworkCover';

export const SearchView: React.FC = () => {
  const searchQuery = useStudioStore((s) => s.searchQuery);
  const setSearchQuery = useStudioStore((s) => s.setSearchQuery);
  const tracks = useStudioStore((s) => s.tracks);
  const playlists = useStudioStore((s) => s.playlists);
  const ghostClips = useStudioStore((s) => s.ghostClips);

  const playTrack = useStudioStore((s) => s.playTrack);
  const playGhostClip = useStudioStore((s) => s.playGhostClip);
  const openAlbum = useStudioStore((s) => s.openAlbum);
  const openArtist = useStudioStore((s) => s.openArtist);
  const navigate = useStudioStore((s) => s.navigate);

  const trackMap = useMemo(() => new Map(tracks.map((t) => [t.id, t])), [tracks]);
  const ghostTrackMap = useMemo(
    () => new Map(ghostClips.map((g) => [g.id, g.trackId])),
    [ghostClips]
  );

  const albums = useMemo(() => buildAlbums(tracks), [tracks]);
  const artists = useMemo(() => buildArtists(tracks), [tracks]);

  const q = searchQuery.trim().toLowerCase();

  const suggestions = useMemo(() => {
    const chips: string[] = [];
    for (const art of artists.slice(0, 4)) {
      if (art.name !== 'Artiste inconnu') chips.push(art.name);
    }
    const formats = Array.from(new Set(tracks.map((t) => t.format))).slice(0, 3);
    for (const f of formats) chips.push(f);
    return Array.from(new Set(chips)).slice(0, 7);
  }, [artists, tracks]);

  const results = useMemo(() => {
    if (!q) return null;
    const matchedTracks = tracks.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q) ||
        t.album.toLowerCase().includes(q) ||
        t.format.toLowerCase().includes(q)
    );
    const matchedArtists = artists.filter((a) => a.name.toLowerCase().includes(q));
    const matchedAlbums = albums.filter(
      (a) => a.name.toLowerCase().includes(q) || a.artist.toLowerCase().includes(q)
    );
    const matchedPlaylists = playlists.filter((p) => p.name.toLowerCase().includes(q));
    const matchedGhosts = ghostClips.filter((g) => g.name.toLowerCase().includes(q));
    const total =
      matchedTracks.length +
      matchedArtists.length +
      matchedAlbums.length +
      matchedPlaylists.length +
      matchedGhosts.length;
    return {
      matchedTracks,
      matchedArtists,
      matchedAlbums,
      matchedPlaylists,
      matchedGhosts,
      total,
    };
  }, [q, tracks, artists, albums, playlists, ghostClips]);

  return (
    <div className="h-full overflow-y-auto px-6 lg:px-8 py-6 space-y-6">
      <div className="space-y-3">
        <h1 className="font-display text-3xl font-bold text-[var(--text-primary)]">Recherche</h1>

        <div className="relative max-w-2xl">
          <Search
            className="w-4 h-4 text-[var(--text-muted)] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Morceaux, artistes, albums, playlists, Clips Fantômes ou format (FLAC, MP3)…"
            autoFocus
            className="w-full pl-11 pr-10 py-3 rounded-2xl text-sm bg-[var(--bg-well)] border border-[var(--border-strong)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Effacer la recherche"
              className="cursor-pointer absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-full text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>

        {!q && suggestions.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <span className="text-[11px] font-mono-studio text-[var(--text-muted)]">
              Suggestions locales :
            </span>
            {suggestions.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setSearchQuery(s)}
                className="cursor-pointer px-3 py-1 rounded-full text-xs gx-btn"
              >
                {s}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Empty initial state */}
      {!q && (
        <div className="gx-surface rounded-3xl p-8 text-center max-w-xl">
          <Search className="w-8 h-8 text-[var(--accent)] mx-auto mb-3 opacity-80" aria-hidden="true" />
          <div className="font-display font-semibold text-base text-[var(--text-primary)]">
            Recherche instantanée dans toute ta bibliothèque
          </div>
          <p className="text-xs text-[var(--text-secondary)] mt-1.5 leading-relaxed">
            Filtre en temps réel parmi tes {tracks.length} morceaux, {albums.length} albums,{' '}
            {artists.length} artistes, {playlists.length} playlists et {ghostClips.length} Clips
            Fantômes — 100 % en local.
          </p>
        </div>
      )}

      {/* Zero matches */}
      {results && results.total === 0 && (
        <div className="gx-surface rounded-3xl p-10 text-center max-w-xl">
          <div className="font-display font-semibold text-base text-[var(--text-primary)]">
            Aucun résultat pour « {searchQuery} »
          </div>
          <p className="text-xs text-[var(--text-secondary)] mt-1">
            Essaie un autre titre, nom d’artiste, album ou format audio.
          </p>
        </div>
      )}

      {/* Categorized Results */}
      {results && results.total > 0 && (
        <div className="space-y-7 pb-6">
          {/* Top Result + Top Tracks */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {results.matchedTracks[0] && (
              <div className="lg:col-span-5 space-y-2.5">
                <h2 className="font-display text-sm font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  Meilleur résultat
                </h2>
                <div
                  onClick={() => void playTrack(results.matchedTracks[0].id)}
                  className="cursor-pointer group gx-surface rounded-3xl p-5 space-y-3 hover:border-[var(--accent-border)] transition-all"
                >
                  <ArtworkCover
                    src={results.matchedTracks[0].coverDataUrl}
                    label={results.matchedTracks[0].title}
                    sizeClass="w-24 h-24"
                    roundedClass="rounded-2xl"
                    showPlayOnHover
                    onPlay={(e) => {
                      e.stopPropagation();
                      void playTrack(results.matchedTracks[0].id);
                    }}
                  />
                  <div>
                    <div className="font-display text-xl font-bold text-[var(--text-primary)] truncate">
                      {results.matchedTracks[0].title}
                    </div>
                    <div className="text-xs text-[var(--text-secondary)] mt-0.5">
                      Morceau • {results.matchedTracks[0].artist}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {results.matchedTracks.length > 0 && (
              <div className="lg:col-span-7 space-y-2.5">
                <h2 className="font-display text-sm font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  Morceaux ({results.matchedTracks.length})
                </h2>
                <div className="space-y-1">
                  {results.matchedTracks.slice(0, 6).map((tr) => (
                    <button
                      key={tr.id}
                      type="button"
                      onClick={() =>
                        void playTrack(
                          tr.id,
                          results.matchedTracks.map((t) => ({ kind: 'track', trackId: t.id }))
                        )
                      }
                      className="cursor-pointer w-full flex items-center gap-3 px-3 py-2 rounded-xl hover:bg-[var(--bg-surface-hover)] text-left transition-colors"
                    >
                      <ArtworkCover
                        src={tr.coverDataUrl}
                        label={tr.title}
                        sizeClass="w-10 h-10"
                        roundedClass="rounded-lg"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
                          {tr.title}
                        </div>
                        <div className="text-[11px] text-[var(--text-secondary)] truncate">
                          {tr.artist} • {tr.album}
                        </div>
                      </div>
                      <span className="font-mono-studio text-[10px] px-1.5 py-0.5 rounded bg-[var(--bg-well)] text-[var(--text-muted)]">
                        {tr.format}
                      </span>
                      <span className="font-mono-studio text-[11px] text-[var(--text-muted)] shrink-0">
                        {formatFileSize(tr.fileSize)}
                      </span>
                      <span className="font-mono-studio text-xs text-[var(--text-muted)]">
                        {formatTime(tr.duration)}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Artists */}
          {results.matchedArtists.length > 0 && (
            <section className="space-y-3">
              <h2 className="font-display text-sm font-bold uppercase tracking-wider text-[var(--text-muted)]">
                Artistes ({results.matchedArtists.length})
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
                {results.matchedArtists.slice(0, 6).map((art) => (
                  <button
                    key={art.name}
                    type="button"
                    onClick={() => openArtist(art.name)}
                    className="cursor-pointer gx-surface rounded-2xl p-3 flex flex-col items-center text-center gap-2 hover:border-[var(--border-strong)]"
                  >
                    <ArtworkCover
                      src={art.coverDataUrl}
                      label={art.name}
                      sizeClass="w-16 h-16"
                      roundedClass="rounded-full"
                    />
                    <div className="text-xs font-semibold text-[var(--text-primary)] truncate w-full">
                      {art.name}
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Albums */}
          {results.matchedAlbums.length > 0 && (
            <section className="space-y-3">
              <h2 className="font-display text-sm font-bold uppercase tracking-wider text-[var(--text-muted)]">
                Albums ({results.matchedAlbums.length})
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-4">
                {results.matchedAlbums.slice(0, 6).map((alb) => (
                  <div
                    key={alb.key}
                    onClick={() => openAlbum(alb.key)}
                    className="cursor-pointer space-y-1.5"
                  >
                    <ArtworkCover src={alb.coverDataUrl} label={alb.name} />
                    <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
                      {alb.name}
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)] truncate">
                      {alb.artist}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Playlists & Ghost Clips */}
          {(results.matchedPlaylists.length > 0 || results.matchedGhosts.length > 0) && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {results.matchedPlaylists.length > 0 && (
                <section className="space-y-2.5">
                  <h2 className="font-display text-sm font-bold uppercase tracking-wider text-[var(--text-muted)]">
                    Playlists ({results.matchedPlaylists.length})
                  </h2>
                  <div className="space-y-1.5">
                    {results.matchedPlaylists.map((pl) => (
                      <button
                        key={pl.id}
                        type="button"
                        onClick={() => navigate('playlists', pl.id)}
                        className="cursor-pointer w-full gx-surface rounded-2xl p-2.5 flex items-center gap-3 text-left hover:border-[var(--border-strong)]"
                      >
                        <PlaylistMosaic
                          playlist={pl}
                          trackMap={trackMap}
                          ghostTrackMap={ghostTrackMap}
                          sizeClass="w-11 h-11"
                          roundedClass="rounded-xl"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
                            {pl.name}
                          </div>
                          <div className="text-[11px] text-[var(--text-muted)] flex items-center gap-1">
                            <ListMusic className="w-3 h-3" aria-hidden="true" />
                            {pl.items.length} élément{pl.items.length > 1 ? 's' : ''}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {results.matchedGhosts.length > 0 && (
                <section className="space-y-2.5">
                  <h2 className="font-display text-sm font-bold uppercase tracking-wider text-[var(--text-muted)]">
                    Clips Fantômes ({results.matchedGhosts.length})
                  </h2>
                  <div className="space-y-1.5">
                    {results.matchedGhosts.map((g) => (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => void playGhostClip(g.id, false)}
                        className="cursor-pointer w-full gx-surface rounded-2xl p-2.5 flex items-center justify-between gap-3 text-left hover:border-[var(--border-strong)]"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <Ghost className="w-4 h-4 text-[var(--cyan)] shrink-0" aria-hidden="true" />
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
                              {g.name}
                            </div>
                            <div className="font-mono-studio text-[10px] text-[var(--text-muted)]">
                              {formatDurationShort(g.end - g.start)} • {g.speed}x
                            </div>
                          </div>
                        </div>
                        <Play className="w-3.5 h-3.5 text-[var(--accent)]" aria-hidden="true" />
                      </button>
                    ))}
                  </div>
                </section>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
