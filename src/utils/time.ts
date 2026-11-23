export function formatTime(seconds: number, includeMs = false): string {
  if (!Number.isFinite(seconds) || seconds < 0) {
    return includeMs ? '00:00.000' : '00:00';
  }
  const totalMs = Math.round(seconds * 1000);
  const mins = Math.floor(totalMs / 60000);
  const secs = Math.floor((totalMs % 60000) / 1000);
  const ms = totalMs % 1000;

  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  if (!includeMs) return `${mm}:${ss}`;
  return `${mm}:${ss}.${String(ms).padStart(3, '0')}`;
}

export function formatDurationShort(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0.00s';
  if (seconds < 60) return `${seconds.toFixed(2)}s`;
  return formatTime(seconds, true);
}

/**
 * Parses flexible timecode input:
 * - "01:12.500" / "1:12.5" / "01:12"
 * - "72.5" / "12"
 */
export function parseTimecode(raw: string): number | null {
  const cleaned = raw.trim().replace(',', '.').replace(/s$/i, '');
  if (!cleaned) return null;

  if (cleaned.includes(':')) {
    const parts = cleaned.split(':').map((p) => p.trim());
    if (parts.length === 2) {
      const m = Number(parts[0]);
      const s = Number(parts[1]);
      if (Number.isFinite(m) && Number.isFinite(s) && m >= 0 && s >= 0) {
        return m * 60 + s;
      }
    } else if (parts.length === 3) {
      const h = Number(parts[0]);
      const m = Number(parts[1]);
      const s = Number(parts[2]);
      if (Number.isFinite(h) && Number.isFinite(m) && Number.isFinite(s)) {
        return h * 3600 + m * 60 + s;
      }
    }
    return null;
  }

  const num = Number(cleaned);
  if (Number.isFinite(num) && num >= 0) return num;
  return null;
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 Ko';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}
