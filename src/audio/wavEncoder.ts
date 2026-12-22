import type { WaveformData } from '../types/audio';

/**
 * Decodes an audio URL offline in Web Audio and computes normalized waveform peaks + beat transients.
 * Used on Android (where FFmpeg desktop binary is absent) as a fast, zero-dependency local analyzer.
 */
export async function extractWaveformInBrowser(
  url: string,
  buckets = 720
): Promise<WaveformData | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const lenHeader = Number(res.headers.get('content-length') || 0);
    // Avoid WebView OOM / freeze decoding huge lossless files on fallback path
    if (lenHeader > 40 * 1024 * 1024) return null;
    const arrayBuf = await res.arrayBuffer();
    if (arrayBuf.byteLength > 40 * 1024 * 1024) return null;

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    try {
      const audioBuf = await ctx.decodeAudioData(arrayBuf);
      const ch0 = audioBuf.getChannelData(0);
      const totalSamples = ch0.length;
      const sampleRate = audioBuf.sampleRate;
      const duration = audioBuf.duration;

      const clampedBuckets = Math.max(120, Math.min(buckets, totalSamples));
      const samplesPerBucket = totalSamples / clampedBuckets;
      const peaks: number[] = new Array(clampedBuckets).fill(0);
      let maxPeak = 0.001;

      for (let b = 0; b < clampedBuckets; b++) {
        const s0 = Math.floor(b * samplesPerBucket);
        const s1 = Math.min(totalSamples, Math.floor((b + 1) * samplesPerBucket));
        const stride = Math.max(1, Math.floor((s1 - s0) / 64));
        let localMax = 0;
        for (let i = s0; i < s1; i += stride) {
          const v = Math.abs(ch0[i]);
          if (v > localMax) localMax = v;
        }
        peaks[b] = localMax;
        if (localMax > maxPeak) maxPeak = localMax;
      }

      for (let b = 0; b < clampedBuckets; b++) {
        peaks[b] = Number((peaks[b] / maxPeak).toFixed(4));
      }

      // Energy-flux beat/transient onset detection (25ms windows)
      const winSize = Math.max(64, Math.floor(sampleRate * 0.025));
      const winCount = Math.floor(totalSamples / winSize);
      const energies = new Float32Array(winCount);
      for (let w = 0; w < winCount; w++) {
        let sumSq = 0;
        const base = w * winSize;
        const step = Math.max(1, Math.floor(winSize / 64));
        let cnt = 0;
        for (let i = 0; i < winSize; i += step) {
          const v = ch0[base + i];
          sumSq += v * v;
          cnt++;
        }
        energies[w] = Math.sqrt(sumSq / Math.max(1, cnt));
      }

      const flux = new Float32Array(winCount);
      for (let w = 1; w < winCount; w++) {
        const diff = energies[w] - energies[w - 1];
        flux[w] = diff > 0 ? diff : 0;
      }

      const transients: number[] = [];
      const localRadius = 12;
      const minSpacingSec = 0.22;
      let lastT = -1;

      for (let w = 2; w < winCount - 2; w++) {
        let avg = 0;
        let cnt = 0;
        const lo = Math.max(0, w - localRadius);
        const hi = Math.min(winCount - 1, w + localRadius);
        for (let k = lo; k <= hi; k++) {
          avg += flux[k];
          cnt++;
        }
        avg /= Math.max(1, cnt);
        const cur = flux[w];
        const isMax = cur >= flux[w - 1] && cur >= flux[w + 1];
        const t = (w * winSize) / sampleRate;
        if (isMax && cur > avg * 2.05 && cur > 0.035 && t - lastT >= minSpacingSec) {
          transients.push(Number(t.toFixed(3)));
          lastT = t;
        }
      }

      return { peaks, transients, duration };
    } finally {
      void ctx.close();
    }
  } catch {
    return null;
  }
}

/**
 * Offline Audio Cutter & Encoder for Android (pure Web Audio OfflineAudioContext -> 16-bit PCM WAV).
 * Supports exact [start, end] cutting, smooth fade-in/fade-out, and optional playback speed baking.
 */
export async function renderAudioCutToWavBase64(params: {
  sourceUrl: string;
  start: number;
  end: number;
  fadeInSec: number;
  fadeOutSec: number;
  bakeSpeed: boolean;
  speed: number;
  onProgress?: (pct: number) => void;
}): Promise<{ base64: string; duration: number }> {
  params.onProgress?.(10);
  const res = await fetch(params.sourceUrl);
  if (!res.ok) throw new Error('Impossible de lire le fichier audio source.');
  const arrayBuf = await res.arrayBuffer();
  params.onProgress?.(30);

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const decodeCtx = new AudioCtx();
  let decoded: AudioBuffer;
  try {
    decoded = await decodeCtx.decodeAudioData(arrayBuf);
  } finally {
    void decodeCtx.close();
  }
  params.onProgress?.(55);

  const start = Math.max(0, Math.min(params.start, decoded.duration - 0.1));
  const rawDur = Math.max(0.15, Math.min(params.end, decoded.duration) - start);
  const rate = params.bakeSpeed ? Math.max(0.25, Math.min(3.0, params.speed)) : 1.0;
  const outDur = rawDur / rate;

  const sampleRate = Math.min(44100, decoded.sampleRate || 44100);
  const channels = Math.min(2, decoded.numberOfChannels || 2);
  const frameCount = Math.max(1, Math.ceil(outDur * sampleRate));

  const offline = new OfflineAudioContext(channels, frameCount, sampleRate);
  const src = offline.createBufferSource();
  src.buffer = decoded;
  src.playbackRate.value = rate;

  const gain = offline.createGain();
  gain.gain.setValueAtTime(1.0, 0);

  if (params.fadeInSec > 0.01) {
    const fi = Math.min(params.fadeInSec, outDur * 0.45);
    gain.gain.setValueAtTime(0.0001, 0);
    gain.gain.linearRampToValueAtTime(1.0, fi);
  }
  if (params.fadeOutSec > 0.01) {
    const fo = Math.min(params.fadeOutSec, outDur * 0.45);
    const foStart = Math.max(0, outDur - fo);
    gain.gain.setValueAtTime(1.0, foStart);
    gain.gain.linearRampToValueAtTime(0.0001, outDur);
  }

  src.connect(gain);
  gain.connect(offline.destination);
  src.start(0, start, rawDur);

  const rendered = await offline.startRendering();
  params.onProgress?.(82);

  const wavBytes = encodeAudioBufferToWav(rendered);
  const base64 = uint8ToBase64(wavBytes);
  params.onProgress?.(96);

  return { base64, duration: outDur };
}

function encodeAudioBufferToWav(buffer: AudioBuffer): Uint8Array {
  const numChannels = Math.min(2, buffer.numberOfChannels);
  const sampleRate = buffer.sampleRate;
  const length = buffer.length;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = length * blockAlign;
  const out = new ArrayBuffer(44 + dataSize);
  const view = new DataView(out);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  const chans: Float32Array[] = [];
  for (let c = 0; c < numChannels; c++) chans.push(buffer.getChannelData(c));

  let offset = 44;
  for (let i = 0; i < length; i++) {
    for (let c = 0; c < numChannels; c++) {
      const s = Math.max(-1, Math.min(1, chans[c][i]));
      view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      offset += 2;
    }
  }
  return new Uint8Array(out);
}

function uint8ToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x2000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const end = Math.min(bytes.length, i + chunkSize);
    let s = '';
    for (let j = i; j < end; j++) {
      s += String.fromCharCode(bytes[j]);
    }
    parts.push(s);
  }
  return btoa(parts.join(''));
}
