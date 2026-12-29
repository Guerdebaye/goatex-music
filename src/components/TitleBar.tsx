import React from 'react';
import {
  ChevronLeft,
  ChevronRight,
  HelpCircle,
  History,
  Maximize2,
  Minus,
  Moon,
  PictureInPicture2,
  Search,
  Settings,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import { getPlatform, isDesktopElectron } from '../platform/bridge';
import { useStudioStore } from '../store/useStudioStore';
import { GoatexLogo } from './GoatexLogo';

export const TitleBar: React.FC = () => {
  const navHistory = useStudioStore((s) => s.navHistory);
  const navIndex = useStudioStore((s) => s.navIndex);
  const goBack = useStudioStore((s) => s.goBack);
  const goForward = useStudioStore((s) => s.goForward);
  const navigate = useStudioStore((s) => s.navigate);
  const resolvedTheme = useStudioStore((s) => s.resolvedTheme);
  const toggleTheme = useStudioStore((s) => s.toggleTheme);
  const setInterfaceMode = useStudioStore((s) => s.setInterfaceMode);
  const captureLookbackSec = useStudioStore((s) => s.captureLookbackSec);
  const triggerInstantCapture = useStudioStore((s) => s.triggerInstantCapture);
  const searchQuery = useStudioStore((s) => s.searchQuery);
  const setSearchQuery = useStudioStore((s) => s.setSearchQuery);
  const updateStatus = useStudioStore((s) => s.updateStatus);
  const applyUpdate = useStudioStore((s) => s.applyUpdate);

  const canBack = navIndex > 0;
  const canForward = navIndex < navHistory.length - 1;
  const currentSection = navHistory[navIndex]?.section || 'home';
  const desktop = isDesktopElectron();

  return (
    <header className="h-12 shrink-0 bg-[var(--bg-canvas)] border-b border-[var(--border-subtle)] flex items-center justify-between px-3 md:px-3.5 gap-2 md:gap-3 select-none app-drag z-20">
      {/* Left: Mobile GOATEX Brand OR Desktop History Arrows */}
      <div className="flex items-center gap-1.5 app-no-drag">
        <div className="flex md:hidden items-center gap-2">
          {canBack && (
            <button
              type="button"
              onClick={goBack}
              aria-label="Retour"
              className="cursor-pointer w-8 h-8 rounded-lg flex items-center justify-center text-[var(--text-primary)]"
            >
              <ChevronLeft className="w-5 h-5" aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            onClick={() => navigate('home')}
            className="cursor-pointer flex items-center gap-2"
            aria-label="Accueil GOATEX MUSIC"
          >
            <GoatexLogo variant="capsule" />
            <span className="font-display font-bold text-xs tracking-wide text-[var(--text-primary)]">
              MUSIC
            </span>
          </button>
        </div>

        <div className="hidden md:flex items-center gap-1.5">
          <button
            type="button"
            disabled={!canBack}
            onClick={goBack}
            aria-label="Page précédente"
            title="Précédent (Alt+←)"
            className="cursor-pointer w-7 h-7 rounded-lg flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] disabled:opacity-30 disabled:cursor-default transition-colors"
          >
            <ChevronLeft className="w-4 h-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            disabled={!canForward}
            onClick={goForward}
            aria-label="Page suivante"
            title="Suivant (Alt+→)"
            className="cursor-pointer w-7 h-7 rounded-lg flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] disabled:opacity-30 disabled:cursor-default transition-colors"
          >
            <ChevronRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Center: Global Quick Search Pill (Desktop/Tablet) */}
      <div className="hidden md:block flex-1 max-w-md app-no-drag">
        <div className="relative flex items-center">
          <Search
            className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="text"
            value={searchQuery}
            onFocus={() => {
              if (currentSection !== 'search') navigate('search');
            }}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              if (currentSection !== 'search') navigate('search');
            }}
            placeholder="Rechercher un morceau, artiste, album, playlist…"
            aria-label="Recherche globale GOATEX MUSIC"
            className="w-full pl-9 pr-14 py-1.5 rounded-full text-xs bg-[var(--bg-well)] border border-[var(--border-subtle)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none transition-colors"
          />
          <kbd className="pointer-events-none absolute right-2.5 px-1.5 py-0.5 rounded text-[9px] font-mono-studio text-[var(--text-muted)] border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
            Ctrl K
          </kbd>
        </div>
      </div>

      {/* Right: Mobile Quick Icons + Update Pill + Capture + Theme + Desktop Window Controls */}
      <div className="flex items-center gap-1.5 app-no-drag">
        {updateStatus.state === 'ready' && (
          <button
            type="button"
            onClick={() => void applyUpdate()}
            title={`Mettre à jour vers ${updateStatus.availableVersion || 'la nouvelle version'}`}
            className="cursor-pointer flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold gx-btn-primary animate-pulse"
          >
            <Sparkles className="w-3 h-3" aria-hidden="true" />
            <span className="hidden sm:inline">MàJ prête</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => navigate('search')}
          aria-label="Rechercher"
          className="md:hidden cursor-pointer p-2 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
        >
          <Search className="w-4 h-4" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={triggerInstantCapture}
          title={`Capture rétroactive des ${captureLookbackSec} dernières secondes`}
          className="cursor-pointer flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-mono-studio font-medium border border-[var(--crimson)]/30 bg-[var(--crimson)]/10 text-[var(--crimson)] hover:bg-[var(--crimson)]/18 transition-colors"
        >
          <History className="w-3.5 h-3.5" aria-hidden="true" />
          <span>-{captureLookbackSec}s</span>
        </button>

        {desktop && (
          <button
            type="button"
            onClick={() => void setInterfaceMode('capsule')}
            title="Mode Capsule flottante (toujours au premier plan)"
            aria-label="Passer en mode Capsule flottante"
            className="cursor-pointer p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] transition-colors"
          >
            <PictureInPicture2 className="w-4 h-4" aria-hidden="true" />
          </button>
        )}

        <button
          type="button"
          onClick={() => navigate('guide')}
          title="Guide d’utilisation & Raccourcis (F1)"
          aria-label="Guide d’utilisation"
          className={`cursor-pointer p-1.5 rounded-lg transition-colors ${
            currentSection === 'guide'
              ? 'text-[var(--accent)] bg-[var(--accent-soft)]'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]'
          }`}
        >
          <HelpCircle className="w-4 h-4" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={toggleTheme}
          title={resolvedTheme === 'dark' ? 'Passer en mode clair' : 'Passer en mode sombre'}
          aria-label="Basculer entre le thème clair et le thème sombre"
          className="cursor-pointer p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] transition-colors"
        >
          {resolvedTheme === 'dark' ? (
            <Sun className="w-4 h-4" aria-hidden="true" />
          ) : (
            <Moon className="w-4 h-4" aria-hidden="true" />
          )}
        </button>

        <button
          type="button"
          onClick={() => navigate('settings')}
          aria-label="Profil et Paramètres"
          className="md:hidden cursor-pointer p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
        >
          <Settings className="w-4 h-4" aria-hidden="true" />
        </button>

        {desktop && (
          <>
            <div className="w-px h-4 bg-[var(--border-subtle)] mx-1" />
            <button
              type="button"
              onClick={() => getPlatform().windowMinimize()}
              aria-label="Réduire la fenêtre"
              className="cursor-pointer w-7 h-7 flex items-center justify-center rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] transition-colors"
            >
              <Minus className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => getPlatform().windowToggleMaximize()}
              aria-label="Agrandir ou restaurer"
              className="cursor-pointer w-7 h-7 flex items-center justify-center rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] transition-colors"
            >
              <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => getPlatform().windowClose()}
              aria-label="Fermer GOATEX MUSIC"
              className="cursor-pointer w-7 h-7 flex items-center justify-center rounded-lg text-[var(--text-secondary)] hover:text-white hover:bg-red-600 transition-colors"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </>
        )}
      </div>
    </header>
  );
};
