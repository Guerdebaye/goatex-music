import { EQ_FREQUENCIES } from './presets';
import type { LoopConfig, RampConfig, ReverbSize, SoundMode } from '../types/audio';
import { clamp } from '../utils/time';

export interface MeterSnapshot {
  leftPeak: number;
  rightPeak: number;
  leftRms: number;
  rightRms: number;
  clipping: boolean;
}

export interface EngineCallbacks {
  onTimeUpdate: (time: number, duration: number) => void;
  onPlayStateChange: (playing: boolean) => void;
  onTrackEnded: () => void;
  onLoopWrapped: (newCount: number, newSpeed?: number) => void;
  onLoopCompleted: (reason: 'count' | 'timer') => void;
  onDecodeError: () => void;
}

class StudioAudioEngine {
  private audio: HTMLVideoElement;
  private videoSlots = new Map<string, { priority: number; host: HTMLElement }>();
  private parkHost: HTMLElement | null = null;
  private ctx: AudioContext | null = null;
  private sourceNode: MediaElementAudioSourceNode | null = null;
  private loopGain: GainNode | null = null;
  private eqNodes: BiquadFilterNode[] = [];
  private lofiLowpass: BiquadFilterNode | null = null;
  private lofiHighpass: BiquadFilterNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private panner8D: StereoPannerNode | null = null;
  private lfo8D: OscillatorNode | null = null;
  private lfo8DGain: GainNode | null = null;
  private dryGain: GainNode | null = null;
  private wetGain: GainNode | null = null;
  private convolver: ConvolverNode | null = null;
  private vinylGain: GainNode | null = null;
  private vinylSource: AudioBufferSourceNode | null = null;
  private masterGain: GainNode | null = null;
  private limiter: DynamicsCompressorNode | null = null;
  private analyserL: AnalyserNode | null = null;
  private analyserR: AnalyserNode | null = null;
  private fftAnalyser: AnalyserNode | null = null;

  private irCache = new Map<ReverbSize, AudioBuffer>();
  private currentReverbSize: ReverbSize = 'studio';
  private dspBypass = false;
  private currentMode: SoundMode | null = null;
  private volume = 0.85;
  private muted = false;
  private playbackRate = 1.0;
  private preservesPitch = true;

  private loopConfig: LoopConfig = {
    enabled: false,
    start: 0,
    end: 0,
    mode: 'infinite',
    targetCount: 4,
    currentCount: 0,
    timerMinutes: 3,
    timerEndsAt: null,
    seamlessCrossfadeMs: 45,
    beatSnap: true,
  };

  private rampConfig: RampConfig = {
    enabled: false,
    startSpeed: 0.75,
    targetSpeed: 1.15,
    stepPerLoop: 0.05,
  };

  private ghostBounds: { start: number; end: number } | null = null;
  private callbacks: EngineCallbacks | null = null;
  private rafId: number | null = null;
  private bgTimerId: ReturnType<typeof setInterval> | null = null;
  private loopFadeTimer: ReturnType<typeof setTimeout> | null = null;
  private loadGen = 0;
  private isFadingLoop = false;
  private lastLoopWrapAt = 0;
  private timeBufL = new Float32Array(256);
  private timeBufR = new Float32Array(256);
  private fftBuf = new Uint8Array(512);
  private waveBuf = new Uint8Array(512);
  private lastUiEmit = 0;

