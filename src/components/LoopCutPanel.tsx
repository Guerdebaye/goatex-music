import React, { useEffect, useState } from 'react';
import {
  Crosshair,
  Ghost,
  Infinity as InfinityIcon,
  Magnet,
  Repeat,
  Scissors,
  Timer,
  TrendingUp,
  Waves,
} from 'lucide-react';
import { LOOP_DURATION_PRESETS } from '../audio/presets';
import { useStudioStore } from '../store/useStudioStore';
import type { LoopModeType } from '../types/audio';
import { formatTime, parseTimecode } from '../utils/time';

export const LoopCutPanel: React.FC = () => {
  const currentTrackId = useStudioStore((s) => s.currentTrackId);
  const loop = useStudioStore((s) => s.loop);
  const ramp = useStudioStore((s) => s.ramp);
  const updateLoop = useStudioStore((s) => s.updateLoop);
  const toggleLoopEnabled = useStudioStore((s) => s.toggleLoopEnabled);
  const capturePointA = useStudioStore((s) => s.capturePointA);
  const capturePointB = useStudioStore((s) => s.capturePointB);
  const setLoopDurationExact = useStudioStore((s) => s.setLoopDurationExact);
  const updateRamp = useStudioStore((s) => s.updateRamp);
  const saveCurrentAsGhostClip = useStudioStore((s) => s.saveCurrentAsGhostClip);
  const setExportModalOpen = useStudioStore((s) => s.setExportModalOpen);

  const [startText, setStartText] = useState(formatTime(loop.start, true));
  const [endText, setEndText] = useState(formatTime(loop.end, true));
  const [durText, setDurText] = useState((loop.end - loop.start).toFixed(2));
  const [countDraft, setCountDraft] = useState(String(loop.targetCount));
  const [timerDraft, setTimerDraft] = useState(String(loop.timerMinutes));
  const [rampStartDraft, setRampStartDraft] = useState(String(ramp.startSpeed));
  const [rampTargetDraft, setRampTargetDraft] = useState(String(ramp.targetSpeed));
  const [rampStepDraft, setRampStepDraft] = useState(String(ramp.stepPerLoop));
  const [remainingSec, setRemainingSec] = useState<number | null>(null);

  useEffect(() => {
    setStartText(formatTime(loop.start, true));
    setEndText(formatTime(loop.end, true));
    setDurText(Math.max(0, loop.end - loop.start).toFixed(2));
  }, [loop.start, loop.end]);

  useEffect(() => {
    setCountDraft(String(loop.targetCount));
  }, [loop.targetCount]);

  useEffect(() => {
    setTimerDraft(String(loop.timerMinutes));
  }, [loop.timerMinutes]);

  useEffect(() => {
    setRampStartDraft(String(ramp.startSpeed));
    setRampTargetDraft(String(ramp.targetSpeed));
    setRampStepDraft(String(ramp.stepPerLoop));
  }, [ramp.startSpeed, ramp.targetSpeed, ramp.stepPerLoop]);

  useEffect(() => {
    if (!loop.enabled || loop.mode !== 'timer' || !loop.timerEndsAt) {
      setRemainingSec(null);
      return;
    }
    const tick = () => {
      setRemainingSec(Math.max(0, Math.ceil((loop.timerEndsAt! - Date.now()) / 1000)));
    };
    tick();
    const id = setInterval(tick, 500);
    return () => clearInterval(id);
  }, [loop.enabled, loop.mode, loop.timerEndsAt]);

  const commitStart = () => {
    const parsed = parseTimecode(startText);
    if (parsed !== null) updateLoop({ start: parsed });
    else setStartText(formatTime(loop.start, true));
  };

  const commitEnd = () => {
    const parsed = parseTimecode(endText);
    if (parsed !== null) updateLoop({ end: parsed });
    else setEndText(formatTime(loop.end, true));
  };

  const commitDuration = () => {
    const parsed = parseTimecode(durText);
    if (parsed !== null && parsed >= 0.2) setLoopDurationExact(parsed);
    else setDurText(Math.max(0, loop.end - loop.start).toFixed(2));
  };

  const nudgeField = (
    e: React.KeyboardEvent<HTMLInputElement>,
    kind: 'start' | 'end' | 'duration'
  ) => {
    if (e.key === 'Enter') {
      if (kind === 'start') commitStart();
      else if (kind === 'end') commitEnd();
      else commitDuration();
      return;
    }
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    const step = e.shiftKey ? 1.0 : e.altKey ? 0.01 : 0.1;
    const delta = e.key === 'ArrowUp' ? step : -step;
    if (kind === 'start') updateLoop({ start: Math.max(0, loop.start + delta) });
    else if (kind === 'end') updateLoop({ end: Math.max(loop.start + 0.2, loop.end + delta) });
    else setLoopDurationExact(Math.max(0.2, loop.end - loop.start + delta));
  };

  const disabled = !currentTrackId;

  return (
    <section className="gx-surface rounded-3xl p-4 flex flex-col gap-3.5">
      {/* Row 1: Engage A-B Loop + Millisecond Precision Inputs + Save/Export */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={disabled}
            onClick={toggleLoopEnabled}
            title="Activer / désactiver la boucle exacte sur l'intervalle [A–B] (L)"
            className={`cursor-pointer disabled:opacity-40 flex items-center gap-2 px-4 py-2 rounded-full text-xs font-semibold transition-all ${
              loop.enabled
                ? 'bg-[var(--amber)] text-white shadow-[0_6px_20px_rgba(245,158,11,0.3)]'
                : 'gx-btn'
            }`}
          >
            <Repeat className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Boucle A–B</span>
          </button>

          {/* Point A */}
          <div className="flex items-center gap-1 gx-well rounded-full px-3 py-1.5">
            <span className="font-mono-studio text-[10px] font-bold text-[var(--accent)]">A</span>
            <input
              type="text"
              disabled={disabled}
              value={startText}
              onChange={(e) => setStartText(e.target.value)}
              onBlur={commitStart}
              onKeyDown={(e) => nudgeField(e, 'start')}
              title="↑/↓ ±100ms • Shift+↑/↓ ±1s • Alt+↑/↓ ±10ms"
              aria-label="Point de départ A"
              className="w-[74px] bg-transparent font-mono-studio text-xs text-[var(--text-primary)] focus:outline-none text-center"
            />
            <button
              type="button"
              disabled={disabled}
              onClick={capturePointA}
              title="Capturer A ([)"
              aria-label="Capturer point A"
              className="cursor-pointer disabled:opacity-40 p-1 rounded-full hover:bg-[var(--accent-soft)] text-[var(--accent)]"
            >
              <Crosshair className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          {/* Exact Duration */}
          <div className="flex items-center gap-1.5 gx-well rounded-full px-3 py-1.5 border-[var(--accent-border)]">
            <span className="font-mono-studio text-[10px] uppercase text-[var(--cyan)] font-semibold">
              Durée
            </span>
            <input
              type="text"
              disabled={disabled}
              value={durText}
              onChange={(e) => setDurText(e.target.value)}
              onBlur={commitDuration}
              onKeyDown={(e) => nudgeField(e, 'duration')}
              title="↑/↓ ±100ms • Shift+↑/↓ ±1s • Alt+↑/↓ ±10ms"
              aria-label="Durée exacte de la boucle"
              className="w-[54px] bg-transparent font-mono-studio text-xs font-semibold text-[var(--text-primary)] focus:outline-none text-right"
            />
            <span className="font-mono-studio text-[10px] text-[var(--text-muted)]">s</span>
            <div className="flex items-center gap-0.5 pl-1.5 border-l border-[var(--border-subtle)]">
              {LOOP_DURATION_PRESETS.map((sec) => (
                <button
                  key={sec}
                  type="button"
                  disabled={disabled}
                  onClick={() => setLoopDurationExact(sec)}
                  className="cursor-pointer disabled:opacity-40 px-1.5 py-0.5 rounded-full text-[10px] font-mono-studio text-[var(--text-secondary)] hover:text-[var(--accent)] hover:bg-[var(--accent-soft)]"
                >
                  {sec}s
                </button>
              ))}
            </div>
          </div>

          {/* Point B */}
          <div className="flex items-center gap-1 gx-well rounded-full px-3 py-1.5">
            <span className="font-mono-studio text-[10px] font-bold text-[var(--accent)]">B</span>
            <input
              type="text"
              disabled={disabled}
              value={endText}
              onChange={(e) => setEndText(e.target.value)}
              onBlur={commitEnd}
              onKeyDown={(e) => nudgeField(e, 'end')}
              title="↑/↓ ±100ms • Shift+↑/↓ ±1s • Alt+↑/↓ ±10ms"
              aria-label="Point de fin B"
              className="w-[74px] bg-transparent font-mono-studio text-xs text-[var(--text-primary)] focus:outline-none text-center"
            />
            <button
              type="button"
              disabled={disabled}
              onClick={capturePointB}
              title="Capturer B (])"
              aria-label="Capturer point B"
              className="cursor-pointer disabled:opacity-40 p-1 rounded-full hover:bg-[var(--accent-soft)] text-[var(--accent)]"
            >
              <Crosshair className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Actions: Ghost Clip OR Physical FFmpeg Export */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={disabled}
            onClick={() => saveCurrentAsGhostClip()}
            className="cursor-pointer disabled:opacity-40 gx-btn flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-medium text-[var(--cyan)]"
          >
            <Ghost className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Clip Fantôme</span>
          </button>

          <button
            type="button"
            disabled={disabled}
            onClick={() => setExportModalOpen(true)}
            className="cursor-pointer disabled:opacity-40 gx-btn-primary flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold"
          >
            <Scissors className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Couper &amp; Exporter</span>
          </button>
        </div>
      </div>

      {/* Row 2: Loop Mode + Seamless Crossfade + Beat-Snap + Ramp Mode */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 pt-3 border-t border-[var(--border-subtle)]">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center p-0.5 rounded-full gx-well">
            {(
              [
                { id: 'infinite', label: 'Infini', icon: <InfinityIcon className="w-3 h-3" aria-hidden="true" /> },
                { id: 'count', label: 'N Tours', icon: <Repeat className="w-3 h-3" aria-hidden="true" /> },
                { id: 'timer', label: 'Chrono', icon: <Timer className="w-3 h-3" aria-hidden="true" /> },
              ] as { id: LoopModeType; label: string; icon: React.ReactNode }[]
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => updateLoop({ mode: opt.id, currentCount: 0 })}
                className={`cursor-pointer flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors ${
                  loop.mode === opt.id
                    ? 'bg-[var(--accent)] text-white'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {opt.icon}
                <span>{opt.label}</span>
              </button>
            ))}
          </div>

          {loop.mode === 'count' && (
            <div className="flex items-center gap-1.5 px-3 py-1 rounded-full gx-well text-[11px] font-mono-studio">
              <input
                type="number"
                min={1}
                max={99}
                value={countDraft}
                onChange={(e) => {
                  const raw = e.target.value;
                  setCountDraft(raw);
                  const n = Number(raw);
                  if (raw !== '' && Number.isFinite(n) && n >= 1) {
                    updateLoop({ targetCount: Math.max(1, Math.min(99, Math.round(n))) });
                  }
                }}
                onBlur={() => {
                  const n = Number(countDraft);
                  const clamped = Number.isFinite(n) && n >= 1 ? Math.min(99, Math.round(n)) : 1;
                  updateLoop({ targetCount: clamped });
                  setCountDraft(String(clamped));
                }}
                aria-label="Nombre de répétitions"
                className="w-10 bg-transparent text-[var(--accent)] font-semibold text-center focus:outline-none"
              />
              <span className="text-[var(--text-muted)]">tours</span>
              {loop.enabled && (
                <span className="px-1.5 rounded-full bg-[var(--amber-soft)] text-[var(--amber)]">
                  {loop.currentCount + 1}/{loop.targetCount}
                </span>
              )}
            </div>
          )}

          {loop.mode === 'timer' && (
            <div className="flex items-center gap-1.5 px-3 py-1 rounded-full gx-well text-[11px] font-mono-studio">
              <input
                type="number"
                min={1}
                max={120}
                value={timerDraft}
                onChange={(e) => {
                  const raw = e.target.value;
                  setTimerDraft(raw);
                  const n = Number(raw);
                  if (raw !== '' && Number.isFinite(n) && n >= 1) {
                    updateLoop({ timerMinutes: Math.max(1, Math.min(120, Math.round(n))) });
                  }
                }}
                onBlur={() => {
                  const n = Number(timerDraft);
                  const clamped = Number.isFinite(n) && n >= 1 ? Math.min(120, Math.round(n)) : 1;
                  updateLoop({ timerMinutes: clamped });
                  setTimerDraft(String(clamped));
                }}
                aria-label="Minutes du chrono"
                className="w-10 bg-transparent text-[var(--accent)] font-semibold text-center focus:outline-none"
              />
              <span className="text-[var(--text-muted)]">min</span>
              {remainingSec !== null && (
                <span className="px-1.5 rounded-full bg-[var(--amber-soft)] text-[var(--amber)]">
                  {formatTime(remainingSec)}
                </span>
              )}
            </div>
          )}

          {/* Seamless Crossfade */}
          <div className="flex items-center gap-2 px-3 py-1 rounded-full gx-well">
            <Waves
              className={`w-3.5 h-3.5 ${loop.seamlessCrossfadeMs > 0 ? 'text-[var(--emerald)]' : 'text-[var(--text-muted)]'}`}
              aria-hidden="true"
            />
            <span className="text-[11px] text-[var(--text-secondary)]">Fondu</span>
            <input
              type="range"
              min={0}
              max={150}
              step={5}
              value={loop.seamlessCrossfadeMs}
              onChange={(e) => updateLoop({ seamlessCrossfadeMs: Number(e.target.value) })}
              aria-label="Fondu sans couture"
              className="gx-slider w-16"
            />
            <span className="font-mono-studio text-[10px] text-[var(--emerald)] w-8 text-right">
              {loop.seamlessCrossfadeMs}ms
            </span>
          </div>

          {/* Beat-Snap */}
          <button
            type="button"
            onClick={() => updateLoop({ beatSnap: !loop.beatSnap })}
            className={`cursor-pointer flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-medium border transition-colors ${
              loop.beatSnap
                ? 'bg-[var(--cyan-soft)] border-[var(--cyan)]/40 text-[var(--cyan)]'
                : 'gx-well text-[var(--text-secondary)]'
            }`}
          >
            <Magnet className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Beat-Snap</span>
          </button>
        </div>

        {/* Mode Rampe */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={disabled}
            onClick={() => updateRamp({ enabled: !ramp.enabled })}
            className={`cursor-pointer disabled:opacity-40 flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-medium border transition-colors ${
              ramp.enabled
                ? 'bg-[var(--emerald)]/15 border-[var(--emerald)]/45 text-[var(--emerald)]'
                : 'gx-well text-[var(--text-secondary)]'
            }`}
          >
            <TrendingUp className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Mode Rampe</span>
          </button>

          {ramp.enabled && (
            <div className="flex items-center gap-1.5 px-3 py-1 rounded-full gx-well font-mono-studio text-[11px]">
              <input
                type="number"
                step={0.05}
                min={0.25}
                max={3.0}
                value={rampStartDraft}
                onChange={(e) => {
                  const raw = e.target.value;
                  setRampStartDraft(raw);
                  const n = Number(raw);
                  if (raw !== '' && Number.isFinite(n) && n >= 0.25 && n <= 3.0) {
                    updateRamp({ startSpeed: n });
                  }
                }}
                onBlur={() => {
                  const n = Number(rampStartDraft);
                  const v = Number.isFinite(n) && n >= 0.25 ? Math.min(3.0, n) : 0.75;
                  updateRamp({ startSpeed: v });
                  setRampStartDraft(String(v));
                }}
                aria-label="Vitesse départ"
                className="w-11 bg-transparent text-[var(--emerald)] text-center focus:outline-none"
              />
              <span className="text-[var(--text-muted)]">→</span>
              <input
                type="number"
                step={0.05}
                min={0.25}
                max={3.0}
                value={rampTargetDraft}
                onChange={(e) => {
                  const raw = e.target.value;
                  setRampTargetDraft(raw);
                  const n = Number(raw);
                  if (raw !== '' && Number.isFinite(n) && n >= 0.25 && n <= 3.0) {
                    updateRamp({ targetSpeed: n });
                  }
                }}
                onBlur={() => {
                  const n = Number(rampTargetDraft);
                  const v = Number.isFinite(n) && n >= 0.25 ? Math.min(3.0, n) : 1.15;
                  updateRamp({ targetSpeed: v });
                  setRampTargetDraft(String(v));
                }}
                aria-label="Vitesse cible"
                className="w-11 bg-transparent text-[var(--accent)] text-center focus:outline-none"
              />
              <span className="text-[var(--text-muted)]">+</span>
              <input
                type="number"
                step={0.01}
                min={0.01}
                max={0.5}
                value={rampStepDraft}
                onChange={(e) => {
                  const raw = e.target.value;
                  setRampStepDraft(raw);
                  const n = Number(raw);
                  if (raw !== '' && Number.isFinite(n) && n >= 0.01 && n <= 0.5) {
                    updateRamp({ stepPerLoop: n });
                  }
                }}
                onBlur={() => {
                  const n = Number(rampStepDraft);
                  const v = Number.isFinite(n) && n >= 0.01 ? Math.min(0.5, n) : 0.05;
                  updateRamp({ stepPerLoop: v });
                  setRampStepDraft(String(v));
                }}
                aria-label="Pas par tour"
                className="w-10 bg-transparent text-[var(--cyan)] text-center focus:outline-none"
              />
              <span className="text-[var(--text-muted)]">/tour</span>
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
