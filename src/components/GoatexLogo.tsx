import React from 'react';
import goatexLogoSrc from '../assets/goatex-logo.png';

type LogoVariant = 'sidebar' | 'sidebar-compact' | 'hero' | 'about' | 'capsule';

interface GoatexLogoProps {
  variant?: LogoVariant;
  className?: string;
}

/**
 * Official GOATEX brand lockup.
 * Always presented unmodified on a pure uniform white (#FFFFFF) surface,
 * preserving exact original proportions and geometry in both light and dark modes.
 */
export const GoatexLogo: React.FC<GoatexLogoProps> = ({ variant = 'sidebar', className = '' }) => {
  if (variant === 'sidebar-compact') {
    return (
      <div
        className={`w-10 h-10 rounded-xl bg-white p-1.5 flex items-center justify-center shadow-[0_2px_10px_rgba(0,0,0,0.16)] border border-black/8 shrink-0 ${className}`}
      >
        <img
          src={goatexLogoSrc}
          alt="GOATEX MUSIC"
          draggable={false}
          className="w-full h-full object-contain select-none"
        />
      </div>
    );
  }

  if (variant === 'capsule') {
    return (
      <div
        className={`h-7 px-2 rounded-lg bg-white flex items-center justify-center shadow-xs border border-black/8 shrink-0 ${className}`}
      >
        <img
          src={goatexLogoSrc}
          alt="GOATEX"
          draggable={false}
          className="h-5 w-auto object-contain select-none"
        />
      </div>
    );
  }

  if (variant === 'hero') {
    return (
      <div className={`inline-flex flex-col items-center gap-3 ${className}`}>
        <div className="bg-white rounded-2xl px-7 py-5 shadow-[0_14px_40px_rgba(0,0,0,0.22)] border border-black/8">
          <img
            src={goatexLogoSrc}
            alt="GOATEX MUSIC"
            draggable={false}
            className="h-20 w-auto object-contain select-none block"
          />
        </div>
        <span className="font-display text-xs font-semibold tracking-[0.34em] uppercase text-[var(--text-secondary)]">
          MUSIC
        </span>
      </div>
    );
  }

  if (variant === 'about') {
    return (
      <div className={`inline-flex items-center gap-5 ${className}`}>
        <div className="bg-white rounded-2xl px-6 py-4 shadow-[0_10px_30px_rgba(0,0,0,0.14)] border border-black/8 shrink-0">
          <img
            src={goatexLogoSrc}
            alt="GOATEX MUSIC"
            draggable={false}
            className="h-14 w-auto object-contain select-none block"
          />
        </div>
        <div className="min-w-0">
          <div className="font-display text-xl font-bold tracking-tight text-[var(--text-primary)]">
            GOATEX MUSIC
          </div>
          <div className="text-xs text-[var(--text-secondary)] mt-0.5">
            Version 2.0 • Expérience Musicale Hors Ligne
          </div>
          <div className="text-xs text-[var(--text-muted)] mt-1.5">
            GOATEX MUSIC — Designed &amp; Developed by Hyacinthe Guerdebaye Mouledjim.
          </div>
        </div>
      </div>
    );
  }

  // Default: Sidebar brand lockup
  return (
    <div className={`flex items-center gap-2.5 ${className}`}>
      <div className="bg-white rounded-xl px-2.5 py-1.5 shadow-[0_2px_10px_rgba(0,0,0,0.14)] border border-black/8 shrink-0">
        <img
          src={goatexLogoSrc}
          alt="GOATEX"
          draggable={false}
          className="h-7 w-auto object-contain select-none block"
        />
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
