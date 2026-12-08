/**
 * Analysis worker: keeps a ring buffer of the microphone signal and runs pitch detection every hop.
 * Later phases add polyphonic analysis here.
 */
import { PitchDetector } from '../dsp/pitch';
import type { FromWorker, ToWorker } from './messages';

const post = (msg: FromWorker) => (self as unknown as Worker).postMessage(msg);

let detector: PitchDetector | null = null;
let ring = new Float32Array(0);
let writePos = 0;
let sinceLast = 0;
let hop = 1024;
let frameBuf = new Float64Array(0);

function analyse() {
  if (!detector) return;
  const n = detector.frameSize;
  const len = ring.length;
  // copy the newest n samples in order
  let start = writePos - n;
  if (start < 0) start += len;
  for (let i = 0; i < n; i++) frameBuf[i] = ring[(start + i) % len];
  const r = detector.detect(frameBuf);
  post({ type: 'pitch', freq: r.freq, clarity: r.clarity, rms: r.rms, time: performance.now() });
}

function onBlock(block: Float32Array) {
  const len = ring.length;
  for (let i = 0; i < block.length; i++) {
    ring[writePos] = block[i];
    writePos = (writePos + 1) % len;
  }
  sinceLast += block.length;
  if (sinceLast >= hop) {
    sinceLast = 0;
    analyse();
  }
}

self.onmessage = (e: MessageEvent<ToWorker>) => {
  const msg = e.data;
  if (msg.type === 'init') {
    const frameSize = PitchDetector.frameSizeFor(msg.sampleRate);
    detector = new PitchDetector(msg.sampleRate, frameSize);
    ring = new Float32Array(frameSize * 2);
    frameBuf = new Float64Array(frameSize);
    writePos = 0;
    hop = Math.round(msg.sampleRate * 0.02); // ~50 analyses per second
    msg.port.onmessage = (ev: MessageEvent<Float32Array>) => onBlock(ev.data);
    post({ type: 'ready', frameSize, hop });
  } else if (msg.type === 'config') {
    if (msg.hop) hop = msg.hop;
  }
};
