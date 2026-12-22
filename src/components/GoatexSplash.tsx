import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { GoatexFox } from './GoatexFox';

/**
 * Boot & Replay Splash Screen for GOATEX MUSIC (Discret V3.5 Fox).
 * - Automatically completes in ~1.35s (or ~0.45s with reduced motion).
 * - Click / tap / Escape skips immediately.
 * - Listens to `window` event `'goatex-replay-splash'` so Settings can replay it.
 */
export const GoatexSplash: React.FC = () => {
  const prefersReducedMotion = useReducedMotion();
  const [visible, setVisible] = useState(true);
  const [phase, setPhase] = useState<'listening' | 'leap'>('listening');
  const [progress, setProgress] = useState(0);
  const timersRef = useRef<number[]>([]);

  const clearTimers = useCallback(() => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
  }, []);

  const dismiss = useCallback(() => {
    clearTimers();
    setVisible(false);
  }, [clearTimers]);

  const startSequence = useCallback(() => {
    clearTimers();
    setVisible(true);
    setPhase('listening');
    setProgress(12);

    if (prefersReducedMotion) {
      setProgress(100);
      timersRef.current.push(
        window.setTimeout(() => setVisible(false), 450),
      );
      return;
    }

    timersRef.current.push(
      window.setTimeout(() => setProgress(62), 180),
      window.setTimeout(() => {
        setPhase('leap');
        setProgress(96);
      }, 650),
      window.setTimeout(() => setProgress(100), 1050),
      window.setTimeout(() => setVisible(false), 1350),
    );
  }, [clearTimers, prefersReducedMotion]);

  useEffect(() => {
    startSequence();
    return clearTimers;
  }, [startSequence, clearTimers]);

  useEffect(() => {
    const onReplay = () => startSequence();
    window.addEventListener('goatex-replay-splash', onReplay);
    return () => window.removeEventListener('goatex-replay-splash', onReplay);
  }, [startSequence]);

  useEffect(() => {
    if (!visible) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === ' ' || e.key === 'Enter') {
        dismiss();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [visible, dismiss]);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          role="dialog"
          aria-label="Ouverture de GOATEX MUSIC"
          initial={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.28, ease: 'easeOut' } }}
          onClick={dismiss}
          className="fixed inset-0 z-[80] flex flex-col items-center justify-center bg-[var(--bg-canvas)]/96 backdrop-blur-xl cursor-pointer select-none px-6"
        >
          {/* Subtle Ambient Glow (Discret) */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute w-72 h-72 rounded-full blur-3xl opacity-25"
            style={{
              background:
                'radial-gradient(circle, rgba(244,121,32,0.45) 0%, rgba(16,80,194,0.22) 55%, transparent 75%)',
            }}
          />

          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.92, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 0.35, ease: 'easeOut' }}
            className="relative flex flex-col items-center text-center"
          >
            <div className="w-36 h-36 sm:w-44 sm:h-44 flex items-center justify-center">
              <GoatexFox expr={phase === 'leap' ? 'leaping' : 'listening'} className="w-full h-full" />
            </div>

            <div className="mt-2 flex items-center gap-2">
              <span className="font-display font-extrabold text-2xl sm:text-3xl tracking-tight text-[var(--text-primary)]">
                GOATEX
              </span>
              <span className="font-mono-studio text-xs uppercase tracking-[0.26em] px-2.5 py-0.5 rounded-full bg-[var(--accent)]/15 text-[var(--accent)] border border-[var(--accent)]/30 font-semibold">
                MUSIC
              </span>
            </div>

            <p className="mt-1.5 text-[11px] font-mono-studio uppercase tracking-[0.2em] text-[var(--text-muted)]">
              Studio Audio Hors Ligne
            </p>

            {/* Progress Bar */}
            <div className="mt-5 w-48 h-1 rounded-full bg-[var(--bg-surface)] border border-[var(--border-subtle)] overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-300 ease-out"
                style={{
                  width: `${progress}%`,
                  background: 'linear-gradient(90deg, #1050C2 0%, #F47920 65%, #38BDF8 100%)',
                }}
              />
            </div>

            <span className="mt-3 text-[10px] font-mono-studio uppercase tracking-[0.18em] text-[var(--text-muted)] opacity-75">
              Cliquer pour passer
            </span>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
