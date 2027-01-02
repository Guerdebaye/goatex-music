import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AudioWaveform,
  BookOpen,
  Download,
  FileAudio,
  FolderSearch,
  Ghost,
  Heart,
  Home,
  Library,
  ListMusic,
  MoreHorizontal,
  Search,
  Settings,
  Sliders,
  X,
} from 'lucide-react';
import { isAndroidApp } from '../platform/bridge';
import { useStudioStore } from '../store/useStudioStore';
import type { NavSection } from '../types/audio';

export const MobileNavBar: React.FC = () => {
  const navHistory = useStudioStore((s) => s.navHistory);
  const navIndex = useStudioStore((s) => s.navIndex);
  const navigate = useStudioStore((s) => s.navigate);
  const loop = useStudioStore((s) => s.loop);
  const downloadHistory = useStudioStore((s) => s.downloadHistory);
  const importFiles = useStudioStore((s) => s.importFiles);
  const importFolder = useStudioStore((s) => s.importFolder);
  const moreOpen = useStudioStore((s) => s.mobileDrawerOpen);
  const setMoreOpen = useStudioStore((s) => s.setMobileDrawerOpen);
  const activeDownload = downloadHistory.find(
    (d) => d.status === 'preparing' || d.status === 'downloading' || d.status === 'processing'
  );

  const curSection = navHistory[navIndex]?.section || 'home';
  const android = isAndroidApp();

  const primaryTabs: { id: NavSection; label: string; dot?: boolean; icon: React.ReactNode }[] = [
    { id: 'home', label: 'Accueil', icon: <Home className="w-5 h-5" aria-hidden="true" /> },
    { id: 'library', label: 'Biblio', icon: <Library className="w-5 h-5" aria-hidden="true" /> },
    {
      id: 'studio',
      label: 'Studio',
      dot: loop.enabled,
      icon: <AudioWaveform className="w-5 h-5" aria-hidden="true" />,
    },
    { id: 'alchemy', label: 'Alchimie', icon: <Sliders className="w-5 h-5" aria-hidden="true" /> },
  ];

  const isMoreSection =
    curSection === 'playlists' ||
    curSection === 'favorites' ||
    curSection === 'clips' ||
    curSection === 'search' ||
    curSection === 'download' ||
    curSection === 'guide' ||
    curSection === 'settings';

  const openFromDrawer = (sec: NavSection) => {
    setMoreOpen(false);
    navigate(sec);
  };

  return (
    <>
      <nav
        aria-label="Navigation mobile"
        className="md:hidden shrink-0 gx-glass border-t border-[var(--border-subtle)] px-1 pt-1 pb-[max(0.35rem,env(safe-area-inset-bottom))] grid grid-cols-5 z-30"
      >
        {primaryTabs.map((t) => {
          const active =
            curSection === t.id ||
            (t.id === 'library' && (curSection === 'album' || curSection === 'artist'));
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setMoreOpen(false);
                navigate(t.id);
              }}
              className={`cursor-pointer relative flex flex-col items-center justify-center gap-0.5 min-h-[48px] rounded-xl transition-colors ${
                active ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'
              }`}
            >
              <span className="relative">
                {t.icon}
                {t.dot && (
                  <span className="absolute -top-0.5 -right-1 w-2 h-2 rounded-full bg-[var(--amber)]" />
                )}
              </span>
              <span className="text-[10px] font-medium">{t.label}</span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => setMoreOpen(!moreOpen)}
          className={`cursor-pointer relative flex flex-col items-center justify-center gap-0.5 min-h-[48px] rounded-xl transition-colors ${
            moreOpen || isMoreSection ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'
          }`}
        >
          <MoreHorizontal className="w-5 h-5" aria-hidden="true" />
          {activeDownload && (
            <span className="absolute top-1.5 right-3 w-2 h-2 rounded-full bg-[var(--cyan)] animate-pulse" />
          )}
          <span className="text-[10px] font-medium">{activeDownload ? `${activeDownload.percent}%` : 'Plus'}</span>
        </button>
      </nav>

      {/* Mobile Bottom Sheet for Extra Sections & Local Audio Import */}
      <AnimatePresence>
        {moreOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setMoreOpen(false)}
            className="md:hidden fixed inset-0 z-40 bg-black/60 backdrop-blur-xs flex items-end"
          >
            <motion.div
              initial={{ y: 240 }}
              animate={{ y: 0 }}
              exit={{ y: 240 }}
              transition={{ type: 'spring', stiffness: 360, damping: 32 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full gx-elevated rounded-t-3xl p-5 pb-7 space-y-4"
            >
              <div className="flex items-center justify-between">
                <span className="font-display text-sm font-bold text-[var(--text-primary)]">
                  GOATEX MUSIC — Menu
                </span>
                <button
                  type="button"
                  onClick={() => setMoreOpen(false)}
                  aria-label="Fermer le menu"
                  className="cursor-pointer p-1.5 rounded-full text-[var(--text-muted)]"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                {[
                  { id: 'favorites' as NavSection, label: 'Favoris', icon: <Heart className="w-4 h-4 text-[var(--crimson)]" /> },
                  { id: 'playlists' as NavSection, label: 'Playlists', icon: <ListMusic className="w-4 h-4 text-[var(--accent)]" /> },
                  { id: 'clips' as NavSection, label: 'Clips & Fantômes', icon: <Ghost className="w-4 h-4 text-[var(--cyan)]" /> },
                  { id: 'search' as NavSection, label: 'Recherche', icon: <Search className="w-4 h-4 text-[var(--text-primary)]" /> },
                  { id: 'download' as NavSection, label: activeDownload ? `Télécharger (${activeDownload.percent}%)` : 'Télécharger', icon: <Download className="w-4 h-4 text-[var(--cyan)]" /> },
                  { id: 'guide' as NavSection, label: 'Guide rapide', icon: <BookOpen className="w-4 h-4 text-[var(--accent)]" /> },
                  { id: 'settings' as NavSection, label: 'Profil & À propos', icon: <Settings className="w-4 h-4 text-[var(--text-secondary)]" /> },
                ].map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => openFromDrawer(item.id)}
                    className="cursor-pointer gx-well flex items-center gap-2.5 px-3.5 py-3 rounded-2xl text-xs font-semibold text-[var(--text-primary)] text-left"
                  >
                    {item.icon}
                    <span>{item.label}</span>
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-[var(--border-subtle)]">
                <button
                  type="button"
                  onClick={() => {
                    setMoreOpen(false);
                    void importFolder();
                  }}
                  className="cursor-pointer gx-btn-primary flex items-center justify-center gap-1.5 px-3 py-3 rounded-2xl text-xs font-semibold"
                >
                  <FolderSearch className="w-4 h-4" aria-hidden="true" />
                  <span>{android ? 'Scanner téléphone' : 'Importer dossier'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMoreOpen(false);
                    void importFiles();
                  }}
                  className="cursor-pointer gx-btn flex items-center justify-center gap-1.5 px-3 py-3 rounded-2xl text-xs font-semibold"
                >
                  <FileAudio className="w-4 h-4 text-[var(--accent)]" aria-hidden="true" />
                  <span>Choisir fichiers</span>
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};
