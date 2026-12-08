/** Messages between the main thread and the analysis worker. */

export interface WorkerInit {
  type: 'init';
  sampleRate: number;
  /** receives Float32Array blocks from the capture worklet */
  port: MessagePort;
}

export interface WorkerConfig {
  type: 'config';
  /** analysis interval in samples */
  hop?: number;
}

export interface RecordStart {
  type: 'record-start';
  /** seconds of audio before the start to include (so the attack isn't lost) */
  preRoll: number;
  /** stop automatically after this many seconds */
  maxSeconds: number;
}

export interface RecordStop {
  type: 'record-stop';
}

/** turn the polyphonic analysis on or off */
export interface PolyConfig {
  type: 'poly';
  enabled: boolean;
  a4: number;
}

export type ToWorker = WorkerInit | WorkerConfig | RecordStart | RecordStop | PolyConfig;

export interface PitchMessage {
  type: 'pitch';
  freq: number;
  clarity: number;
  rms: number;
  /** analysis time in ms (performance.now() in the worker) */
  time: number;
}

export interface ReadyMessage {
  type: 'ready';
  frameSize: number;
  hop: number;
}

export interface RecordingMessage {
  type: 'recording';
  samples: Float32Array;
  sampleRate: number;
}

export interface PolyMessage {
  type: 'poly';
  /** keys heard in this frame with their share of the strongest one (0–1) */
  notes: { midi: number; strength: number }[];
  /** activation of every key A0 … C8 (88 values) relative to the strongest */
  activations: Float32Array;
  rms: number;
  time: number;
}

export type FromWorker = PitchMessage | ReadyMessage | RecordingMessage | PolyMessage;
