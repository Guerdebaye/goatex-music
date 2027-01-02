import React, { useCallback, useRef, useState } from 'react';
import { clamp } from '../utils/time';

interface DualRangeSliderProps {
  min: number;
  max: number;
  start: number;
  end: number;
  step?: number;
  minGap?: number;
  onChange: (nextStart: number, nextEnd: number) => void;
  formatLabel?: (value: number) => string;
  startAriaLabel?: string;
  endAriaLabel?: string;
}

type ActiveHandle = 'start' | 'end' | null;

export const DualRangeSlider: React.FC<DualRangeSliderProps> = ({
  min,
  max,
  start,
  end,
  step = 1,
  minGap = 1,
  onChange,
  formatLabel,
  startAriaLabel = 'Début du passage',
  endAriaLabel = 'Fin du passage',
}) => {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const activeHandleRef = useRef<ActiveHandle>(null);
  const [activeHandle, setActiveHandle] = useState<ActiveHandle>(null);

  const safeSpan = Math.max(minGap, max - min);
  const clampedStart = clamp(start, min, Math.max(min, max - minGap));
  const clampedEnd = clamp(end, Math.min(max, clampedStart + minGap), max);

  const startPct = ((clampedStart - min) / safeSpan) * 100;
  const endPct = ((clampedEnd - min) / safeSpan) * 100;

  const snapValue = useCallback(
    (raw: number) => {
      const snapped = Math.round((raw - min) / step) * step + min;
      return Number(clamp(snapped, min, max).toFixed(3));
    },
    [min, max, step]
  );

  const valueFromClientX = useCallback(
    (clientX: number) => {
      const el = trackRef.current;
      if (!el) return min;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0) return min;
      const ratio = clamp((clientX - rect.left) / rect.width, 0, 1);
      return snapValue(min + ratio * safeSpan);
    },
    [min, safeSpan, snapValue]
  );

  const applyHandleValue = useCallback(
    (handle: 'start' | 'end', rawVal: number) => {
      if (handle === 'start') {
        const nextStart = clamp(rawVal, min, Math.max(min, clampedEnd - minGap));
        if (nextStart !== clampedStart) {
          onChange(nextStart, clampedEnd);
        }
      } else {
        const nextEnd = clamp(rawVal, Math.min(max, clampedStart + minGap), max);
        if (nextEnd !== clampedEnd) {
          onChange(clampedStart, nextEnd);
        }
      }
    },
    [clampedStart, clampedEnd, max, min, minGap, onChange]
  );

  const beginDrag = (e: React.PointerEvent<HTMLElement>, forcedHandle?: 'start' | 'end') => {
    e.preventDefault();
    const val = valueFromClientX(e.clientX);
    let target: 'start' | 'end';
    if (forcedHandle) {
      target = forcedHandle;
    } else if (val <= clampedStart) {
      target = 'start';
    } else if (val >= clampedEnd) {
      target = 'end';
    } else {
      target = Math.abs(val - clampedStart) <= Math.abs(clampedEnd - val) ? 'start' : 'end';
    }

    activeHandleRef.current = target;
    setActiveHandle(target);
    try {
      trackRef.current?.setPointerCapture(e.pointerId);
    } catch {
      // Ignore pointer capture errors on synthetic events
    }
    if (!forcedHandle) {
      applyHandleValue(target, val);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const handle = activeHandleRef.current;
    if (!handle) return;
    applyHandleValue(handle, valueFromClientX(e.clientX));
  };

  const endDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!activeHandleRef.current) return;
    activeHandleRef.current = null;
    setActiveHandle(null);
    try {
      if (trackRef.current?.hasPointerCapture(e.pointerId)) {
        trackRef.current.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }
  };

  const handleKeyDown = (handle: 'start' | 'end', e: React.KeyboardEvent<HTMLDivElement>) => {
    const jump = e.shiftKey ? step * 5 : step;
    const current = handle === 'start' ? clampedStart : clampedEnd;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      e.preventDefault();
      applyHandleValue(handle, snapValue(current - jump));
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      e.preventDefault();
      applyHandleValue(handle, snapValue(current + jump));
    } else if (e.key === 'Home') {
      e.preventDefault();
      applyHandleValue(handle, handle === 'start' ? min : clampedStart + minGap);
    } else if (e.key === 'End') {
      e.preventDefault();
      applyHandleValue(handle, handle === 'start' ? clampedEnd - minGap : max);
    }
  };

  return (
    <div className="space-y-1.5 select-none">
      <div
        ref={trackRef}
        onPointerDown={(e) => beginDrag(e)}
        onPointerMove={handlePointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        className="relative h-9 flex items-center cursor-pointer touch-none"
      >
        {/* Full background rail */}
        <div className="w-full h-2 rounded-full bg-[var(--bg-surface)] border border-[var(--border-subtle)] overflow-hidden">
          {/* Highlighted selected interval */}
          <div
            className="h-full bg-[var(--accent)] rounded-full"
            style={{
              marginLeft: `${startPct}%`,
              width: `${Math.max(1.5, endPct - startPct)}%`,
            }}
          />
        </div>

        {/* Start handle (left) */}
        <div
          role="slider"
          tabIndex={0}
          aria-label={startAriaLabel}
          aria-valuemin={min}
          aria-valuemax={Math.max(min, clampedEnd - minGap)}
          aria-valuenow={clampedStart}
          aria-valuetext={formatLabel ? formatLabel(clampedStart) : String(clampedStart)}
          onPointerDown={(e) => {
            e.stopPropagation();
            beginDrag(e, 'start');
          }}
          onKeyDown={(e) => handleKeyDown('start', e)}
          style={{ left: `${startPct}%`, zIndex: activeHandle === 'start' ? 30 : 20 }}
          className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-5 h-5 rounded-full bg-white border-2 border-[var(--accent)] shadow-md flex items-center justify-center transition-transform focus:outline-none focus:ring-2 focus:ring-[var(--accent)] ${
            activeHandle === 'start' ? 'scale-110 ring-4 ring-[var(--accent)]/25' : 'hover:scale-110'
          }`}
        >
          <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)]" />
          {activeHandle === 'start' && formatLabel && (
            <span className="pointer-events-none absolute -top-7 left-1/2 -translate-x-1/2 px-1.5 py-0.5 rounded-md bg-[var(--accent)] text-white font-mono-studio text-[10px] font-semibold whitespace-nowrap shadow">
              {formatLabel(clampedStart)}
            </span>
          )}
        </div>

        {/* End handle (right) */}
        <div
          role="slider"
          tabIndex={0}
          aria-label={endAriaLabel}
          aria-valuemin={Math.min(max, clampedStart + minGap)}
          aria-valuemax={max}
          aria-valuenow={clampedEnd}
          aria-valuetext={formatLabel ? formatLabel(clampedEnd) : String(clampedEnd)}
          onPointerDown={(e) => {
            e.stopPropagation();
            beginDrag(e, 'end');
          }}
          onKeyDown={(e) => handleKeyDown('end', e)}
          style={{ left: `${endPct}%`, zIndex: activeHandle === 'end' ? 30 : 21 }}
          className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-5 h-5 rounded-full bg-white border-2 border-[var(--accent)] shadow-md flex items-center justify-center transition-transform focus:outline-none focus:ring-2 focus:ring-[var(--accent)] ${
            activeHandle === 'end' ? 'scale-110 ring-4 ring-[var(--accent)]/25' : 'hover:scale-110'
          }`}
        >
          <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)]" />
          {activeHandle === 'end' && formatLabel && (
            <span className="pointer-events-none absolute -top-7 left-1/2 -translate-x-1/2 px-1.5 py-0.5 rounded-md bg-[var(--accent)] text-white font-mono-studio text-[10px] font-semibold whitespace-nowrap shadow">
              {formatLabel(clampedEnd)}
            </span>
          )}
        </div>
      </div>

      {formatLabel && (
        <div className="flex items-center justify-between text-[10px] font-mono-studio text-[var(--text-muted)]">
          <span>{formatLabel(min)}</span>
          <span className="text-[var(--accent)] font-semibold">
            {formatLabel(clampedStart)} → {formatLabel(clampedEnd)}
          </span>
          <span>{formatLabel(max)}</span>
        </div>
      )}
    </div>
  );
};
