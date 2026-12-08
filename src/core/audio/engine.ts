/**
 * AudioEngine: owns the AudioContext and the microphone pipeline
 *   Mikrofon → AudioWorklet (capture) → MessageChannel → Analyse-Worker → Listener
 *
 * Must be started from a user gesture (tap), otherwise browsers keep the AudioContext suspended.
 */
import captureWorkletUrl from './capture.worklet.ts?worker&url';
import type { FromWorker, PitchMessage, PolyMessage, ToWorker, TuneMessage } from './messages';

export interface Recording {
  samples: Float32Array;
  sampleRate: number;
}

export type PitchListener = (p: PitchMessage) => void;
export type PolyListener = (p: PolyMessage) => void;
export type TuneListener = (t: TuneMessage) => void;
export type MicState = 'off' | 'starting' | 'on' | 'denied' | 'error';

export class AudioEngine {
  ctx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private node: AudioWorkletNode | null = null;
  private sink: GainNode | null = null;
  private worker: Worker | null = null;
  private wakeLock: WakeLockSentinel | null = null;
  private pitchListeners = new Set<PitchListener>();
  private polyListeners = new Set<PolyListener>();
  private tuneListeners = new Set<TuneListener>();
  private polyUsers = 0;
  private tuneUsers = 0;
  private analysisA4 = 440;
  private tuneTarget: number | null = null;
  private stateListeners = new Set<(s: MicState, error?: string) => void>();
  private pendingRecording: { resolve: (r: Recording) => void; reject: (e: Error) => void } | null = null;
  state: MicState = 'off';

  /** Create/resume the AudioContext (also needed for sound output). Call from a user gesture. */
  async ensureContext(): Promise<AudioContext> {
    if (!this.ctx) this.ctx = new AudioContext({ latencyHint: 'interactive' });
    if (this.ctx.state === 'suspended') await this.ctx.resume();
    return this.ctx;
  }

