import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BookmarkPlus, Repeat, Trash2, ZoomIn, ZoomOut } from 'lucide-react';
import { useStudioStore } from '../store/useStudioStore';
import { clamp, formatDurationShort, formatTime } from '../utils/time';

type DragTarget = 'seek' | 'start' | 'end' | 'region' | null;

export const WaveformDeck: React.FC = () => {
  const tracks = useStudioStore((s) => s.tracks);
  const currentTrackId = useStudioStore((s) => s.currentTrackId);
  const currentTime = useStudioStore((s) => s.currentTime);
  const duration = useStudioStore((s) => s.duration);
  const waveform = useStudioStore((s) => s.waveform);
  const waveformLoading = useStudioStore((s) => s.waveformLoading);
  const loop = useStudioStore((s) => s.loop);
  const markers = useStudioStore((s) => s.markers);
  const resolvedTheme = useStudioStore((s) => s.resolvedTheme);

  const seek = useStudioStore((s) => s.seek);
  const updateLoop = useStudioStore((s) => s.updateLoop);
  const snapTimeToTransient = useStudioStore((s) => s.snapTimeToTransient);
  const addMarkerAt = useStudioStore((s) => s.addMarkerAt);
  const deleteMarker = useStudioStore((s) => s.deleteMarker);
  const loopFromMarker = useStudioStore((s) => s.loopFromMarker);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const [zoom, setZoom] = useState(1);
  const [viewStart, setViewStart] = useState(0);
  const [hoverTime, setHoverTime] = useState<number | null>(null);
  const [addingMarker, setAddingMarker] = useState(false);
  const [markerLabel, setMarkerLabel] = useState('');
  const [viewportTick, setViewportTick] = useState(0);

  const dragRef = useRef<{
    type: DragTarget;
    initialMouseTime: number;
    initialStart: number;
    initialEnd: number;
  }>({ type: null, initialMouseTime: 0, initialStart: 0, initialEnd: 0 });
  const dragDepsRef = useRef({
    xToTime: (_x: number, _w: number): number => 0,
    seek,
    snapTimeToTransient,
    updateLoop,
    loop,
    effectiveDuration: 1,
  });

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setViewportTick((t) => t + 1));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const currentTrack = useMemo(
    () => tracks.find((t) => t.id === currentTrackId) || null,
    [tracks, currentTrackId]
  );

  const trackMarkers = useMemo(
    () => markers.filter((m) => m.trackId === currentTrackId).sort((a, b) => a.time - b.time),
    [markers, currentTrackId]
  );

  useEffect(() => {
    setZoom(1);
    setViewStart(0);
  }, [currentTrackId]);

  const effectiveDuration = Math.max(0.1, duration || waveform?.duration || 1);
  const visibleSpan = 1 / zoom;
  const clampedViewStart = clamp(viewStart, 0, Math.max(0, 1 - visibleSpan));
  const viewStartSec = clampedViewStart * effectiveDuration;
  const viewEndSec = (clampedViewStart + visibleSpan) * effectiveDuration;

  const timeToX = useCallback(
    (t: number, width: number) =>
      ((t - viewStartSec) / Math.max(0.01, viewEndSec - viewStartSec)) * width,
    [viewStartSec, viewEndSec]
  );

  const xToTime = useCallback(
    (x: number, width: number) =>
      clamp(
        viewStartSec + (x / Math.max(1, width)) * (viewEndSec - viewStartSec),
        0,
        effectiveDuration
      ),
    [viewStartSec, viewEndSec, effectiveDuration]
  );

  dragDepsRef.current = {
    xToTime,
    seek,
    snapTimeToTransient,
    updateLoop,
    loop,
    effectiveDuration,
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const rect = container.getBoundingClientRect();
    const width = Math.max(200, Math.floor(rect.width));
    const height = Math.max(120, Math.floor(rect.height));
    const dpr = window.devicePixelRatio || 1;

    if (canvas.width !== Math.floor(width * dpr) || canvas.height !== Math.floor(height * dpr)) {
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const isDark = resolvedTheme === 'dark';
    const rulerH = 24;
    const waveTop = rulerH + 6;
    const waveH = height - waveTop - 8;
    const midY = waveTop + waveH / 2;

    // Adaptive GOATEX canvas palette
    ctx.fillStyle = isDark ? '#05070B' : '#EEF2F8';
    ctx.fillRect(0, 0, width, height);

    ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.05)' : 'rgba(15,26,42,0.06)';
    ctx.lineWidth = 1;
    [0.25, 0.5, 0.75].forEach((ratio) => {
      const y = Math.round(waveTop + waveH * ratio) + 0.5;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    });

    // Ruler strip
    ctx.fillStyle = isDark ? '#0B0F17' : '#E5EBF5';
    ctx.fillRect(0, 0, width, rulerH);
    ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,26,42,0.1)';
    ctx.beginPath();
    ctx.moveTo(0, rulerH + 0.5);
    ctx.lineTo(width, rulerH + 0.5);
    ctx.stroke();

    if (currentTrack) {
      const spanSec = viewEndSec - viewStartSec;
      const stepCandidates = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300];
      const targetTicks = Math.max(4, Math.floor(width / 92));
      const tickStep =
        stepCandidates.find((s) => spanSec / s <= targetTicks) ||
        stepCandidates[stepCandidates.length - 1];
      const firstTick = Math.ceil(viewStartSec / tickStep) * tickStep;

      ctx.font = '10px "JetBrains Mono", monospace';
      ctx.textBaseline = 'middle';
      for (let t = firstTick; t <= viewEndSec; t += tickStep) {
        const x = Math.round(timeToX(t, width)) + 0.5;
        ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.12)' : 'rgba(15,26,42,0.14)';
        ctx.beginPath();
        ctx.moveTo(x, rulerH - 6);
        ctx.lineTo(x, rulerH);
        ctx.stroke();

        ctx.fillStyle = isDark ? '#64748B' : '#4C5B70';
        ctx.fillText(formatTime(t), x + 4, rulerH / 2);
      }
    }

    // Beat-Snap transient ticks
    if (loop.beatSnap && waveform?.transients?.length) {
      ctx.strokeStyle = isDark ? 'rgba(56, 232, 255, 0.22)' : 'rgba(2, 132, 199, 0.25)';
      ctx.lineWidth = 1;
      for (const tr of waveform.transients) {
        if (tr < viewStartSec || tr > viewEndSec) continue;
        const x = Math.round(timeToX(tr, width)) + 0.5;
        ctx.beginPath();
        ctx.moveTo(x, waveTop);
        ctx.lineTo(x, waveTop + 7);
        ctx.moveTo(x, height - 11);
        ctx.lineTo(x, height - 4);
        ctx.stroke();
      }
    }

    // A-B Loop Shaded Selection
    const xA = timeToX(loop.start, width);
    const xB = timeToX(loop.end, width);
    const selLeft = Math.max(0, Math.min(xA, xB));
    const selRight = Math.min(width, Math.max(xA, xB));
    if (selRight > selLeft && currentTrack) {
      ctx.fillStyle = loop.enabled
        ? isDark
          ? 'rgba(245, 158, 11, 0.16)'
          : 'rgba(217, 119, 6, 0.14)'
        : isDark
          ? 'rgba(47, 123, 255, 0.10)'
          : 'rgba(0, 87, 255, 0.08)';
      ctx.fillRect(selLeft, rulerH, selRight - selLeft, height - rulerH);

      ctx.fillStyle = loop.enabled ? '#F59E0B' : isDark ? '#2F7BFF' : '#0057FF';
      ctx.fillRect(selLeft, rulerH, selRight - selLeft, 3);
    }

    // Waveform Bars
    const peaks = waveform?.peaks;
    if (peaks && peaks.length > 0) {
      const barWidth = 2;
      const gap = 1;
      const stepPx = barWidth + gap;
      const totalBars = Math.floor(width / stepPx);
      const startBucket = clampedViewStart * peaks.length;
      const bucketsPerBar = (visibleSpan * peaks.length) / Math.max(1, totalBars);

      for (let i = 0; i < totalBars; i++) {
        const b0 = Math.floor(startBucket + i * bucketsPerBar);
        const b1 = Math.min(
          peaks.length,
          Math.max(b0 + 1, Math.floor(startBucket + (i + 1) * bucketsPerBar))
        );
        let amp = 0;
        for (let b = b0; b < b1; b++) {
          if (peaks[b] > amp) amp = peaks[b];
        }

        const x = i * stepPx;
        const barTime = xToTime(x + barWidth / 2, width);
        const halfH = Math.max(1.5, amp * (waveH * 0.45));

        const inLoop = barTime >= loop.start && barTime <= loop.end;
        const played = barTime <= currentTime;

        if (inLoop && loop.enabled) {
          ctx.fillStyle = played ? '#F59E0B' : isDark ? '#B45309' : '#D97706';
        } else if (played) {
          ctx.fillStyle = isDark ? '#38E8FF' : '#0057FF';
        } else if (inLoop) {
          ctx.fillStyle = isDark ? '#2F7BFF' : '#3B82F6';
        } else {
          ctx.fillStyle = isDark ? '#2D3A4F' : '#B6C3D8';
        }

        ctx.fillRect(x, midY - halfH, barWidth, halfH * 2);
      }
    }

    // Chapter Markers
    for (const mk of trackMarkers) {
      if (mk.time < viewStartSec || mk.time > viewEndSec) continue;
      const mx = Math.round(timeToX(mk.time, width)) + 0.5;
      ctx.strokeStyle = mk.color;
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(mx, rulerH);
      ctx.lineTo(mx, height);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = mk.color;
      ctx.beginPath();
      ctx.moveTo(mx, rulerH);
      ctx.lineTo(mx + 6, rulerH - 7);
      ctx.lineTo(mx, rulerH - 12);
      ctx.closePath();
      ctx.fill();
    }

    // Precision A & B Handles
    if (currentTrack) {
      const handleCol = loop.enabled ? '#F59E0B' : isDark ? '#2F7BFF' : '#0057FF';
      const drawHandle = (xPos: number, label: 'A' | 'B') => {
        if (xPos < -12 || xPos > width + 12) return;
        const x = Math.round(xPos) + 0.5;
        ctx.strokeStyle = handleCol;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x, rulerH);
        ctx.lineTo(x, height);
        ctx.stroke();

        const flagW = 18;
        const flagH = 18;
        const fx = label === 'A' ? x : x - flagW;
        ctx.fillStyle = handleCol;
        ctx.fillRect(fx, rulerH, flagW, flagH);
        ctx.fillStyle = '#FFFFFF';
        ctx.font = 'bold 10px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, fx + flagW / 2, rulerH + flagH / 2 + 0.5);
        ctx.textAlign = 'left';
      };
      drawHandle(xA, 'A');
      drawHandle(xB, 'B');
    }

    // Hover Scrub Guide
    if (hoverTime !== null && currentTrack) {
      const hx = Math.round(timeToX(hoverTime, width)) + 0.5;
      ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.25)' : 'rgba(15,26,42,0.28)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(hx, rulerH);
      ctx.lineTo(hx, height);
      ctx.stroke();
    }

    // Playhead Needle
    if (currentTrack && currentTime >= viewStartSec && currentTime <= viewEndSec) {
      const px = Math.round(timeToX(currentTime, width)) + 0.5;
      ctx.strokeStyle = isDark ? '#FFFFFF' : '#0F1A2A';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(px, 0);
      ctx.lineTo(px, height);
      ctx.stroke();

      ctx.fillStyle = isDark ? '#FFFFFF' : '#0F1A2A';
      ctx.beginPath();
      ctx.moveTo(px - 5, 0);
      ctx.lineTo(px + 5, 0);
      ctx.lineTo(px, 7);
      ctx.closePath();
      ctx.fill();
    }
  }, [
    waveform,
    currentTime,
    effectiveDuration,
    loop,
    trackMarkers,
    viewStartSec,
    viewEndSec,
    clampedViewStart,
    visibleSpan,
    hoverTime,
    currentTrack,
    timeToX,
    xToTime,
    viewportTick,
    resolvedTheme,
  ]);

  const startDragAtPoint = (clientX: number, clientY: number) => {
    if (!currentTrack || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;

    const xA = timeToX(loop.start, rect.width);
    const xB = timeToX(loop.end, rect.width);
    const clickedTime = xToTime(x, rect.width);

    if (Math.abs(x - xA) <= 16) {
      dragRef.current = {
        type: 'start',
        initialMouseTime: clickedTime,
        initialStart: loop.start,
        initialEnd: loop.end,
      };
    } else if (Math.abs(x - xB) <= 16) {
      dragRef.current = {
        type: 'end',
        initialMouseTime: clickedTime,
        initialStart: loop.start,
        initialEnd: loop.end,
      };
    } else if (y >= 18 && y <= 50 && x > Math.min(xA, xB) + 8 && x < Math.max(xA, xB) - 8) {
      dragRef.current = {
        type: 'region',
        initialMouseTime: clickedTime,
        initialStart: loop.start,
        initialEnd: loop.end,
      };
    } else {
      dragRef.current = {
        type: 'seek',
        initialMouseTime: clickedTime,
        initialStart: loop.start,
        initialEnd: loop.end,
      };
      seek(clickedTime);
    }
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    startDragAtPoint(e.clientX, e.clientY);
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLCanvasElement>) => {
    const touch = e.touches[0];
    if (touch) startDragAtPoint(touch.clientX, touch.clientY);
  };

  useEffect(() => {
    const updateDragX = (clientX: number) => {
      if (!dragRef.current.type || !canvasRef.current) return;
      const deps = dragDepsRef.current;
      const rect = canvasRef.current.getBoundingClientRect();
      const x = clamp(clientX - rect.left, 0, rect.width);
      const t = deps.xToTime(x, rect.width);

      if (dragRef.current.type === 'seek') {
        deps.seek(t);
      } else if (dragRef.current.type === 'start') {
        const snapped = deps.snapTimeToTransient(t);
        if (snapped < deps.loop.end - 0.2) deps.updateLoop({ start: snapped });
      } else if (dragRef.current.type === 'end') {
        const snapped = deps.snapTimeToTransient(t);
        if (snapped > deps.loop.start + 0.2) deps.updateLoop({ end: snapped });
      } else if (dragRef.current.type === 'region') {
        const delta = t - dragRef.current.initialMouseTime;
        const len = dragRef.current.initialEnd - dragRef.current.initialStart;
        const newStart = clamp(
          dragRef.current.initialStart + delta,
          0,
          Math.max(0, deps.effectiveDuration - len)
        );
        const snappedStart = deps.snapTimeToTransient(newStart);
        deps.updateLoop({
          start: snappedStart,
          end: Math.min(deps.effectiveDuration, snappedStart + len),
        });
      }
    };
    const onMove = (e: MouseEvent) => updateDragX(e.clientX);
    const onTouchMove = (e: TouchEvent) => {
      if (!dragRef.current.type) return;
      e.preventDefault();
      const touch = e.touches[0];
      if (touch) updateDragX(touch.clientX);
    };
    const onUp = () => {
      dragRef.current.type = null;
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    window.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('touchend', onUp);
    window.addEventListener('touchcancel', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onUp);
      window.removeEventListener('touchcancel', onUp);
    };
  }, []);

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    if (!currentTrack || !canvasRef.current) return;
    e.preventDefault();
    const rect = canvasRef.current.getBoundingClientRect();
    const ratio = clamp((e.clientX - rect.left) / rect.width, 0, 1);

    if (e.shiftKey && zoom > 1) {
      const panDelta = (e.deltaY > 0 ? 0.08 : -0.08) / zoom;
      setViewStart((v) => clamp(v + panDelta, 0, 1 - 1 / zoom));
      return;
    }

    const focusNorm = clampedViewStart + ratio * visibleSpan;
    const nextZoom = clamp(zoom * (e.deltaY < 0 ? 1.25 : 0.8), 1, 16);
    const nextSpan = 1 / nextZoom;
    setZoom(nextZoom);
    setViewStart(clamp(focusNorm - ratio * nextSpan, 0, Math.max(0, 1 - nextSpan)));
  };

  return (
    <section className="gx-surface rounded-3xl p-4 flex flex-col gap-3">
      {/* Header Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <span className="text-[11px] font-mono-studio uppercase tracking-[0.14em] text-[var(--text-muted)] font-semibold">
            Visualisation Haute Précision
          </span>
          {currentTrack && (
            <span className="font-mono-studio text-[11px] px-2.5 py-0.5 rounded-full bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[var(--accent)]">
              {formatTime(loop.start, true)} → {formatTime(loop.end, true)} ({formatDurationShort(loop.end - loop.start)})
            </span>
          )}
          {waveformLoading && (
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono-studio text-[var(--cyan)] bg-[var(--cyan-soft)] gx-shimmer">
              Analyse du son…
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {addingMarker ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                addMarkerAt(currentTime, markerLabel);
                setMarkerLabel('');
                setAddingMarker(false);
              }}
              className="flex items-center gap-1.5"
            >
              <input
                type="text"
                value={markerLabel}
                onChange={(e) => setMarkerLabel(e.target.value)}
                placeholder="Ex: Drop, Refrain, Solo…"
                autoFocus
                className="w-40 px-2.5 py-1 text-xs rounded-full bg-[var(--bg-well)] border border-[var(--accent-border)] text-[var(--text-primary)] focus:outline-none"
              />
              <button type="submit" className="cursor-pointer gx-btn-primary px-3 py-1 rounded-full text-xs font-semibold">
                Poser
              </button>
              <button
                type="button"
                onClick={() => setAddingMarker(false)}
                className="cursor-pointer px-2 py-1 text-xs text-[var(--text-muted)]"
              >
                Annuler
              </button>
            </form>
          ) : (
            <button
              type="button"
              disabled={!currentTrack}
              onClick={() => setAddingMarker(true)}
              title="Poser un repère chapitré (M)"
              className="cursor-pointer disabled:opacity-40 gx-btn flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium"
            >
              <BookmarkPlus className="w-3.5 h-3.5 text-[var(--cyan)]" aria-hidden="true" />
              <span>Repère</span>
            </button>
          )}

          <div className="flex items-center rounded-full gx-well p-0.5">
            <button
              type="button"
              disabled={!currentTrack || zoom <= 1}
              onClick={() => {
                const nz = Math.max(1, zoom / 1.5);
                setZoom(nz);
                setViewStart((v) => clamp(v, 0, Math.max(0, 1 - 1 / nz)));
              }}
              aria-label="Dézoomer"
              className="cursor-pointer p-1.5 rounded-full text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-30"
            >
              <ZoomOut className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <span className="font-mono-studio text-[10px] text-[var(--text-secondary)] px-1.5 min-w-[34px] text-center">
              {zoom.toFixed(zoom === 1 ? 0 : 1)}x
            </span>
            <button
              type="button"
              disabled={!currentTrack || zoom >= 16}
              onClick={() => {
                const nz = Math.min(16, zoom * 1.5);
                const center = clamp(currentTime / effectiveDuration, 0, 1);
                setZoom(nz);
                setViewStart(clamp(center - 0.5 / nz, 0, Math.max(0, 1 - 1 / nz)));
              }}
              aria-label="Zoomer"
              className="cursor-pointer p-1.5 rounded-full text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-30"
            >
              <ZoomIn className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      {/* Waveform Canvas Viewport */}
      <div ref={containerRef} className="relative h-40 w-full rounded-2xl gx-well overflow-hidden">
        <canvas
          ref={canvasRef}
          onMouseDown={handleMouseDown}
          onTouchStart={handleTouchStart}
          onMouseMove={(e) => {
            if (!canvasRef.current || !currentTrack) return;
            const rect = canvasRef.current.getBoundingClientRect();
            setHoverTime(xToTime(e.clientX - rect.left, rect.width));
          }}
          onMouseLeave={() => setHoverTime(null)}
          onWheel={handleWheel}
          className={`touch-none w-full h-full block ${currentTrack ? 'cursor-crosshair' : 'cursor-default'}`}
        />

        {!currentTrack && (
          <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none gap-1 px-4 text-center">
            <span className="text-xs font-semibold text-[var(--text-secondary)]">
              Sélectionne un morceau pour afficher sa forme d’onde interactive
            </span>
            <span className="text-[11px] text-[var(--text-muted)]">
              Glisse les poignées A &amp; B ou saisis une durée exacte pour boucler ou découper
            </span>
          </div>
        )}

        {hoverTime !== null && currentTrack && (
          <div className="pointer-events-none absolute bottom-2 right-2.5 px-2 py-0.5 rounded-md gx-elevated font-mono-studio text-[10px] text-[var(--text-primary)]">
            {formatTime(hoverTime, true)}
          </div>
        )}
      </div>

      {zoom > 1.01 && (
        <div className="flex items-center gap-2.5">
          <span className="text-[10px] font-mono-studio text-[var(--text-muted)]">PAN</span>
          <input
            type="range"
            min={0}
            max={Math.max(0.001, 1 - visibleSpan)}
            step={0.002}
            value={clampedViewStart}
            onChange={(e) => setViewStart(Number(e.target.value))}
            aria-label="Déplacer la fenêtre temporelle"
            className="gx-slider flex-1"
          />
          <span className="text-[10px] font-mono-studio text-[var(--text-secondary)]">
            {formatTime(viewStartSec)} – {formatTime(viewEndSec)}
          </span>
        </div>
      )}

      {trackMarkers.length > 0 && (
        <div className="flex items-center gap-1.5 flex-wrap pt-1">
          <span className="text-[10px] font-mono-studio uppercase text-[var(--text-muted)] mr-1">
            Repères :
          </span>
          {trackMarkers.map((mk) => (
            <div
              key={mk.id}
              className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-full gx-well text-xs"
            >
              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: mk.color }} />
              <button
                type="button"
                onClick={() => seek(mk.time)}
                className="cursor-pointer font-medium text-[var(--text-primary)] hover:text-[var(--accent)]"
              >
                {mk.label}
              </button>
              <span className="font-mono-studio text-[10px] text-[var(--text-muted)]">
                {formatTime(mk.time)}
              </span>
              <button
                type="button"
                onClick={() => loopFromMarker(mk.id)}
                title="Boucler depuis ce repère"
                aria-label={`Boucler depuis ${mk.label}`}
                className="cursor-pointer p-0.5 text-[var(--text-muted)] hover:text-[var(--accent)]"
              >
                <Repeat className="w-3 h-3" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => deleteMarker(mk.id)}
                aria-label={`Supprimer ${mk.label}`}
                className="cursor-pointer p-0.5 text-[var(--text-muted)] hover:text-[var(--crimson)]"
              >
                <Trash2 className="w-3 h-3" aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
};
