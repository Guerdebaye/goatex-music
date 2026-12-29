import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  CloudDownload,
  Disc3,
  FolderOpen,
  History,
  Keyboard,
  Monitor,
  Moon,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Sun,
  User,
  WifiOff,
} from 'lucide-react';
import { isAndroidApp } from '../platform/bridge';
import { useStudioStore } from '../store/useStudioStore';
import type { ThemeMode } from '../types/audio';
import { buildAlbums, buildArtists, formatListenTime } from '../utils/library';
import { ArtworkCover } from './ArtworkCover';
import { GoatexFox, MUSIC_FOX_EXPRESSIONS, type FoxExpression } from './GoatexFox';
import { GoatexLogo } from './GoatexLogo';

export const SettingsProfileView: React.FC = () => {
  const tracks = useStudioStore((s) => s.tracks);
  const ghostClips = useStudioStore((s) => s.ghostClips);
  const totalListenSeconds = useStudioStore((s) => s.totalListenSeconds);
  const userName = useStudioStore((s) => s.userName);
  const setUserName = useStudioStore((s) => s.setUserName);
  const theme = useStudioStore((s) => s.theme);
  const setTheme = useStudioStore((s) => s.setTheme);
  const clipsExportDir = useStudioStore((s) => s.clipsExportDir);
  const chooseExportDir = useStudioStore((s) => s.chooseExportDir);
  const captureLookbackSec = useStudioStore((s) => s.captureLookbackSec);
  const setCaptureLookbackSec = useStudioStore((s) => s.setCaptureLookbackSec);
  const resetListeningStats = useStudioStore((s) => s.resetListeningStats);
  const playTrack = useStudioStore((s) => s.playTrack);
  const openArtist = useStudioStore((s) => s.openArtist);
  const updateStatus = useStudioStore((s) => s.updateStatus);
  const checkForUpdates = useStudioStore((s) => s.checkForUpdates);
  const applyUpdate = useStudioStore((s) => s.applyUpdate);
  const rollbackOta = useStudioStore((s) => s.rollbackOta);

  const [nameInput, setNameInput] = useState(userName);
  const [previewExpr, setPreviewExpr] = useState<FoxExpression>('listening');
  const android = isAndroidApp();

  useEffect(() => {
    setNameInput(userName);
  }, [userName]);

  const albums = useMemo(() => buildAlbums(tracks), [tracks]);
  const artists = useMemo(() => buildArtists(tracks), [tracks]);
  const topTracks = useMemo(
    () =>
      tracks
        .filter((t) => (t.playCount || 0) > 0)
        .sort((a, b) => (b.playCount || 0) - (a.playCount || 0))
        .slice(0, 5),
    [tracks]
  );
  const topArtists = useMemo(
    () => artists.filter((a) => a.totalPlays > 0).slice(0, 4),
    [artists]
  );

  const shortcuts = [
    { keys: 'Espace', desc: 'Lecture / Pause' },
    { keys: 'N · Maj+→ · Ctrl+→ · ⏭', desc: 'Musique suivante' },
    { keys: 'P · Maj+← · Ctrl+← · ⏮', desc: 'Musique précédente' },
    { keys: '← / →', desc: 'Reculer / Avancer de 5 secondes' },
    { keys: 'Ctrl + Alt + C', desc: 'Capture rétroactive GLOBALE (même app réduite)' },
    { keys: 'Ctrl + K', desc: 'Ouvrir la Recherche globale' },
    { keys: '[ / ]', desc: 'Capturer le Point A / Point B sur la tête de lecture' },
    { keys: 'L', desc: 'Activer / désactiver la boucle A–B' },
    { keys: 'M', desc: 'Poser un marqueur repère sur la forme d’onde' },
    { keys: 'Alt + ← / →', desc: 'Navigation Précédent / Suivant entre les écrans' },
    { keys: 'F1 ou ?', desc: 'Ouvrir le Guide d’utilisation interactif' },
  ];

  const themeOptions: { id: ThemeMode; label: string; desc: string; icon: React.ReactNode }[] = [
    {
      id: 'dark',
      label: 'Sombre (Obsidian)',
      desc: 'Noir profond studio, contrastes calibrés',
      icon: <Moon className="w-4 h-4" aria-hidden="true" />,
    },
    {
      id: 'light',
      label: 'Clair (Pure Gallery)',
      desc: 'Blanc pur lumineux, encre marine GOATEX',
      icon: <Sun className="w-4 h-4" aria-hidden="true" />,
    },
    {
      id: 'system',
      label: 'Système',
      desc: 'Suit automatiquement l’apparence Windows',
      icon: <Monitor className="w-4 h-4" aria-hidden="true" />,
    },
  ];

  return (
    <div className="h-full overflow-y-auto px-6 lg:px-8 py-6 space-y-8 max-w-5xl">
      <div>
        <h1 className="font-display text-3xl font-bold text-[var(--text-primary)]">
          Profil &amp; Paramètres
        </h1>
        <p className="text-xs text-[var(--text-secondary)] mt-1">
          Personnalise ton environnement GOATEX MUSIC et retrouve tes habitudes d’écoute locales.
        </p>
      </div>

      {/* Real Local Listening Profile */}
      <section className="gx-surface rounded-3xl p-5 lg:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-[var(--accent-soft)] border border-[var(--accent-border)] flex items-center justify-center text-[var(--accent)]">
              <User className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <div className="text-[10px] font-mono-studio uppercase tracking-widest text-[var(--text-muted)]">
                Profil local hors ligne
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setUserName(nameInput);
                }}
                className="flex items-center gap-2 mt-1"
              >
                <input
                  type="text"
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  onBlur={() => setUserName(nameInput)}
                  aria-label="Nom d'affichage"
                  className="px-2.5 py-1 rounded-lg bg-[var(--bg-well)] border border-[var(--border-subtle)] text-sm font-semibold text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                />
              </form>
            </div>
          </div>

          <button
            type="button"
            onClick={resetListeningStats}
            className="cursor-pointer gx-btn flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs text-[var(--text-secondary)]"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Réinitialiser l’historique</span>
          </button>
        </div>

        {/* Real Metrics Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            {
              label: 'Temps d’écoute',
              val: formatListenTime(totalListenSeconds),
              icon: <Clock className="w-3.5 h-3.5 text-[var(--accent)]" aria-hidden="true" />,
            },
            {
              label: 'Morceaux locaux',
              val: String(tracks.length),
              icon: <Disc3 className="w-3.5 h-3.5 text-[var(--cyan)]" aria-hidden="true" />,
            },
            {
              label: 'Albums / Artistes',
              val: `${albums.length} / ${artists.length}`,
              icon: <User className="w-3.5 h-3.5 text-[var(--emerald)]" aria-hidden="true" />,
            },
            {
              label: 'Clips & Fantômes',
              val: String(ghostClips.length + tracks.filter((t) => t.isExportedClip).length),
              icon: <History className="w-3.5 h-3.5 text-[var(--amber)]" aria-hidden="true" />,
            },
          ].map((stat) => (
            <div key={stat.label} className="gx-well rounded-2xl p-3.5 space-y-1">
              <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
                {stat.icon}
                <span>{stat.label}</span>
              </div>
              <div className="font-display text-xl font-bold text-[var(--text-primary)] font-mono-studio">
                {stat.val}
              </div>
            </div>
          ))}
        </div>

        {/* Top Played Real Tracks & Artists */}
        {(topTracks.length > 0 || topArtists.length > 0) && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-[var(--border-subtle)]">
            {topTracks.length > 0 && (
              <div className="space-y-2">
                <div className="text-[11px] font-mono-studio uppercase tracking-wider text-[var(--text-muted)]">
                  Morceaux les plus écoutés
                </div>
                {topTracks.map((t, i) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => void playTrack(t.id)}
                    className="cursor-pointer w-full flex items-center gap-2.5 p-1.5 rounded-xl hover:bg-[var(--bg-surface-hover)] text-left"
                  >
                    <span className="font-mono-studio text-[10px] text-[var(--text-muted)] w-4">
                      {i + 1}
                    </span>
                    <ArtworkCover
                      src={t.coverDataUrl}
                      label={t.title}
                      sizeClass="w-8 h-8"
                      roundedClass="rounded-lg"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-medium text-[var(--text-primary)] truncate">
                        {t.title}
                      </div>
                      <div className="text-[10px] text-[var(--text-secondary)] truncate">
                        {t.artist}
                      </div>
                    </div>
                    <span className="font-mono-studio text-[10px] text-[var(--accent)]">
                      {t.playCount}×
                    </span>
                  </button>
                ))}
              </div>
            )}

            {topArtists.length > 0 && (
              <div className="space-y-2">
                <div className="text-[11px] font-mono-studio uppercase tracking-wider text-[var(--text-muted)]">
                  Artistes les plus écoutés
                </div>
                {topArtists.map((a) => (
                  <button
                    key={a.name}
                    type="button"
                    onClick={() => openArtist(a.name)}
                    className="cursor-pointer w-full flex items-center gap-2.5 p-1.5 rounded-xl hover:bg-[var(--bg-surface-hover)] text-left"
                  >
                    <ArtworkCover
                      src={a.coverDataUrl}
                      label={a.name}
                      sizeClass="w-8 h-8"
                      roundedClass="rounded-full"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-medium text-[var(--text-primary)] truncate">
                        {a.name}
                      </div>
                      <div className="text-[10px] text-[var(--text-secondary)]">
                        {a.tracks.length} titre{a.tracks.length > 1 ? 's' : ''}
                      </div>
                    </div>
                    <span className="font-mono-studio text-[10px] text-[var(--accent)]">
                      {a.totalPlays} écoutes
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Theme Appearance Switcher */}
      <section className="gx-surface rounded-3xl p-5 lg:p-6 space-y-4">
        <div>
          <h2 className="font-display text-base font-bold text-[var(--text-primary)]">
            Apparence &amp; Thème
          </h2>
          <p className="text-xs text-[var(--text-secondary)] mt-0.5">
            Choisis entre l’atmosphère sombre Obsidian Stage et la pureté lumineuse Pure Gallery.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {themeOptions.map((opt) => {
            const active = theme === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setTheme(opt.id)}
                className={`cursor-pointer p-4 rounded-2xl border text-left transition-all ${
                  active
                    ? 'bg-[var(--accent-soft)] border-[var(--accent-border)]'
                    : 'gx-well hover:border-[var(--border-strong)]'
                }`}
              >
                <div className={active ? 'text-[var(--accent)]' : 'text-[var(--text-secondary)]'}>
                  {opt.icon}
                </div>
                <div className="text-xs font-semibold text-[var(--text-primary)] mt-2.5">
                  {opt.label}
                </div>
                <div className="text-[11px] text-[var(--text-secondary)] mt-0.5">{opt.desc}</div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Audio Export & Instant Capture Preferences */}
      <section className="gx-surface rounded-3xl p-5 lg:p-6 space-y-4">
        <h2 className="font-display text-base font-bold text-[var(--text-primary)]">
          Audio, Découpage &amp; Capture
        </h2>

        <div className="flex flex-wrap items-center justify-between gap-3 gx-well rounded-2xl p-3.5">
          <div className="min-w-0 flex-1">
            <div className="text-xs font-medium text-[var(--text-primary)]">
              Dossier de sauvegarde des clips exportés
            </div>
            <div className="font-mono-studio text-[11px] text-[var(--text-muted)] truncate mt-0.5">
              {clipsExportDir}
            </div>
          </div>
          {!android && (
            <button
              type="button"
              onClick={() => void chooseExportDir()}
              className="cursor-pointer gx-btn flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-medium shrink-0"
            >
              <FolderOpen className="w-3.5 h-3.5 text-[var(--accent)]" aria-hidden="true" />
              <span>Modifier</span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 gx-well rounded-2xl p-3.5">
          <div>
            <div className="text-xs font-medium text-[var(--text-primary)]">
              Fenêtre de capture rétroactive globale (Ctrl + Alt + C)
            </div>
            <div className="text-[11px] text-[var(--text-secondary)]">
              Isole instantanément les dernières secondes écoutées en boucle A–B.
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            {[5, 10, 15, 30].map((sec) => (
              <button
                key={sec}
                type="button"
                onClick={() => setCaptureLookbackSec(sec)}
                className={`cursor-pointer px-3 py-1.5 rounded-full font-mono-studio text-xs border transition-colors ${
                  captureLookbackSec === sec
                    ? 'bg-[var(--accent)] text-white border-[var(--accent)]'
                    : 'gx-btn'
                }`}
              >
                -{sec}s
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Keyboard Shortcuts Reference */}
      <section className="gx-surface rounded-3xl p-5 lg:p-6 space-y-3">
        <div className="flex items-center gap-2">
          <Keyboard className="w-4 h-4 text-[var(--accent)]" aria-hidden="true" />
          <h2 className="font-display text-base font-bold text-[var(--text-primary)]">
            Raccourcis Clavier
          </h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-2">
          {shortcuts.map((s) => (
            <div
              key={s.keys}
              className="flex items-center justify-between gap-3 py-2 border-b border-[var(--border-subtle)] last:border-0"
            >
              <span className="text-xs text-[var(--text-secondary)]">{s.desc}</span>
              <kbd className="shrink-0 px-2 py-0.5 rounded-md bg-[var(--bg-well)] border border-[var(--border-subtle)] font-mono-studio text-[10px] text-[var(--accent)]">
                {s.keys}
              </kbd>
            </div>
          ))}
        </div>
      </section>

      {/* Automatic Updates (OTA Live Bundle + Native Releases) */}
      <section className="gx-surface rounded-3xl p-5 lg:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <CloudDownload className="w-4 h-4 text-[var(--accent)]" aria-hidden="true" />
              <h2 className="font-display text-base font-bold text-[var(--text-primary)]">
                Mises à jour automatiques
              </h2>
            </div>
            <p className="text-xs text-[var(--text-secondary)] mt-0.5">
              Les nouvelles améliorations publiées sur GitHub se synchronisent automatiquement dès
              qu’une connexion est détectée — sans jamais perturber le mode 100 % hors ligne.
            </p>
          </div>

          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-mono-studio border ${
              updateStatus.state === 'ready'
                ? 'bg-[var(--emerald)]/15 text-[var(--emerald)] border-[var(--emerald)]/40'
                : updateStatus.state === 'downloading' || updateStatus.state === 'checking'
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)] border-[var(--accent-border)]'
                  : updateStatus.state === 'offline' || updateStatus.state === 'error'
                    ? 'bg-[var(--amber)]/15 text-[var(--amber)] border-[var(--amber)]/40'
                    : 'bg-[var(--bg-well)] text-[var(--text-secondary)] border-[var(--border-subtle)]'
            }`}
          >
            {updateStatus.state === 'ready' && <Sparkles className="w-3 h-3" aria-hidden="true" />}
            {updateStatus.state === 'up-to-date' && (
              <CheckCircle2 className="w-3 h-3 text-[var(--emerald)]" aria-hidden="true" />
            )}
            {updateStatus.state === 'offline' && <WifiOff className="w-3 h-3" aria-hidden="true" />}
            {(updateStatus.state === 'checking' || updateStatus.state === 'downloading') && (
              <RefreshCw className="w-3 h-3 animate-spin" aria-hidden="true" />
            )}
            <span>
              {updateStatus.state === 'checking' && 'Vérification…'}
              {updateStatus.state === 'downloading' &&
                `Téléchargement ${updateStatus.progress ?? 0}%`}
              {updateStatus.state === 'ready' && 'Mise à jour prête'}
              {updateStatus.state === 'up-to-date' && 'À jour'}
              {updateStatus.state === 'offline' && 'Mode hors ligne'}
              {updateStatus.state === 'error' && 'Erreur de vérification'}
              {updateStatus.state === 'idle' && 'Synchronisation auto active'}
            </span>
          </span>
        </div>

        <div className="gx-well rounded-2xl p-4 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <div className="text-[10px] font-mono-studio uppercase tracking-wider text-[var(--text-muted)]">
                Version de l’application
              </div>
              <div className="font-mono-studio font-semibold text-[var(--text-primary)] mt-0.5">
                v{updateStatus.currentAppVersion}
              </div>
            </div>
            <div>
              <div className="text-[10px] font-mono-studio uppercase tracking-wider text-[var(--text-muted)]">
                Module interface actif (OTA)
              </div>
              <div className="font-mono-studio font-semibold text-[var(--text-primary)] mt-0.5 truncate">
                {updateStatus.currentBundleVersion}
              </div>
            </div>
          </div>

          {updateStatus.state === 'downloading' && (
            <div className="space-y-1">
              <div className="h-1.5 w-full rounded-full bg-[var(--bg-surface)] overflow-hidden">
                <div
                  className="h-full bg-[var(--accent)] transition-all duration-300"
                  style={{ width: `${Math.max(8, updateStatus.progress ?? 10)}%` }}
                />
              </div>
              {updateStatus.notes && (
                <div className="text-[11px] text-[var(--text-secondary)]">{updateStatus.notes}</div>
              )}
            </div>
          )}

          {updateStatus.state === 'ready' && (
            <div className="rounded-xl bg-[var(--accent-soft)] border border-[var(--accent-border)] p-3 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold text-[var(--text-primary)]">
                  Nouvelle version prête : {updateStatus.availableVersion}
                </div>
                {updateStatus.notes && (
                  <div className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                    {updateStatus.notes}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => void applyUpdate()}
                className="cursor-pointer gx-btn-primary px-4 py-2 rounded-full text-xs font-semibold shrink-0"
              >
                Appliquer maintenant
              </button>
            </div>
          )}

          {updateStatus.error && (
            <div className="text-[11px] text-[var(--text-secondary)] font-mono-studio">
              {updateStatus.error}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              disabled={updateStatus.state === 'checking' || updateStatus.state === 'downloading'}
              onClick={() => void checkForUpdates(false)}
              className="cursor-pointer gx-btn flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-medium disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-[var(--accent)] ${
                  updateStatus.state === 'checking' ? 'animate-spin' : ''
                }`}
                aria-hidden="true"
              />
              <span>Vérifier les mises à jour</span>
            </button>

            {updateStatus.otaActive && (
              <button
                type="button"
                onClick={() => void rollbackOta()}
                className="cursor-pointer gx-btn flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs text-[var(--text-secondary)]"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Revenir à la version intégrée</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* About, Animated Discret Identity (16 Musical Animations) & Creator Credits */}
      <section className="gx-surface rounded-3xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-[10px] font-mono-studio uppercase tracking-[0.2em] text-[var(--text-muted)]">
            À propos &amp; Identité Animée (Mode Discret)
          </div>
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent('goatex-replay-splash'))}
            className="cursor-pointer gx-btn flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium"
          >
            <Sparkles className="w-3.5 h-3.5 text-[var(--accent)]" aria-hidden="true" />
            <span>Rejouer l’intro</span>
          </button>
        </div>

        <GoatexLogo variant="about" expr={previewExpr} />

        {/* Interactive 16 Musical Expressions Showcase */}
        <div className="rounded-2xl gx-well p-4 space-y-3 border border-[var(--border-subtle)]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-16 h-16 flex items-center justify-center shrink-0">
                <GoatexFox expr={previewExpr} trackCursor className="w-full h-full drop-shadow-[0_4px_10px_rgba(0,0,0,0.25)]" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[var(--text-primary)]">
                  {MUSIC_FOX_EXPRESSIONS.find((e) => e.id === previewExpr)?.num} ·{' '}
                  {MUSIC_FOX_EXPRESSIONS.find((e) => e.id === previewExpr)?.name}
                </div>
                <div className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                  {MUSIC_FOX_EXPRESSIONS.find((e) => e.id === previewExpr)?.usage}
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {MUSIC_FOX_EXPRESSIONS.map((item) => {
              const active = item.id === previewExpr;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setPreviewExpr(item.id)}
                  className={`cursor-pointer px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors ${
                    active
                      ? 'gx-btn-primary'
                      : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-[var(--border-subtle)]'
                  }`}
                >
                  <span className="font-mono-studio text-[10px] opacity-75 mr-1">{item.num}</span>
                  {item.name}
                </button>
              );
            })}
          </div>
        </div>

        <div className="pt-4 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
          <span>
            Application musicale 100 % hors ligne — moteur Web Audio DSP &amp; FFmpeg embarqué.
          </span>
          <span className="font-mono-studio text-[11px] text-[var(--text-muted)]">
            © {new Date().getFullYear()} Hyacinthe Guerdebaye Mouledjim
          </span>
        </div>
      </section>
    </div>
  );
};
