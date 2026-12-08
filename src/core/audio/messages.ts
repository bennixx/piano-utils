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

export type ToWorker = WorkerInit | WorkerConfig;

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

export type FromWorker = PitchMessage | ReadyMessage;
