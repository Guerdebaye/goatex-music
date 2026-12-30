import React from 'react';
import { useStudioStore } from '../store/useStudioStore';
import { GoatexFox, type FoxExpression } from './GoatexFox';

type LogoVariant = 'sidebar' | 'sidebar-compact' | 'hero' | 'about' | 'capsule';

interface GoatexLogoProps {
  variant?: LogoVariant;
  expr?: FoxExpression;
  className?: string;
}

/**
 * Resolves the live musical Fox expression from app state when no explicit expression is passed.
 */
function useLiveMusicFoxExpr(explicit?: FoxExpression): FoxExpression {
  const isPlaying = useStudioStore((s) => s.isPlaying);
  const loopEnabled = useStudioStore((s) => s.loop.enabled);
  const waveformLoading = useStudioStore((s) => s.waveformLoading);
  const exportModalOpen = useStudioStore((s) => s.exportModalOpen);
  const stageOpen = useStudioStore((s) => s.stageOpen);
  const stageTab = useStudioStore((s) => s.stageTab);
  const activeModeId = useStudioStore((s) => s.activeModeId);
  const navHistory = useStudioStore((s) => s.navHistory);
  const navIndex = useStudioStore((s) => s.navIndex);
  const updateState = useStudioStore((s) => s.updateStatus.state);

  if (explicit) return explicit;
  if (updateState === 'ready') return 'success';
  if (exportModalOpen) return 'writing';
  if (waveformLoading) return 'loading';
  if (stageOpen && stageTab === 'lyrics') return 'reading';
  if (isPlaying) return 'listening';
  if (loopEnabled) return 'focus';

  const section = navHistory[navIndex]?.section || 'home';
  if (section === 'alchemy' || activeModeId !== 'studio-flat') return 'magic';
  if (section === 'clips' || section === 'playlists') return 'flashcards';
  if (section === 'studio') return 'coding';
  if (section === 'download') return 'loading';
  if (section === 'search' || section === 'guide') return 'guiding';
  return 'idle';
}

/**
 * Official GOATEX MUSIC animated Fox brand lockup (Discret V3.5).
 * Adapts to music playback and workspace context with smooth organic motion.
 */
export const GoatexLogo: React.FC<GoatexLogoProps> = ({
  variant = 'sidebar',
  expr,
  className = '',
}) => {
  const liveExpr = useLiveMusicFoxExpr(expr);
  const currentAppVersion = useStudioStore((s) => s.updateStatus.currentAppVersion || '3.0.0');

  if (variant === 'sidebar-compact') {
    return (
      <div className={`w-10 h-10 flex items-center justify-center shrink-0 ${className}`}>
        <GoatexFox expr={liveExpr} headOnly className="w-full h-full drop-shadow-[0_2px_6px_rgba(0,0,0,0.28)]" />
      </div>
    );
  }

  if (variant === 'capsule') {
    return (
      <div className={`h-8 w-8 flex items-center justify-center shrink-0 ${className}`}>
        <GoatexFox expr={liveExpr} headOnly className="w-full h-full drop-shadow-[0_2px_5px_rgba(0,0,0,0.26)]" />
      </div>
    );
  }

  if (variant === 'hero') {
    return (
      <div className={`inline-flex flex-col items-center gap-2.5 ${className}`}>
        <div className="w-36 h-36 sm:w-40 sm:h-40 flex items-center justify-center">
          <GoatexFox expr={expr || 'welcome'} trackCursor className="w-full h-full drop-shadow-[0_14px_26px_rgba(0,0,0,0.28)]" />
        </div>
        <div className="flex items-center gap-1.5">
          <span className="font-display text-xl font-bold tracking-tight text-[var(--text-primary)]">
            GOATEX
          </span>
          <span className="font-mono-studio text-[11px] font-semibold tracking-[0.26em] uppercase text-[var(--accent)]">
            MUSIC
          </span>
        </div>
      </div>
    );
  }

  if (variant === 'about') {
    return (
      <div className={`inline-flex items-center gap-5 ${className}`}>
        <div className="w-24 h-24 flex items-center justify-center shrink-0">
          <GoatexFox expr={liveExpr} trackCursor className="w-full h-full drop-shadow-[0_6px_16px_rgba(0,0,0,0.22)]" />
        </div>
        <div className="min-w-0">
          <div className="font-display text-xl font-bold tracking-tight text-[var(--text-primary)]">
            GOATEX MUSIC
          </div>
          <div className="text-xs text-[var(--text-secondary)] mt-0.5">
            Version {currentAppVersion} • Expérience Musicale Hors Ligne
          </div>
          <div className="text-xs text-[var(--text-muted)] mt-1.5">
            GOATEX MUSIC — Designed &amp; Developed by Hyacinthe Guerdebaye Mouledjim.
          </div>
        </div>
      </div>
    );
  }

  // Default: Sidebar frameless brand lockup
  return (
    <div className={`flex items-center gap-2.5 ${className}`}>
      <div className="w-10 h-10 shrink-0 flex items-center justify-center">
        <GoatexFox expr={liveExpr} headOnly className="w-full h-full drop-shadow-[0_2px_6px_rgba(0,0,0,0.28)]" />
      </div>
      <div className="min-w-0 leading-tight">
        <div className="font-display text-[13px] font-bold tracking-tight text-[var(--text-primary)] truncate">
          GOATEX
        </div>
        <div className="font-mono-studio text-[9px] font-semibold tracking-[0.26em] uppercase text-[var(--accent)]">
          MUSIC
        </div>
      </div>
    </div>
  );
};
