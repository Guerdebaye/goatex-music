import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  AudioWaveform,
  BookOpen,
  Clock,
  FileAudio,
  FolderOpen,
  Ghost,
  Play,
  Sliders,
  Sparkles,
} from 'lucide-react';
import { BUILTIN_SOUND_MODES } from '../audio/presets';
import { isAndroidApp } from '../platform/bridge';
import { useStudioStore } from '../store/useStudioStore';
import { buildAlbums, buildArtists, getTimeGreeting } from '../utils/library';
import { formatDurationShort, formatFileSize, formatTime } from '../utils/time';
import { ArtworkCover, PlaylistMosaic } from './ArtworkCover';
import { GoatexFox, MUSIC_FOX_EXPRESSIONS } from './GoatexFox';
import { GoatexLogo } from './GoatexLogo';

export const HomeView: React.FC = () => {
  const tracks = useStudioStore((s) => s.tracks);
  const recentTrackIds = useStudioStore((s) => s.recentTrackIds);
  const ghostClips = useStudioStore((s) => s.ghostClips);
  const playlists = useStudioStore((s) => s.playlists);
  const currentTrackId = useStudioStore((s) => s.currentTrackId);
  const isPlaying = useStudioStore((s) => s.isPlaying);
  const userName = useStudioStore((s) => s.userName);
  const activeModeId = useStudioStore((s) => s.activeModeId);

  const playTrack = useStudioStore((s) => s.playTrack);
  const playGhostClip = useStudioStore((s) => s.playGhostClip);
  const playPlaylist = useStudioStore((s) => s.playPlaylist);
  const selectSoundMode = useStudioStore((s) => s.selectSoundMode);
  const navigate = useStudioStore((s) => s.navigate);
  const openAlbum = useStudioStore((s) => s.openAlbum);
  const openArtist = useStudioStore((s) => s.openArtist);
  const setStageOpen = useStudioStore((s) => s.setStageOpen);
  const importFiles = useStudioStore((s) => s.importFiles);
  const importFolder = useStudioStore((s) => s.importFolder);

  const trackMap = useMemo(() => new Map(tracks.map((t) => [t.id, t])), [tracks]);
  const ghostTrackMap = useMemo(
    () => new Map(ghostClips.map((g) => [g.id, g.trackId])),
    [ghostClips]
  );

  const albums = useMemo(() => buildAlbums(tracks), [tracks]);
  const artists = useMemo(() => buildArtists(tracks), [tracks]);

  const recentTracks = useMemo(
    () =>
      recentTrackIds
        .map((id) => trackMap.get(id))
        .filter((t): t is NonNullable<typeof t> => Boolean(t))
        .slice(0, 8),
    [recentTrackIds, trackMap]
  );

  const rediscoverTracks = useMemo(() => {
    const recentSet = new Set(recentTrackIds.slice(0, 6));
    return tracks
      .filter((t) => !recentSet.has(t.id))
      .sort((a, b) => (a.playCount || 0) - (b.playCount || 0) || b.addedAt - a.addedAt)
      .slice(0, 6);
  }, [tracks, recentTrackIds]);

  const featuredTrack = useMemo(() => {
    if (currentTrackId && trackMap.has(currentTrackId)) return trackMap.get(currentTrackId)!;
    if (recentTracks[0]) return recentTracks[0];
    return tracks[0] || null;
  }, [currentTrackId, trackMap, recentTracks, tracks]);

  const [heroIdx, setHeroIdx] = useState(1); // default: 'welcome'
  const heroExpr = MUSIC_FOX_EXPRESSIONS[heroIdx]?.id || 'welcome';
  const cycleHeroExpr = () =>
    setHeroIdx((idx) => (idx + 1) % MUSIC_FOX_EXPRESSIONS.length);

  const { greeting, contextHint } = useMemo(() => getTimeGreeting(), []);

  // Keynote-level empty onboarding when library has 0 tracks
  if (tracks.length === 0) {
    return (
      <div className="h-full overflow-y-auto px-5 lg:px-10 py-6 lg:py-10 flex flex-col items-center">
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
          className="my-auto max-w-2xl w-full text-center flex flex-col items-center"
        >
          <button
            type="button"
            onClick={cycleHeroExpr}
            title="Cliquer pour changer l’animation GOATEX MUSIC"
            className="cursor-pointer mb-7 focus:outline-none group"
          >
            <GoatexLogo variant="hero" expr={heroExpr} />
          </button>

          <h1 className="font-display text-3xl lg:text-4xl font-bold text-[var(--text-primary)] tracking-tight">
            Ta musique locale, sublimée.
          </h1>
          <p className="text-sm lg:text-[15px] text-[var(--text-secondary)] mt-3 max-w-lg leading-relaxed">
            Écoute tous tes formats audio 100 % hors ligne, isole et boucle un passage exact à la
            milliseconde, découpe tes extraits et sculpte ton son avec l’Alchimie Sonore.
          </p>

          <div className="flex flex-wrap items-center justify-center gap-3 mt-8">
            <button
              type="button"
              onClick={() => void (isAndroidApp() ? importFolder() : importFiles())}
              className="cursor-pointer gx-btn-primary flex items-center gap-2 px-6 py-3 rounded-full text-sm font-semibold"
            >
              <FileAudio className="w-4 h-4" aria-hidden="true" />
              <span>
                {isAndroidApp()
                  ? 'Scanner la musique du téléphone'
                  : 'Importer des fichiers audio'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => void (isAndroidApp() ? importFiles() : importFolder())}
              className="cursor-pointer gx-btn flex items-center gap-2 px-6 py-3 rounded-full text-sm font-medium"
            >
              <FolderOpen className="w-4 h-4 text-[var(--cyan)]" aria-hidden="true" />
              <span>
                {isAndroidApp() ? 'Choisir des fichiers' : 'Importer un dossier complet'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => navigate('guide')}
              className="cursor-pointer gx-btn flex items-center gap-2 px-5 py-3 rounded-full text-sm font-medium"
            >
              <BookOpen className="w-4 h-4 text-[var(--accent)]" aria-hidden="true" />
              <span>Guide d’utilisation</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-12 w-full text-left">
            {[
              {
                icon: <AudioWaveform className="w-4 h-4 text-[var(--accent)]" aria-hidden="true" />,
                title: 'Boucle A–B & Découpe',
                desc: 'Choisis une durée exacte, boucle sans couture et exporte en MP3, WAV ou FLAC.',
              },
              {
                icon: <Ghost className="w-4 h-4 text-[var(--cyan)]" aria-hidden="true" />,
                title: 'Clips Fantômes (0 Ko)',
                desc: 'Enchaîne tes meilleurs drops et refrains avec leur vitesse sans dupliquer tes fichiers.',
              },
              {
                icon: <Sliders className="w-4 h-4 text-[var(--emerald)]" aria-hidden="true" />,
                title: 'Alchimie Sonore',
                desc: 'EQ 10 bandes, Slowed+Reverb, Nightcore, Lo-Fi, Focus/Nuit et Spatial 8D hors ligne.',
              },
            ].map((f) => (
              <div key={f.title} className="gx-surface rounded-2xl p-4 space-y-1.5">
                <div className="w-8 h-8 rounded-lg gx-well flex items-center justify-center mb-2">
                  {f.icon}
                </div>
                <div className="text-xs font-semibold text-[var(--text-primary)]">{f.title}</div>
                <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed">{f.desc}</p>
              </div>
            ))}
          </div>

          <p className="mt-10 text-[11px] text-[var(--text-muted)]">
            GOATEX MUSIC — Designed &amp; Developed by Hyacinthe Guerdebaye Mouledjim.
          </p>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="h-full overflow-y-auto px-6 lg:px-8 py-6 space-y-8">
      {/* Editorial Greeting Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <button
            type="button"
            onClick={cycleHeroExpr}
            title="Cliquer pour animer le compagnon GOATEX MUSIC"
            className="hidden sm:flex cursor-pointer w-12 h-12 items-center justify-center shrink-0 hover:scale-[1.06] transition-transform"
          >
            <GoatexFox expr={isPlaying ? 'listening' : heroExpr} trackCursor className="w-full h-full drop-shadow-[0_2px_6px_rgba(0,0,0,0.26)]" />
          </button>
          <div>
            <p className="text-xs font-mono-studio uppercase tracking-[0.16em] text-[var(--accent)] font-semibold">
              {greeting}
              {userName && userName !== 'Auditeur GOATEX' ? `, ${userName}` : ''}
            </p>
            <h1 className="font-display text-3xl font-bold text-[var(--text-primary)] mt-1">
              Pour toi aujourd’hui
            </h1>
            <p className="text-xs text-[var(--text-secondary)] mt-1">{contextHint}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => navigate('guide')}
            className="cursor-pointer gx-btn flex items-center gap-2 px-3.5 py-2 rounded-full text-xs font-medium"
          >
            <BookOpen className="w-3.5 h-3.5 text-[var(--cyan)]" aria-hidden="true" />
            <span>Guide</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('studio')}
            className="cursor-pointer gx-btn flex items-center gap-2 px-3.5 py-2 rounded-full text-xs font-medium"
          >
            <AudioWaveform className="w-3.5 h-3.5 text-[var(--accent)]" aria-hidden="true" />
            <span>Ouvrir l’Atelier A–B</span>
          </button>
        </div>
      </div>

      {/* Hero Spotlight Card */}
      {featuredTrack && (
        <section
          className="relative overflow-hidden rounded-3xl border border-[var(--border-subtle)] p-5 lg:p-6 flex flex-col sm:flex-row items-center gap-6"
          style={{
            background: `radial-gradient(circle at 12% 20%, rgba(var(--artwork-rgb), 0.22), transparent 58%), var(--bg-surface)`,
          }}
        >
          <div className="w-32 h-32 lg:w-36 lg:h-36 shrink-0">
            <ArtworkCover
              src={featuredTrack.coverDataUrl}
              label={featuredTrack.title}
              isVideo={featuredTrack.isVideo}
              roundedClass="rounded-2xl shadow-2xl"
              showPlayOnHover
              isPlaying={isPlaying && currentTrackId === featuredTrack.id}
              onPlay={() => void playTrack(featuredTrack.id)}
            />
          </div>

          <div className="flex-1 min-w-0 text-center sm:text-left">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-mono-studio uppercase tracking-wider bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--accent-border)]">
              <Sparkles className="w-3 h-3" aria-hidden="true" />
              {currentTrackId === featuredTrack.id ? 'En cours d’écoute' : 'Reprendre l’écoute'}
            </span>
            <h2 className="font-display text-2xl lg:text-3xl font-bold text-[var(--text-primary)] truncate mt-2">
              {featuredTrack.title}
            </h2>
            <p className="text-sm text-[var(--text-secondary)] truncate mt-0.5">
              <button
                type="button"
                onClick={() => openArtist(featuredTrack.artist)}
                className="cursor-pointer hover:text-[var(--accent)] hover:underline"
              >
                {featuredTrack.artist}
              </button>{' '}
              • {featuredTrack.album}
            </p>
            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5 mt-4">
              <button
                type="button"
                onClick={() => void playTrack(featuredTrack.id)}
                className="cursor-pointer gx-btn-primary flex items-center gap-2 px-5 py-2.5 rounded-full text-xs font-semibold"
              >
                <Play className="w-3.5 h-3.5" fill="currentColor" aria-hidden="true" />
                <span>Écouter</span>
              </button>
              <button
                type="button"
                onClick={() => setStageOpen(true)}
                className="cursor-pointer gx-btn px-4 py-2.5 rounded-full text-xs font-medium"
              >
                Lecteur Plein Écran
              </button>
              <button
                type="button"
                onClick={() => navigate('studio')}
                className="cursor-pointer gx-btn px-4 py-2.5 rounded-full text-xs font-medium"
              >
                Couper / Boucler
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Recently Played */}
      {recentTracks.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold text-[var(--text-primary)] flex items-center gap-2">
              <Clock className="w-4 h-4 text-[var(--accent)]" aria-hidden="true" />
              Écoutés récemment
            </h2>
            <button
              type="button"
              onClick={() => navigate('library')}
              className="cursor-pointer text-xs text-[var(--text-secondary)] hover:text-[var(--accent)] flex items-center gap-1"
            >
              <span>Tout voir</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {recentTracks.map((tr) => {
              const active = currentTrackId === tr.id;
              return (
                <button
                  key={tr.id}
                  type="button"
                  onClick={() => void playTrack(tr.id)}
                  className={`cursor-pointer group flex items-center gap-3 p-2 rounded-2xl border text-left transition-all ${
                    active
                      ? 'bg-[var(--accent-soft)] border-[var(--accent-border)]'
                      : 'gx-surface hover:border-[var(--border-strong)]'
                  }`}
                >
                  <ArtworkCover
                    src={tr.coverDataUrl}
                    label={tr.title}
                    sizeClass="w-12 h-12"
                    roundedClass="rounded-xl"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
                      {tr.title}
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)] truncate">
                      {tr.artist}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 pr-1.5 font-mono-studio text-[10px] text-[var(--text-muted)]">
                    <span>{formatFileSize(tr.fileSize)}</span>
                    <span>{formatTime(tr.duration)}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Albums Shelf */}
      {albums.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
              Tes Albums
            </h2>
            <button
              type="button"
              onClick={() => {
                useStudioStore.getState().setLibraryTab('albums');
                navigate('library');
              }}
              className="cursor-pointer text-xs text-[var(--text-secondary)] hover:text-[var(--accent)] flex items-center gap-1"
            >
              <span>Explorer ({albums.length})</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6 gap-4">
            {albums.slice(0, 6).map((alb) => (
              <div
                key={alb.key}
                onClick={() => openAlbum(alb.key)}
                className="cursor-pointer group space-y-2"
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
                <div className="min-w-0 px-0.5">
                  <div className="text-xs font-semibold text-[var(--text-primary)] truncate group-hover:text-[var(--accent)] transition-colors">
                    {alb.name}
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)] truncate">
                    {alb.artist}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Mood & Sound Alchemy Instant Presets */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
            Ambiances Alchimie Sonore
          </h2>
          <button
            type="button"
            onClick={() => navigate('alchemy')}
            className="cursor-pointer text-xs text-[var(--text-secondary)] hover:text-[var(--accent)] flex items-center gap-1"
          >
            <span>Réglages audio</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {BUILTIN_SOUND_MODES.slice(0, 4).map((mode) => {
            const active = activeModeId === mode.id;
            return (
              <button
                key={mode.id}
                type="button"
                onClick={() => selectSoundMode(mode.id, true)}
                className={`cursor-pointer text-left p-4 rounded-2xl border transition-all ${
                  active
                    ? 'bg-[var(--accent-soft)] border-[var(--accent-border)]'
                    : 'gx-surface hover:border-[var(--border-strong)]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span
                    className="w-2.5 h-2.5 rounded-full"
                    style={{ backgroundColor: mode.accentColor }}
                  />
                  {mode.defaultSpeed !== undefined && Math.abs(mode.defaultSpeed - 1) > 0.01 && (
                    <span className="font-mono-studio text-[10px] text-[var(--text-muted)]">
                      {mode.defaultSpeed}x
                    </span>
                  )}
                </div>
                <div className="font-display text-sm font-semibold text-[var(--text-primary)] mt-2.5">
                  {mode.name}
                </div>
                <p className="text-[11px] text-[var(--text-secondary)] mt-0.5 line-clamp-2">
                  {mode.subtitle}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Artists & Playlists / Ghost Clips */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 pb-4">
        {artists.length > 0 && (
          <section className="space-y-3">
            <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
              Tes Artistes
            </h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {artists.slice(0, 6).map((art) => (
                <button
                  key={art.name}
                  type="button"
                  onClick={() => openArtist(art.name)}
                  className="cursor-pointer group gx-surface rounded-2xl p-3 flex flex-col items-center text-center gap-2 hover:border-[var(--border-strong)] transition-all"
                >
                  <ArtworkCover
                    src={art.coverDataUrl}
                    label={art.name}
                    sizeClass="w-16 h-16"
                    roundedClass="rounded-full"
                  />
                  <div className="w-full min-w-0">
                    <div className="text-xs font-semibold text-[var(--text-primary)] truncate group-hover:text-[var(--accent)]">
                      {art.name}
                    </div>
                    <div className="text-[10px] font-mono-studio text-[var(--text-muted)]">
                      {art.tracks.length} titre{art.tracks.length > 1 ? 's' : ''}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}

        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
              {ghostClips.length > 0
                ? 'Tes Clips Fantômes'
                : playlists.length > 0
                  ? 'Tes Playlists'
                  : 'À redécouvrir'}
            </h2>
          </div>

          {ghostClips.length > 0 ? (
            <div className="space-y-2">
              {ghostClips.slice(0, 4).map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => void playGhostClip(g.id, false)}
                  className="cursor-pointer w-full gx-surface rounded-2xl p-3 flex items-center justify-between gap-3 hover:border-[var(--border-strong)] text-left"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                      style={{ backgroundColor: `${g.color}20`, color: g.color }}
                    >
                      <Ghost className="w-4 h-4" aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
                        {g.name}
                      </div>
                      <div className="font-mono-studio text-[10px] text-[var(--text-muted)]">
                        {formatTime(g.start)} → {formatTime(g.end)} • {g.speed.toFixed(2)}x
                      </div>
                    </div>
                  </div>
                  <span className="font-mono-studio text-[10px] px-2 py-0.5 rounded-full bg-[var(--cyan-soft)] text-[var(--cyan)]">
                    {formatDurationShort(g.end - g.start)}
                  </span>
                </button>
              ))}
            </div>
          ) : playlists.length > 0 ? (
            <div className="grid grid-cols-2 gap-3">
              {playlists.slice(0, 4).map((pl) => (
                <button
                  key={pl.id}
                  type="button"
                  onClick={() => void playPlaylist(pl.id, 0)}
                  className="cursor-pointer gx-surface rounded-2xl p-2.5 flex items-center gap-3 hover:border-[var(--border-strong)] text-left"
                >
                  <PlaylistMosaic
                    playlist={pl}
                    trackMap={trackMap}
                    ghostTrackMap={ghostTrackMap}
                    sizeClass="w-12 h-12"
                    roundedClass="rounded-xl"
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
                      {pl.name}
                    </div>
                    <div className="text-[10px] font-mono-studio text-[var(--text-muted)]">
                      {pl.items.length} élément{pl.items.length > 1 ? 's' : ''}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          ) : (
            <div className="space-y-1.5">
              {rediscoverTracks.slice(0, 4).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => void playTrack(t.id)}
                  className="cursor-pointer w-full gx-surface rounded-2xl p-2.5 flex items-center justify-between gap-3 hover:border-[var(--border-strong)] text-left"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <ArtworkCover
                      src={t.coverDataUrl}
                      label={t.title}
                      sizeClass="w-10 h-10"
                      roundedClass="rounded-lg"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
                        {t.title}
                      </div>
                      <div className="text-[11px] text-[var(--text-secondary)] truncate">
                        {t.artist}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 font-mono-studio text-[10px] text-[var(--text-muted)]">
                    <span>{formatFileSize(t.fileSize)}</span>
                    <span>{formatTime(t.duration)}</span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
