import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { FileAudio, Sparkles, X } from 'lucide-react';
import { CapsuleView } from './components/CapsuleView';
import {
  AlbumDetailView,
  ArtistDetailView,
  ClipsView,
  FavoritesView,
  LibraryView,
  PlaylistsView,
} from './components/EntityViews';
import { DownloadView } from './components/DownloadView';
import { ExportModal } from './components/ExportModal';
import { GoatexFox } from './components/GoatexFox';
import { GoatexSplash } from './components/GoatexSplash';
import { GoatexStage } from './components/GoatexStage';
import { GuideView } from './components/GuideView';
import { HomeView } from './components/HomeView';
import { MobileNavBar } from './components/MobileNavBar';
import { PlayerDock } from './components/PlayerDock';
import { SearchView } from './components/SearchView';
import { SettingsProfileView } from './components/SettingsProfileView';
import { Sidebar } from './components/Sidebar';
import { SoundAlchemyRack } from './components/SoundAlchemyRack';
import { StudioView } from './components/StudioView';
import { TitleBar } from './components/TitleBar';
import { getPlatform } from './platform/bridge';
import { useStudioStore } from './store/useStudioStore';

export const App: React.FC = () => {
  const init = useStudioStore((s) => s.init);
  const interfaceMode = useStudioStore((s) => s.interfaceMode);
  const navHistory = useStudioStore((s) => s.navHistory);
  const navIndex = useStudioStore((s) => s.navIndex);
  const toasts = useStudioStore((s) => s.toasts);
  const dismissToast = useStudioStore((s) => s.dismissToast);
  const importPaths = useStudioStore((s) => s.importPaths);
  const togglePlay = useStudioStore((s) => s.togglePlay);
  const nextTrack = useStudioStore((s) => s.nextTrack);
  const prevTrack = useStudioStore((s) => s.prevTrack);
  const seek = useStudioStore((s) => s.seek);
  const capturePointA = useStudioStore((s) => s.capturePointA);
  const capturePointB = useStudioStore((s) => s.capturePointB);
  const toggleLoopEnabled = useStudioStore((s) => s.toggleLoopEnabled);
  const addMarkerAt = useStudioStore((s) => s.addMarkerAt);
  const triggerInstantCapture = useStudioStore((s) => s.triggerInstantCapture);
  const navigate = useStudioStore((s) => s.navigate);
  const goBack = useStudioStore((s) => s.goBack);
  const goForward = useStudioStore((s) => s.goForward);
  const updateStatus = useStudioStore((s) => s.updateStatus);
  const applyUpdate = useStudioStore((s) => s.applyUpdate);

  const [dragActive, setDragActive] = useState(false);
  const [dismissedUpdateVer, setDismissedUpdateVer] = useState<string | null>(null);
  const dragDepthRef = useRef(0);

  const curNav = navHistory[navIndex] || { section: 'home' };
  const routeKey = `${curNav.section}:${curNav.param || ''}`;

  useEffect(() => {
    void init();
  }, [init]);

  // Global OS Shortcuts via Electron IPC & Android Back Handler
  useEffect(() => {
    const plat = getPlatform();
    const offCapture = plat.onGlobalCapture(() => triggerInstantCapture());
    const offPlayPause = plat.onGlobalPlayPause(() => togglePlay());
    const offNext = plat.onGlobalNextTrack(() => void nextTrack());
    const offPrev = plat.onGlobalPrevTrack(() => void prevTrack());
    window.__goatexHandleBack = () => {
      const st = useStudioStore.getState();
      if (st.mobileDrawerOpen) {
        st.setMobileDrawerOpen(false);
        return true;
      }
      if (st.exportModalOpen) {
        st.setExportModalOpen(false);
        return true;
      }
      if (st.stageOpen) {
        st.setStageOpen(false);
        return true;
      }
      if (st.navIndex > 0) {
        st.goBack();
        return true;
      }
      return false;
    };
    return () => {
      offCapture();
      offPlayPause();
      offNext();
      offPrev();
    };
  }, [triggerInstantCapture, togglePlay, nextTrack, prevTrack]);

  // App Keyboard Navigation & Playback Shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        navigate('search');
        return;
      }
      if (e.altKey && e.key === 'ArrowLeft') {
        e.preventDefault();
        goBack();
        return;
      }
      if (e.altKey && e.key === 'ArrowRight') {
        e.preventDefault();
        goForward();
        return;
      }

      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (isTyping) return;

      const lower = e.key.toLowerCase();

      if (e.key === 'F1' || (e.key === '?' && !e.ctrlKey && !e.altKey)) {
        e.preventDefault();
        navigate('guide');
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        if (!e.repeat) togglePlay();
      } else if (
        e.key === 'MediaTrackNext' ||
        (lower === 'n' && !e.ctrlKey && !e.altKey && !e.metaKey) ||
        ((e.ctrlKey || e.shiftKey) && !e.altKey && e.key === 'ArrowRight') ||
        (e.key === 'PageDown' && !e.altKey && !e.ctrlKey)
      ) {
        e.preventDefault();
        if (!e.repeat) void nextTrack();
      } else if (
        e.key === 'MediaTrackPrevious' ||
        (lower === 'p' && !e.ctrlKey && !e.altKey && !e.metaKey) ||
        ((e.ctrlKey || e.shiftKey) && !e.altKey && e.key === 'ArrowLeft') ||
        (e.key === 'PageUp' && !e.altKey && !e.ctrlKey)
      ) {
        e.preventDefault();
        if (!e.repeat) void prevTrack();
      } else if (e.key === 'ArrowRight' && !e.ctrlKey && !e.shiftKey && !e.altKey && !e.metaKey) {
        e.preventDefault();
        seek(useStudioStore.getState().currentTime + 5);
      } else if (e.key === 'ArrowLeft' && !e.ctrlKey && !e.shiftKey && !e.altKey && !e.metaKey) {
        e.preventDefault();
        seek(useStudioStore.getState().currentTime - 5);
      } else if (e.key === '[') {
        capturePointA();
      } else if (e.key === ']') {
        capturePointB();
      } else if (lower === 'l' && !e.ctrlKey && !e.altKey && !e.metaKey) {
        if (!e.repeat) toggleLoopEnabled();
      } else if (lower === 'm' && !e.ctrlKey && !e.altKey && !e.metaKey) {
        addMarkerAt(useStudioStore.getState().currentTime);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    navigate,
    goBack,
    goForward,
    togglePlay,
    nextTrack,
    prevTrack,
    seek,
    capturePointA,
    capturePointB,
    toggleLoopEnabled,
    addMarkerAt,
  ]);

  const handleDragEnter = (e: React.DragEvent) => {
    e.preventDefault();
    dragDepthRef.current += 1;
    if (!dragActive) setDragActive(true);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    if (!dragActive) setDragActive(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setDragActive(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    dragDepthRef.current = 0;
    setDragActive(false);
    const files = Array.from(e.dataTransfer.files);
    const paths = files.map((f) => getPlatform().getPathForFile(f)).filter(Boolean);
    if (paths.length > 0) void importPaths(paths);
  };

  const renderPage = () => {
    switch (curNav.section) {
      case 'home':
        return <HomeView />;
      case 'search':
        return <SearchView />;
      case 'library':
        return <LibraryView />;
      case 'favorites':
        return <FavoritesView />;
      case 'playlists':
        return <PlaylistsView playlistId={curNav.param} />;
      case 'studio':
        return <StudioView />;
      case 'clips':
        return <ClipsView />;
      case 'alchemy':
        return <SoundAlchemyRack />;
      case 'download':
        return <DownloadView />;
      case 'guide':
        return <GuideView />;
      case 'settings':
        return <SettingsProfileView />;
      case 'album':
        return <AlbumDetailView albumKey={curNav.param} />;
      case 'artist':
        return <ArtistDetailView artistName={curNav.param} />;
      default:
        return <HomeView />;
    }
  };

  if (interfaceMode === 'capsule') {
    return (
      <MotionConfig reducedMotion="user">
        <CapsuleView />
      </MotionConfig>
    );
  }

  return (
    <MotionConfig reducedMotion="user">
      <div
        onDragEnter={handleDragEnter}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className="h-screen w-screen flex flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)] overflow-hidden relative"
      >
        <TitleBar />

        <div className="flex-1 min-h-0 flex overflow-hidden">
          <Sidebar />

          <main className="flex-1 min-w-0 min-h-0 overflow-hidden relative">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={routeKey}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                className="h-full w-full"
              >
                {renderPage()}
              </motion.div>
            </AnimatePresence>
          </main>
        </div>

        <PlayerDock />
        <MobileNavBar />

        {/* Full-Screen Immersive GOATEX Stage */}
        <GoatexStage />

        {/* Export Modal */}
        <ExportModal />

        {/* Discret Animated Boot & Replay Splash */}
        <GoatexSplash />

        {/* Drag & Drop Audio Overlay */}
        <AnimatePresence>
          {dragActive && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="pointer-events-none fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-8"
            >
              <div className="gx-elevated rounded-3xl px-12 py-10 flex flex-col items-center gap-4 border-2 border-dashed border-[var(--accent)]">
                <GoatexFox expr="leaping" className="w-28 h-28" />
                <FileAudio className="w-10 h-10 text-[var(--accent)]" aria-hidden="true" />
                <p className="font-display font-bold text-lg text-[var(--text-primary)]">
                  Dépose ta musique ou vidéo dans GOATEX MUSIC
                </p>
                <p className="font-mono-studio text-xs text-[var(--text-secondary)]">
                  MP3 • MP4 • MKV • WEBM • FLAC • WAV • OGG • M4A • WMA • MOV
                </p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Floating Non-Intrusive Update Ready Pill */}
        <AnimatePresence>
          {updateStatus.state === 'ready' &&
            updateStatus.availableVersion !== dismissedUpdateVer && (
              <motion.div
                initial={{ opacity: 0, y: 16, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 12, scale: 0.96 }}
                transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                className="fixed bottom-[148px] lg:bottom-24 left-4 right-4 sm:left-auto sm:right-5 sm:w-96 z-50 gx-elevated rounded-2xl p-3.5 border border-[var(--accent-border)] flex items-center gap-3 shadow-2xl"
              >
                <div className="w-10 h-10 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent-border)] p-1 flex items-center justify-center shrink-0">
                  <GoatexFox headOnly expr="success" className="w-full h-full" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
                    Nouvelle mise à jour ({updateStatus.availableVersion || 'prête'})
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)] truncate">
                    {updateStatus.notes || 'Accepte pour mettre à jour instantanément.'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void applyUpdate()}
                  className="cursor-pointer gx-btn-primary px-3.5 py-1.5 rounded-full text-[11px] font-semibold shrink-0"
                >
                  Mettre à jour
                </button>
                <button
                  type="button"
                  onClick={() => setDismissedUpdateVer(updateStatus.availableVersion || 'ready')}
                  aria-label="Plus tard"
                  className="cursor-pointer p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] shrink-0"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </motion.div>
            )}
        </AnimatePresence>

        {/* GOATEX Toast Notifications */}
        <div className="fixed bottom-[142px] md:bottom-24 right-4 sm:right-5 z-50 flex flex-col gap-2 w-80 max-w-[calc(100vw-2rem)] pointer-events-none">
          <AnimatePresence>
            {toasts.map((t) => (
              <motion.div
                key={t.id}
                initial={{ opacity: 0, y: 14, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 8, scale: 0.96 }}
                transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                className="pointer-events-auto gx-elevated rounded-2xl p-3.5 flex items-start justify-between gap-2.5"
              >
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-[var(--text-primary)]">{t.title}</div>
                  {t.detail && (
                    <div className="text-[11px] font-mono-studio text-[var(--text-secondary)] mt-0.5 break-words">
                      {t.detail}
                    </div>
                  )}
                  {t.actionLabel && t.onAction && (
                    <button
                      type="button"
                      onClick={() => {
                        t.onAction?.();
                        dismissToast(t.id);
                      }}
                      className="cursor-pointer mt-2 gx-btn-primary px-3 py-1 rounded-full text-[11px] font-semibold"
                    >
                      {t.actionLabel}
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => dismissToast(t.id)}
                  aria-label="Fermer la notification"
                  className="cursor-pointer p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      </div>
    </MotionConfig>
  );
};

export default App;