  constructor() {
    const vid = document.createElement('video');
    vid.crossOrigin = 'anonymous';
    vid.preload = 'auto';
    vid.playsInline = true;
    vid.setAttribute('playsinline', '');
    vid.setAttribute('webkit-playsinline', '');
    vid.style.width = '100%';
    vid.style.height = '100%';
    vid.style.objectFit = 'contain';
    vid.style.display = 'block';
    this.audio = vid;
    this.syncVideoHost();
    if (typeof window !== 'undefined') {
      window.addEventListener('resize', () => this.syncVideoHost(), { passive: true });
    }

    this.audio.addEventListener('play', () => {
      this.ensureGraph();
      if (this.ctx?.state === 'suspended') {
        void this.ctx.resume();
      }
      this.updateVinylState(true);
      this.callbacks?.onPlayStateChange(true);
      this.startMonitor();
    });

    this.audio.addEventListener('pause', () => {
      this.updateVinylState(false);
      this.callbacks?.onPlayStateChange(false);
      if (!this.isFadingLoop) {
        this.stopMonitor();
      }
    });

    this.audio.addEventListener('ended', () => {
      // If an A-B loop reaches track end before the tick fires (e.g. high speed or end == duration), wrap cleanly
      const dur = this.audio.duration || 0;
      if (
        this.loopConfig.enabled &&
        this.loopConfig.end > this.loopConfig.start + 0.15 &&
        dur > 0 &&
        dur - this.loopConfig.end <= 0.35
      ) {
        const fadeSec = (this.loopConfig.seamlessCrossfadeMs || 0) / 1000;
        this.handleLoopBoundary(performance.now(), fadeSec, true);
        return;
      }

      this.ghostBounds = null;
      this.cancelPendingLoopFade();
      this.stopMonitor();
      this.updateVinylState(false);
      this.callbacks?.onPlayStateChange(false);
      this.callbacks?.onTrackEnded();
    });

    this.audio.addEventListener('timeupdate', () => {
      const nowMs = performance.now();
      this.checkBoundaries(nowMs);
      if (document.hidden && nowMs - this.lastUiEmit >= 120) {
        this.lastUiEmit = nowMs;
        this.callbacks?.onTimeUpdate(this.audio.currentTime || 0, this.audio.duration || 0);
      }
    });

    this.audio.addEventListener('loadedmetadata', () => {
      this.applyPlaybackRate();
      this.callbacks?.onTimeUpdate(this.audio.currentTime, this.audio.duration || 0);
    });

    this.audio.addEventListener('error', () => {
      if (!this.audio.src) return;
      this.cancelPendingLoopFade();
      this.stopMonitor();
      this.callbacks?.onDecodeError();
    });
  }

  public setCallbacks(cb: EngineCallbacks): void {
    this.callbacks = cb;
  }

  private getOrCreateParkHost(): HTMLElement | null {
    if (typeof document === 'undefined' || !document.body) return null;
    if (!this.parkHost || !this.parkHost.isConnected) {
      const el = document.createElement('div');
      el.setAttribute('data-goatex-video-park', '1');
      el.style.cssText =
        'position:fixed;left:-9999px;top:-9999px;width:2px;height:2px;opacity:0;pointer-events:none;overflow:hidden;';
      document.body.appendChild(el);
      this.parkHost = el;
    }
    return this.parkHost;
  }

