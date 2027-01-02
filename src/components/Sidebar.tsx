import React, { useState } from 'react';
import { motion } from 'framer-motion';
import {
  AudioWaveform,
  BookOpen,
  Download,
  FileAudio,
  FolderOpen,
  Ghost,
  Heart,
  Home,
  Library,
  ListMusic,
  Plus,
  Search,
  Settings,
  Sliders,
  Trash2,
} from 'lucide-react';
import { useStudioStore } from '../store/useStudioStore';
import type { NavSection } from '../types/audio';
import { GoatexLogo } from './GoatexLogo';

export const Sidebar: React.FC = () => {
  const navHistory = useStudioStore((s) => s.navHistory);
  const navIndex = useStudioStore((s) => s.navIndex);
  const navigate = useStudioStore((s) => s.navigate);
  const tracks = useStudioStore((s) => s.tracks);
  const ghostClips = useStudioStore((s) => s.ghostClips);
  const playlists = useStudioStore((s) => s.playlists);
  const createPlaylist = useStudioStore((s) => s.createPlaylist);
  const deletePlaylist = useStudioStore((s) => s.deletePlaylist);
  const importFiles = useStudioStore((s) => s.importFiles);
  const importFolder = useStudioStore((s) => s.importFolder);
  const loop = useStudioStore((s) => s.loop);
  const workingMode = useStudioStore((s) => s.workingMode);
  const downloadHistory = useStudioStore((s) => s.downloadHistory);

  const [creatingPl, setCreatingPl] = useState(false);
  const [newPlName, setNewPlName] = useState('');

  const curNav = navHistory[navIndex] || { section: 'home' };
  const favCount =
    tracks.filter((t) => t.isFavorite).length + ghostClips.filter((g) => g.isFavorite).length;
  const clipsCount = tracks.filter((t) => t.isExportedClip).length + ghostClips.length;
  const activeDownload = downloadHistory.find(
    (d) => d.status === 'preparing' || d.status === 'downloading' || d.status === 'processing'
  );

  const listenItems: { id: NavSection; label: string; count?: number; icon: React.ReactNode }[] = [
    { id: 'home', label: 'Accueil', icon: <Home className="w-4 h-4" aria-hidden="true" /> },
    { id: 'search', label: 'Recherche', icon: <Search className="w-4 h-4" aria-hidden="true" /> },
    {
      id: 'library',
      label: 'Bibliothèque',
      count: tracks.length || undefined,
      icon: <Library className="w-4 h-4" aria-hidden="true" />,
    },
    {
      id: 'favorites',
      label: 'Favoris',
      count: favCount || undefined,
      icon: <Heart className="w-4 h-4" aria-hidden="true" />,
    },
  ];

  const studioItems: {
    id: NavSection;
    label: string;
    badge?: string;
    dot?: boolean;
    icon: React.ReactNode;
  }[] = [
      {
        id: 'studio',
        label: 'Studio A–B & Coupe',
        dot: loop.enabled,
        icon: <AudioWaveform className="w-4 h-4" aria-hidden="true" />,
      },
      {
        id: 'clips',
        label: 'Clips & Fantômes',
        badge: clipsCount > 0 ? String(clipsCount) : undefined,
        icon: <Ghost className="w-4 h-4" aria-hidden="true" />,
      },
      {
        id: 'alchemy',
        label: 'Alchimie Sonore',
        badge: workingMode.id !== 'studio-flat' ? 'ON' : undefined,
        icon: <Sliders className="w-4 h-4" aria-hidden="true" />,
      },
      {
        id: 'download',
        label: 'Télécharger',
        badge: activeDownload
          ? `${activeDownload.percent}%`
          : downloadHistory.length > 0
            ? String(downloadHistory.length)
            : undefined,
        dot: Boolean(activeDownload),
        icon: <Download className="w-4 h-4 text-[var(--cyan)]" aria-hidden="true" />,
      },
    ];

  const handleCreatePlaylist = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPlName.trim()) return;
    createPlaylist(newPlName.trim());
    setNewPlName('');
    setCreatingPl(false);
  };

  const renderNavBtn = (
    id: NavSection,
    label: string,
    icon: React.ReactNode,
    badge?: string | number,
    dot?: boolean
  ) => {
    const active =
      curNav.section === id ||
      (id === 'library' && (curNav.section === 'album' || curNav.section === 'artist'));

    return (
      <button
        key={id}
        type="button"
        onClick={() => navigate(id)}
        title={label}
        className={`cursor-pointer relative w-full flex items-center justify-center lg:justify-between px-2.5 py-2 rounded-xl text-[13px] font-medium transition-colors ${active
          ? 'text-[var(--accent)]'
          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]'
          }`}
      >
        {active && (
          <motion.span
            layoutId="goatex-sidebar-pill"
            transition={{ type: 'spring', stiffness: 420, damping: 34 }}
            className="absolute inset-0 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent-border)]"
          />
        )}
        <span className="relative z-10 flex items-center gap-2.5 min-w-0">
          <span className="shrink-0">{icon}</span>
          <span className="hidden lg:inline truncate">{label}</span>
        </span>
        {(badge !== undefined || dot) && (
          <span className="relative z-10 hidden lg:flex items-center gap-1.5 shrink-0">
            {dot && (
              <span className="w-2 h-2 rounded-full bg-[var(--amber)] shadow-[0_0_8px_var(--amber)]" />
            )}
            {badge !== undefined && (
              <span className="font-mono-studio text-[10px] px-1.5 py-0.5 rounded-md bg-[var(--bg-well)] text-[var(--text-muted)]">
                {badge}
              </span>
            )}
          </span>
        )}
      </button>
    );
  };

  return (
    <aside className="hidden md:flex w-[74px] lg:w-[248px] shrink-0 bg-[var(--bg-rail)] border-r border-[var(--border-subtle)] flex-col overflow-hidden transition-[width] duration-200">
      {/* Official GOATEX Logo Lockup on Pure White */}
      <div className="px-3 lg:px-4 pt-4 pb-3 flex items-center justify-center lg:justify-start">
        <button
          type="button"
          onClick={() => navigate('home')}
          className="cursor-pointer text-left focus-visible:rounded-xl"
          aria-label="Accueil GOATEX MUSIC"
        >
          <span className="hidden lg:block">
            <GoatexLogo variant="sidebar" />
          </span>
          <span className="block lg:hidden">
            <GoatexLogo variant="sidebar-compact" />
          </span>
        </button>
      </div>

      {/* Scrollable Navigation Content */}
      <div className="flex-1 min-h-0 overflow-y-auto px-2.5 lg:px-3 space-y-5 pb-3">
        {/* Territory 1: Listen & Discover */}
        <nav aria-label="Navigation principale" className="space-y-0.5">
          <div className="hidden lg:block px-2.5 pb-1.5 text-[10px] font-mono-studio font-semibold uppercase tracking-[0.16em] text-[var(--text-muted)]">
            Écoute
          </div>
          {listenItems.map((it) => renderNavBtn(it.id, it.label, it.icon, it.count))}
          <div className="block lg:hidden">
            {renderNavBtn(
              'playlists',
              'Playlists',
              <ListMusic className="w-4 h-4" aria-hidden="true" />,
              playlists.length || undefined
            )}
          </div>
        </nav>

        {/* Territory 2: GOATEX Pro Audio Workshop */}
        <nav aria-label="Atelier audio" className="space-y-0.5">
          <div className="hidden lg:block px-2.5 pb-1.5 text-[10px] font-mono-studio font-semibold uppercase tracking-[0.16em] text-[var(--text-muted)]">
            Atelier Audio
          </div>
          {studioItems.map((it) => renderNavBtn(it.id, it.label, it.icon, it.badge, it.dot))}
        </nav>

        {/* Territory 3: Playlists */}
        <div className="hidden lg:block space-y-1">
          <div className="flex items-center justify-between px-2.5 pb-1">
            <button
              type="button"
              onClick={() => navigate('playlists')}
              className="cursor-pointer text-[10px] font-mono-studio font-semibold uppercase tracking-[0.16em] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              Playlists ({playlists.length})
            </button>
            <button
              type="button"
              onClick={() => setCreatingPl((v) => !v)}
              aria-label="Créer une playlist"
              title="Nouvelle playlist"
              className="cursor-pointer p-1 rounded-md text-[var(--text-muted)] hover:text-[var(--accent)] hover:bg-[var(--bg-surface-hover)] transition-colors"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          {creatingPl && (
            <form onSubmit={handleCreatePlaylist} className="px-1 pb-1.5 flex gap-1.5">
              <input
                type="text"
                value={newPlName}
                onChange={(e) => setNewPlName(e.target.value)}
                placeholder="Nom de la playlist…"
                autoFocus
                className="w-full px-2.5 py-1.5 text-xs rounded-lg bg-[var(--bg-well)] border border-[var(--accent-border)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
              />
              <button
                type="submit"
                className="cursor-pointer px-2.5 py-1 rounded-lg text-xs font-semibold gx-btn-primary"
              >
                OK
              </button>
            </form>
          )}

          {playlists.length === 0 ? (
            <p className="px-2.5 py-1 text-[11px] text-[var(--text-muted)] leading-relaxed">
              Mixe morceaux complets et Clips Fantômes.
            </p>
          ) : (
            <div className="space-y-0.5">
              {playlists.map((pl) => {
                const active = curNav.section === 'playlists' && curNav.param === pl.id;
                return (
                  <div
                    key={pl.id}
                    className={`group flex items-center justify-between rounded-xl px-2.5 py-1.5 text-xs transition-colors ${active
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-medium'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]'
                      }`}
                  >
                    <button
                      type="button"
                      onClick={() => navigate('playlists', pl.id)}
                      className="cursor-pointer flex items-center gap-2 min-w-0 flex-1 text-left"
                    >
                      <ListMusic className="w-3.5 h-3.5 shrink-0 opacity-75" aria-hidden="true" />
                      <span className="truncate">{pl.name}</span>
                    </button>
                    <div className="flex items-center gap-1 shrink-0">
                      <span className="font-mono-studio text-[10px] text-[var(--text-muted)]">
                        {pl.items.length}
                      </span>
                      <button
                        type="button"
                        onClick={() => deletePlaylist(pl.id)}
                        aria-label={`Supprimer ${pl.name}`}
                        className="cursor-pointer opacity-0 group-hover:opacity-100 p-0.5 text-[var(--text-muted)] hover:text-[var(--crimson)]"
                      >
                        <Trash2 className="w-3 h-3" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Utility Dock: Import + Profile/Settings */}
      <div className="p-2.5 lg:p-3 border-t border-[var(--border-subtle)] space-y-2">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => void importFiles()}
            title="Importer des fichiers audio"
            className="cursor-pointer gx-btn flex items-center justify-center gap-1.5 px-2 py-2 rounded-xl text-[11px] font-medium"
          >
            <FileAudio className="w-3.5 h-3.5 text-[var(--accent)]" aria-hidden="true" />
            <span className="hidden lg:inline">Fichiers</span>
          </button>
          <button
            type="button"
            onClick={() => void importFolder()}
            title="Importer un dossier complet"
            className="cursor-pointer gx-btn flex items-center justify-center gap-1.5 px-2 py-2 rounded-xl text-[11px] font-medium"
          >
            <FolderOpen className="w-3.5 h-3.5 text-[var(--cyan)]" aria-hidden="true" />
            <span className="hidden lg:inline">Dossier</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => navigate('guide')}
          title="Guide d’utilisation & Raccourcis (F1)"
          className={`cursor-pointer w-full flex items-center justify-center lg:justify-between px-2.5 py-2 rounded-xl text-xs font-medium transition-colors ${curNav.section === 'guide'
            ? 'bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--accent-border)]'
            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] border border-transparent'
            }`}
        >
          <span className="flex items-center gap-2">
            <BookOpen className="w-4 h-4 shrink-0 text-[var(--cyan)]" aria-hidden="true" />
            <span className="hidden lg:inline">Guide rapide</span>
          </span>
          <span className="hidden lg:inline font-mono-studio text-[9px] text-[var(--text-muted)]">
            F1
          </span>
        </button>

        <button
          type="button"
          onClick={() => navigate('settings')}
          title="Profil, Paramètres & À propos"
          className={`cursor-pointer w-full flex items-center justify-center lg:justify-between px-2.5 py-2 rounded-xl text-xs font-medium transition-colors ${curNav.section === 'settings'
            ? 'bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--accent-border)]'
            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] border border-transparent'
            }`}
        >
          <span className="flex items-center gap-2">
            <Settings className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="hidden lg:inline">Profil &amp; Paramètres</span>
          </span>
          <span className="hidden lg:inline-flex items-center gap-1 text-[9px] font-mono-studio text-[var(--emerald)]">
            <span className="w-1.5 h-1.5 rounded-full bg-[var(--emerald)]" />
            LOCAL
          </span>
        </button>
      </div>
    </aside>
  );
};
