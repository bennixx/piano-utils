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

export type ToWorker = WorkerInit | WorkerConfig | RecordStart | RecordStop;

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

export type FromWorker = PitchMessage | ReadyMessage | RecordingMessage;