  private syncVideoHost(): void {
    let best: { priority: number; host: HTMLElement } | null = null;
    for (const entry of this.videoSlots.values()) {
      if (!entry.host.isConnected) continue;
      const rect = entry.host.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) continue;
      if (!best || entry.priority >= best.priority) {
        best = entry;
      }
    }
    const target = best ? best.host : this.getOrCreateParkHost();
    if (target && this.audio.parentElement !== target) {
      target.appendChild(this.audio);
    }
  }

  public registerVideoSlot(id: string, priority: number, host: HTMLElement | null): void {
    if (!host) {
      this.videoSlots.delete(id);
    } else {
      this.videoSlots.set(id, { priority, host });
    }
    this.syncVideoHost();
  }

  public getMediaElement(): HTMLVideoElement {
    return this.audio;
  }

  private ensureGraph(): void {
    if (this.ctx) return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    this.ctx = ctx;

    this.sourceNode = ctx.createMediaElementSource(this.audio);
    this.loopGain = ctx.createGain();
    this.loopGain.gain.value = 1;

    // 10-band studio EQ
    this.eqNodes = EQ_FREQUENCIES.map((freq, idx) => {
      const f = ctx.createBiquadFilter();
      f.frequency.value = freq;
      if (idx === 0) {
        f.type = 'lowshelf';
      } else if (idx === EQ_FREQUENCIES.length - 1) {
        f.type = 'highshelf';
      } else {
        f.type = 'peaking';
        f.Q.value = 1.4;
      }
      f.gain.value = 0;
      return f;
    });

    // Lo-Fi / Next Room filters
    this.lofiLowpass = ctx.createBiquadFilter();
    this.lofiLowpass.type = 'lowpass';
    this.lofiLowpass.frequency.value = 20000;
    this.lofiLowpass.Q.value = 0.7;

    this.lofiHighpass = ctx.createBiquadFilter();
    this.lofiHighpass.type = 'highpass';
    this.lofiHighpass.frequency.value = 20;
    this.lofiHighpass.Q.value = 0.7;

    // Focus / Night Dynamics Compressor
    this.compressor = ctx.createDynamicsCompressor();
    this.compressor.threshold.value = -6;
    this.compressor.knee.value = 18;
    this.compressor.ratio.value = 1;
    this.compressor.attack.value = 0.008;
    this.compressor.release.value = 0.22;

    // 8D Spatial Auto-Panner
    this.panner8D = ctx.createStereoPanner();
    this.panner8D.pan.value = 0;
    this.lfo8D = ctx.createOscillator();
    this.lfo8D.type = 'sine';
    this.lfo8D.frequency.value = 0.12;
    this.lfo8DGain = ctx.createGain();
    this.lfo8DGain.gain.value = 0;
    this.lfo8D.connect(this.lfo8DGain);
    this.lfo8DGain.connect(this.panner8D.pan);
    this.lfo8D.start();

    // Dry / Wet Procedural Convolver Reverb
    this.dryGain = ctx.createGain();
    this.dryGain.gain.value = 1;
    this.wetGain = ctx.createGain();
    this.wetGain.gain.value = 0;
    this.convolver = ctx.createConvolver();
    this.convolver.buffer = this.getImpulseResponse('studio');

    // Procedural offline vinyl crackle synth
    this.vinylGain = ctx.createGain();
    this.vinylGain.gain.value = 0;
    this.startVinylLoop();

    // Master volume & protective studio limiter
    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : this.volume;

    this.limiter = ctx.createDynamicsCompressor();
    this.limiter.threshold.value = -1.2;
    this.limiter.knee.value = 3;
    this.limiter.ratio.value = 18;
    this.limiter.attack.value = 0.002;
    this.limiter.release.value = 0.08;

    // Stereo metering & FFT analyser
    const splitter = ctx.createChannelSplitter(2);
    this.analyserL = ctx.createAnalyser();
    this.analyserL.fftSize = 256;
    this.analyserL.smoothingTimeConstant = 0.65;

    this.analyserR = ctx.createAnalyser();
    this.analyserR.fftSize = 256;
    this.analyserR.smoothingTimeConstant = 0.65;

    this.fftAnalyser = ctx.createAnalyser();
    this.fftAnalyser.fftSize = 1024;
    this.fftAnalyser.smoothingTimeConstant = 0.78;
    this.fftBuf = new Uint8Array(this.fftAnalyser.frequencyBinCount);
    this.waveBuf = new Uint8Array(this.fftAnalyser.frequencyBinCount);

    // Wire DSP graph
    let head: AudioNode = this.sourceNode;
    head.connect(this.loopGain);
    head = this.loopGain;

    for (const eq of this.eqNodes) {
      head.connect(eq);
      head = eq;
    }

    head.connect(this.lofiHighpass);
    this.lofiHighpass.connect(this.lofiLowpass);
    this.lofiLowpass.connect(this.compressor);
    this.compressor.connect(this.panner8D);

    // Dry & Wet parallel reverb bus
    this.panner8D.connect(this.dryGain);
    this.panner8D.connect(this.convolver);
    this.convolver.connect(this.wetGain);

    this.dryGain.connect(this.masterGain);
    this.wetGain.connect(this.masterGain);
    this.vinylGain.connect(this.masterGain);

    this.masterGain.connect(this.limiter);
    this.limiter.connect(ctx.destination);

    // Tap metering post-limiter
    this.limiter.connect(splitter);
    splitter.connect(this.analyserL, 0);
    splitter.connect(this.analyserR, 1);
    this.limiter.connect(this.fftAnalyser);

    if (this.currentMode) {
      this.applySoundMode(this.currentMode, this.dspBypass);
    }
  }

  private getImpulseResponse(size: ReverbSize): AudioBuffer {
    const cached = this.irCache.get(size);
    if (cached) return cached;
    const ctx = this.ctx!;
    const params: Record<ReverbSize, { seconds: number; decay: number; damp: number }> = {
      room: { seconds: 0.9, decay: 3.4, damp: 0.65 },
      studio: { seconds: 1.5, decay: 2.8, damp: 0.45 },
      hall: { seconds: 2.6, decay: 2.2, damp: 0.35 },
      cathedral: { seconds: 4.2, decay: 1.85, damp: 0.25 },
    };
    const { seconds, decay, damp } = params[size];
    const length = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);

    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < length; i++) {
        const t = i / length;
        const env = Math.pow(1 - t, decay);
        const white = Math.random() * 2 - 1;
        lp = lp * damp + white * (1 - damp);
        data[i] = lp * env;
      }
    }
    this.irCache.set(size, buffer);
    return buffer;
  }

  private startVinylLoop(): void {
    if (!this.ctx || !this.vinylGain) return;
    const sr = this.ctx.sampleRate;
    const length = sr * 4;
    const buf = this.ctx.createBuffer(2, length, sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let hiss = 0;
      for (let i = 0; i < length; i++) {
        const n = Math.random() * 2 - 1;
        hiss = hiss * 0.92 + n * 0.08;
        let crackle = 0;
        if (Math.random() < 0.00045) {
          crackle = (Math.random() * 2 - 1) * 0.65;
        }
        d[i] = hiss * 0.045 + crackle * 0.14;
      }
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.connect(this.vinylGain);
    src.start();
    this.vinylSource = src;
  }

  private updateVinylState(isPlaying: boolean): void {
    if (!this.ctx || !this.vinylGain) return;
    const target =
      isPlaying && !this.dspBypass && this.currentMode ? clamp(this.currentMode.vinylCrackle, 0, 1) * 0.45 : 0;
    this.vinylGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.08);
  }

  private cancelPendingLoopFade(): void {
    if (this.loopFadeTimer !== null) {
      clearTimeout(this.loopFadeTimer);
      this.loopFadeTimer = null;
    }
    this.isFadingLoop = false;
    if (this.loopGain && this.ctx) {
      const t = this.ctx.currentTime;
      this.loopGain.gain.cancelScheduledValues(t);
      this.loopGain.gain.setValueAtTime(1.0, t);
    }
  }

  public async loadSource(url: string, startAt = 0, autoPlay = true): Promise<void> {
    this.ensureGraph();
    const gen = ++this.loadGen;
    this.cancelPendingLoopFade();
    this.stopMonitor();

    this.audio.pause();
    this.audio.src = url;
    this.audio.load();
    this.applyPlaybackRate();

    if (startAt > 0) {
      await new Promise<void>((resolve) => {
        let settled = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          this.audio.removeEventListener('loadedmetadata', onMeta);
          this.audio.removeEventListener('error', onErr);
          resolve();
        };
        const onMeta = () => {
          if (gen === this.loadGen) {
            const dur = this.audio.duration;
            const target = Number.isFinite(dur) && dur > 0 ? Math.min(startAt, Math.max(0, dur - 0.05)) : startAt;
            this.audio.currentTime = target;
          }
          finish();
        };
        const onErr = () => finish();
        const timer = setTimeout(finish, 3000);
        this.audio.addEventListener('loadedmetadata', onMeta, { once: true });
        this.audio.addEventListener('error', onErr, { once: true });
      });
    }

    if (gen !== this.loadGen) return;

    if (autoPlay) {
      await this.play();
    }
  }

  public async play(): Promise<void> {
    this.ensureGraph();
    if (this.ctx?.state === 'suspended') {
      await this.ctx.resume();
    }
    if (this.loopGain && this.ctx && !this.isFadingLoop) {
      this.loopGain.gain.cancelScheduledValues(this.ctx.currentTime);
      this.loopGain.gain.setValueAtTime(1.0, this.ctx.currentTime);
    }
    try {
      await this.audio.play();
    } catch {
      // Ignore user-gesture or aborted play race
    }
  }

  public pause(): void {
    this.cancelPendingLoopFade();
    this.audio.pause();
  }

  public stop(): void {
    ++this.loadGen;
    this.cancelPendingLoopFade();
    this.stopMonitor();
    this.ghostBounds = null;
    this.audio.pause();
    this.audio.removeAttribute('src');
    this.audio.load();
    this.updateVinylState(false);
    this.callbacks?.onPlayStateChange(false);
    this.callbacks?.onTimeUpdate(0, 0);
  }

  public togglePlay(): void {
    if (this.audio.paused) {
      void this.play();
    } else {
      this.pause();
    }
  }

  public seek(seconds: number): void {
    const dur = this.audio.duration || 0;
    if (!Number.isFinite(seconds)) return;
    this.cancelPendingLoopFade();
    const target = clamp(seconds, 0, Math.max(0, dur - 0.01));
    this.audio.currentTime = target;
    this.callbacks?.onTimeUpdate(target, dur);
  }

  public getCurrentTime(): number {
    return this.audio.currentTime || 0;
  }

  public getDuration(): number {
    return this.audio.duration || 0;
  }

  public getSampleRate(): number {
    return this.ctx?.sampleRate || 48000;
  }

  public setVolume(vol: number, muted = this.muted): void {
    this.volume = clamp(vol, 0, 1);
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.015);
    } else {
      this.audio.volume = this.muted ? 0 : this.volume;
    }
  }

  public setPlaybackSpeed(rate: number, preservesPitch = this.preservesPitch): void {
    this.playbackRate = clamp(rate, 0.25, 3.0);
    this.preservesPitch = preservesPitch;
    this.applyPlaybackRate();
  }

  private applyPlaybackRate(): void {
    this.audio.playbackRate = this.playbackRate;
    // Standard + WebKit/Chromium pitch preservation
    const el = this.audio as HTMLVideoElement & {
      preservesPitch?: boolean;
      webkitPreservesPitch?: boolean;
    };
    el.preservesPitch = this.preservesPitch;
    el.webkitPreservesPitch = this.preservesPitch;
  }

  public setLoopConfig(config: LoopConfig): void {
    if (!config.enabled) {
      this.cancelPendingLoopFade();
    }
    this.loopConfig = { ...config };
  }

  public setRampConfig(config: RampConfig): void {
    this.rampConfig = { ...config };
  }

  public setGhostBounds(bounds: { start: number; end: number } | null): void {
    this.ghostBounds = bounds;
  }

  public applySoundMode(mode: SoundMode, bypass = false): void {
    this.currentMode = mode;
    this.dspBypass = bypass;
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    const active = !bypass;

    // 10-Band EQ
    this.eqNodes.forEach((node, i) => {
      const targetGain = active ? clamp(mode.eq[i] ?? 0, -12, 12) : 0;
      node.gain.setTargetAtTime(targetGain, now, 0.03);
    });

    // Lo-Fi / Next Room filter
    const lofi = active ? clamp(mode.lofiAmount, 0, 1) : 0;
    const lpFreq = lofi <= 0.01 ? 20000 : 20000 * Math.pow(1350 / 20000, lofi);
    const hpFreq = lofi <= 0.01 ? 20 : 20 + lofi * 240;
    this.lofiLowpass?.frequency.setTargetAtTime(lpFreq, now, 0.04);
    this.lofiHighpass?.frequency.setTargetAtTime(hpFreq, now, 0.04);

    // Focus / Night Compressor
    const comp = active ? clamp(mode.compressorAmount, 0, 1) : 0;
    if (this.compressor) {
      this.compressor.threshold.setTargetAtTime(-4 - comp * 26, now, 0.04);
      this.compressor.ratio.setTargetAtTime(1 + comp * 7.5, now, 0.04);
    }

    // Spatial 8D Auto-Panner
    const depth8D = active ? clamp(mode.spatial8D, 0, 1) : 0;
    this.lfo8DGain?.gain.setTargetAtTime(depth8D * 0.88, now, 0.08);
    this.lfo8D?.frequency.setTargetAtTime(clamp(mode.spatial8DRate || 0.12, 0.04, 0.6), now, 0.08);

    // Reverb IR & Mix
    if (this.convolver && mode.reverbSize !== this.currentReverbSize) {
      this.currentReverbSize = mode.reverbSize;
      this.convolver.buffer = this.getImpulseResponse(mode.reverbSize);
    }
    const wet = active ? clamp(mode.reverbMix, 0, 0.85) : 0;
    this.wetGain?.gain.setTargetAtTime(wet, now, 0.05);
    this.dryGain?.gain.setTargetAtTime(1 - wet * 0.35, now, 0.05);

    this.updateVinylState(!this.audio.paused);
  }

  private checkBoundaries(nowMs: number): void {
    if (this.audio.paused && !this.isFadingLoop) return;
    const cur = this.audio.currentTime || 0;

    if (this.loopConfig.enabled && this.loopConfig.end > this.loopConfig.start + 0.15) {
      const fadeSec = (this.loopConfig.seamlessCrossfadeMs || 0) / 1000;
      const lead = Math.min(Math.max(fadeSec * 0.5, 0.03) * Math.max(1, this.playbackRate), 0.22);
      const triggerPoint = Math.max(this.loopConfig.start + 0.05, this.loopConfig.end - lead);

      if (cur >= triggerPoint && nowMs - this.lastLoopWrapAt > 180) {
        this.handleLoopBoundary(nowMs, fadeSec, false);
      }
    } else if (this.ghostBounds && cur >= this.ghostBounds.end - 0.04 * Math.max(1, this.playbackRate)) {
      // Playing a Ghost Clip without A-B loop override -> seamlessly advance to next item
      this.ghostBounds = null;
      this.callbacks?.onTrackEnded();
    }
  }

  private startMonitor(): void {
    if (this.bgTimerId === null) {
      this.bgTimerId = setInterval(() => {
        if (this.audio.paused && !this.isFadingLoop) {
          this.stopMonitor();
          return;
        }
        if (this.ctx?.state === 'suspended' && !this.audio.paused) {
          void this.ctx.resume();
        }
        this.checkBoundaries(performance.now());
      }, 90);
    }

    if (this.rafId !== null) return;
    const tick = (nowMs: number) => {
      if (this.audio.paused && !this.isFadingLoop) {
        this.rafId = null;
        return;
      }

      const cur = this.audio.currentTime || 0;
      const dur = this.audio.duration || 0;

      // Throttle React store updates to ~25Hz while keeping loop checks at full 60fps
      if (nowMs - this.lastUiEmit >= 40) {
        this.lastUiEmit = nowMs;
        this.callbacks?.onTimeUpdate(cur, dur);
      }

      this.checkBoundaries(nowMs);
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private stopMonitor(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.bgTimerId !== null) {
      clearInterval(this.bgTimerId);
      this.bgTimerId = null;
    }
  }

  private handleLoopBoundary(nowMs: number, fadeSec: number, resumeAfterWrap: boolean): void {
    // Timer expiry check
    if (
      this.loopConfig.mode === 'timer' &&
      this.loopConfig.timerEndsAt &&
      Date.now() >= this.loopConfig.timerEndsAt
    ) {
      this.loopConfig.enabled = false;
      this.callbacks?.onLoopCompleted('timer');
      if (resumeAfterWrap) {
        this.callbacks?.onTrackEnded();
      }
      return;
    }

    // Count expiry check
    const nextCount = this.loopConfig.currentCount + 1;
    if (this.loopConfig.mode === 'count' && nextCount >= this.loopConfig.targetCount) {
      this.loopConfig.enabled = false;
      this.loopConfig.currentCount = nextCount;
      this.callbacks?.onLoopCompleted('count');
      if (resumeAfterWrap) {
        this.callbacks?.onTrackEnded();
      }
      return;
    }

    this.lastLoopWrapAt = nowMs;
    this.loopConfig.currentCount = nextCount;

    // Ramp Mode: step speed smoothly toward targetSpeed
    let updatedSpeed: number | undefined;
    if (this.rampConfig.enabled && Math.abs(this.playbackRate - this.rampConfig.targetSpeed) > 0.005) {
      const dir = this.rampConfig.targetSpeed > this.playbackRate ? 1 : -1;
      const step = Math.max(0.01, Math.abs(this.rampConfig.stepPerLoop)) * dir;
      const candidate = Number((this.playbackRate + step).toFixed(2));
      const clamped =
        dir > 0
          ? Math.min(candidate, this.rampConfig.targetSpeed)
          : Math.max(candidate, this.rampConfig.targetSpeed);
      this.setPlaybackSpeed(clamped, this.preservesPitch);
      updatedSpeed = clamped;
    }

    // Seamless micro-crossfade wrap (zero digital click)
    if (fadeSec > 0.008 && this.ctx && this.loopGain && !document.hidden && !resumeAfterWrap) {
      this.cancelPendingLoopFade();
      this.isFadingLoop = true;
      const halfFade = Math.min(fadeSec * 0.5, 0.075);
      const t0 = this.ctx.currentTime;
      this.loopGain.gain.cancelScheduledValues(t0);
      this.loopGain.gain.setValueAtTime(Math.max(0.001, this.loopGain.gain.value), t0);
      this.loopGain.gain.linearRampToValueAtTime(0.001, t0 + halfFade);

      const expectedLoopStart = this.loopConfig.start;
      this.loopFadeTimer = setTimeout(() => {
        this.loopFadeTimer = null;
        if (this.loopConfig.enabled) {
          this.audio.currentTime = expectedLoopStart;
        }
        if (this.ctx && this.loopGain) {
          const t1 = this.ctx.currentTime;
          this.loopGain.gain.cancelScheduledValues(t1);
          this.loopGain.gain.setValueAtTime(0.001, t1);
          this.loopGain.gain.linearRampToValueAtTime(1.0, t1 + halfFade);
        }
        this.isFadingLoop = false;
      }, Math.round(halfFade * 1000));
    } else {
      this.audio.currentTime = this.loopConfig.start;
      if (resumeAfterWrap) {
        void this.play();
      }
    }

    this.callbacks?.onLoopWrapped(nextCount, updatedSpeed);
  }

  public getMeters(): MeterSnapshot {
    if (!this.analyserL || !this.analyserR || this.audio.paused) {
      return { leftPeak: 0, rightPeak: 0, leftRms: 0, rightRms: 0, clipping: false };
    }
    this.analyserL.getFloatTimeDomainData(this.timeBufL);
    this.analyserR.getFloatTimeDomainData(this.timeBufR);

    let peakL = 0;
    let sumL = 0;
    let peakR = 0;
    let sumR = 0;
    for (let i = 0; i < this.timeBufL.length; i++) {
      const aL = Math.abs(this.timeBufL[i]);
      const aR = Math.abs(this.timeBufR[i]);
      if (aL > peakL) peakL = aL;
      if (aR > peakR) peakR = aR;
      sumL += aL * aL;
      sumR += aR * aR;
    }
    const rmsL = Math.sqrt(sumL / this.timeBufL.length);
    const rmsR = Math.sqrt(sumR / this.timeBufR.length);
    return {
      leftPeak: clamp(peakL, 0, 1),
      rightPeak: clamp(peakR, 0, 1),
      leftRms: clamp(rmsL * 1.35, 0, 1),
      rightRms: clamp(rmsR * 1.35, 0, 1),
      clipping: peakL > 0.96 || peakR > 0.96,
    };
  }

  public getFrequencyData(): Uint8Array {
    if (!this.fftAnalyser || this.audio.paused) {
      this.fftBuf.fill(0);
      return this.fftBuf;
    }
    this.fftAnalyser.getByteFrequencyData(this.fftBuf);
    return this.fftBuf;
  }

  public getTimeDomainData(): Uint8Array {
    if (!this.fftAnalyser || this.audio.paused) {
      this.waveBuf.fill(128);
      return this.waveBuf;
    }
    this.fftAnalyser.getByteTimeDomainData(this.waveBuf);
    return this.waveBuf;
  }
}

export const audioEngine = new StudioAudioEngine();