  async startMic(): Promise<void> {
    if (this.state === 'on' || this.state === 'starting') return;
    this.setState('starting');
    try {
      const ctx = await this.ensureContext();
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          // processing meant for speech distorts the piano signal
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
          channelCount: 1,
        },
      });
      await ctx.audioWorklet.addModule(captureWorkletUrl);
      this.source = ctx.createMediaStreamSource(this.stream);
      this.node = new AudioWorkletNode(ctx, 'capture-processor', { numberOfInputs: 1, numberOfOutputs: 1 });
      // keep the node pulled by the graph, but silent
      this.sink = ctx.createGain();
      this.sink.gain.value = 0;
      this.source.connect(this.node).connect(this.sink).connect(ctx.destination);

      this.worker = new Worker(new URL('./analysis.worker.ts', import.meta.url), { type: 'module' });
      this.worker.onmessage = (e: MessageEvent<FromWorker>) => {
        if (e.data.type === 'pitch') for (const l of this.pitchListeners) l(e.data);
        else if (e.data.type === 'poly') for (const l of this.polyListeners) l(e.data);
        else if (e.data.type === 'tune') for (const l of this.tuneListeners) l(e.data);
        else if (e.data.type === 'recording') {
          this.pendingRecording?.resolve({ samples: e.data.samples, sampleRate: e.data.sampleRate });
          this.pendingRecording = null;
        }
      };
      const channel = new MessageChannel();
      this.node.port.postMessage({ type: 'connect', port: channel.port1 }, [channel.port1]);
      const init: ToWorker = { type: 'init', sampleRate: ctx.sampleRate, port: channel.port2 };
      this.worker.postMessage(init, [channel.port2]);
      this.sendAnalysis();

      await this.requestWakeLock();
      this.setState('on');
    } catch (err) {
      this.teardown();
      const e = err as DOMException;
      if (e?.name === 'NotAllowedError' || e?.name === 'SecurityError') this.setState('denied', e.message);
      else this.setState('error', e?.message ?? String(err));
    }
  }

  /**
   * Record the raw microphone signal (microphone must be on). Resolves after `seconds`
   * or when stopRecording() is called. Includes `preRoll` seconds from before the call.
   */
  record(seconds: number, preRoll = 0.3): Promise<Recording> {
    if (!this.worker || this.state !== 'on') return Promise.reject(new Error('Mikrofon ist aus.'));
    if (this.pendingRecording) return Promise.reject(new Error('Es läuft bereits eine Aufnahme.'));
    return new Promise((resolve, reject) => {
      this.pendingRecording = { resolve, reject };
      const msg: ToWorker = { type: 'record-start', preRoll, maxSeconds: seconds };
      this.worker!.postMessage(msg);
    });
  }

  stopRecording(): void {
    const msg: ToWorker = { type: 'record-stop' };
    this.worker?.postMessage(msg);
  }

  stopMic(): void {
    this.teardown();
    this.setState('off');
  }

  private teardown() {
    this.pendingRecording?.reject(new Error('Aufnahme abgebrochen: Mikrofon wurde ausgeschaltet.'));
    this.pendingRecording = null;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.source?.disconnect();
    this.node?.disconnect();
    this.sink?.disconnect();
    this.worker?.terminate();
    this.wakeLock?.release().catch(() => {});
    this.stream = null;
    this.source = null;
    this.node = null;
    this.sink = null;
    this.worker = null;
    this.wakeLock = null;
  }

  private async requestWakeLock() {
    try {
      if ('wakeLock' in navigator) this.wakeLock = await navigator.wakeLock.request('screen');
    } catch {
      /* not critical */
    }
  }

  /** Wake locks are released when the page is hidden; call when it becomes visible again. */
  async restoreWakeLock() {
    if (this.state === 'on' && (!this.wakeLock || this.wakeLock.released)) await this.requestWakeLock();
  }

  /**
   * Run the polyphonic analysis while at least one caller needs it (it costs noticeably more CPU
   * than the single-note pitch detection). Returns a function that releases the request.
   */
  usePoly(a4: number): () => void {
    this.polyUsers++;
    this.analysisA4 = a4;
    this.sendAnalysis();
    return this.releaser(() => this.polyUsers--);
  }

  /** Run the tuner measurement (partials) while at least one caller needs it. */
  useTune(a4: number): () => void {
    this.tuneUsers++;
    this.analysisA4 = a4;
    this.sendAnalysis();
    return this.releaser(() => this.tuneUsers--);
  }

  /** Key the tuning check is waiting for (null: measure whatever sounds). */
  setTuneTarget(midi: number | null) {
    if (midi === this.tuneTarget) return;
    this.tuneTarget = midi;
    this.sendAnalysis();
  }

  private releaser(fn: () => void): () => void {
    let released = false;
    return () => {
      if (released) return;
      released = true;
      fn();
      this.sendAnalysis();
    };
  }

  private sendAnalysis() {
    const msg: ToWorker = {
      type: 'analysis',
      poly: this.polyUsers > 0,
      tune: this.tuneUsers > 0,
      a4: this.analysisA4,
      target: this.tuneTarget,
    };
    this.worker?.postMessage(msg);
  }

  onTune(l: TuneListener): () => void {
    this.tuneListeners.add(l);
    return () => this.tuneListeners.delete(l);
  }

  onPoly(l: PolyListener): () => void {
    this.polyListeners.add(l);
    return () => this.polyListeners.delete(l);
  }

  onPitch(l: PitchListener): () => void {
    this.pitchListeners.add(l);
    return () => this.pitchListeners.delete(l);
  }

  onState(l: (s: MicState, error?: string) => void): () => void {
    this.stateListeners.add(l);
    return () => this.stateListeners.delete(l);
  }

  private setState(s: MicState, error?: string) {
    this.state = s;
    for (const l of this.stateListeners) l(s, error);
  }

  /** Short sine/piano-ish reference tone. */
  async playTone(freq: number, duration = 1.2, volume = 0.25): Promise<void> {
    const ctx = await this.ensureContext();
    const t = ctx.currentTime;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(volume, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, t + duration);
    gain.connect(ctx.destination);
    // a few partials for a softer, piano-like timbre
    [1, 2, 3, 4].forEach((k, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      g.gain.value = [1, 0.35, 0.15, 0.08][i];
      osc.frequency.value = freq * k;
      osc.connect(g).connect(gain);
      osc.start(t);
      osc.stop(t + duration);
    });
  }
}

export const audioEngine = new AudioEngine();
