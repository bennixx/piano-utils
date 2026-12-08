/**
 * Analysis worker: keeps a ring buffer of the microphone signal and runs pitch detection every hop.
 * Also records raw audio on request (test recordings). Later phases add polyphonic analysis here.
 */
import { PitchDetector } from '../dsp/pitch';
import { PolyDetector } from '../dsp/poly';
import { TuneAnalyzer } from '../tuning/measure';
import type { FromWorker, ToWorker } from './messages';

const post = (msg: FromWorker) => (self as unknown as Worker).postMessage(msg);

let detector: PitchDetector | null = null;
let ring = new Float32Array(0);
let writePos = 0;
let sinceLast = 0;
let hop = 1024;
let frameBuf = new Float64Array(0);
let rate = 48000;

// polyphonic analysis and tuner measurement (only while someone needs them)
let poly: PolyDetector | null = null;
let tuner: TuneAnalyzer | null = null;
let wantPoly = false;
let wantTune = false;
let tuneTarget: number | null = null;
let heavyBuf = new Float64Array(0);
let heavyBlocks = 0;

// recording
let rec: Float32Array[] | null = null;
let recLength = 0;
let recMax = 0;

/** the newest n samples of the ring buffer, in order */
function latest(n: number): Float32Array {
  const len = ring.length;
  n = Math.min(n, len);
  const out = new Float32Array(n);
  let start = writePos - n;
  if (start < 0) start += len;
  for (let i = 0; i < n; i++) out[i] = ring[(start + i) % len];
  return out;
}

function finishRecording() {
  if (!rec) return;
  const samples = new Float32Array(recLength);
  let o = 0;
  for (const part of rec) {
    samples.set(part, o);
    o += part.length;
  }
  rec = null;
  recLength = 0;
  (self as unknown as Worker).postMessage({ type: 'recording', samples, sampleRate: rate } satisfies FromWorker, [samples.buffer]);
}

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

function analyseHeavy() {
  if (!poly) return;
  const n = tuner ? tuner.frameSize : poly.opts.frameSize;
  if (heavyBuf.length !== n) heavyBuf = new Float64Array(n);
  const len = ring.length;
  let start = writePos - n;
  if (start < 0) start += len;
  for (let i = 0; i < n; i++) heavyBuf[i] = ring[(start + i) % len];
  const r = poly.detect(heavyBuf.subarray(n - poly.opts.frameSize));
  const time = performance.now();
  if (wantPoly) {
    let max = 0;
    for (let i = 0; i < r.activations.length; i++) max = Math.max(max, r.activations[i]);
    const activations = new Float32Array(r.activations.length);
    if (max > 0) for (let i = 0; i < activations.length; i++) activations[i] = r.activations[i] / max;
    const msg: FromWorker = { type: 'poly', notes: r.notes, activations, rms: r.rms, time };
    (self as unknown as Worker).postMessage(msg, [activations.buffer]);
  }
  if (tuner) {
    const m = tuner.measure(heavyBuf, { activations: r.activations, rms: r.rms, target: tuneTarget });
    post(
      m
        ? { type: 'tune', ...m, time }
        : { type: 'tune', midi: -1, freq: 0, B: 0, partials: 0, clarity: 0, rms: r.rms, time },
    );
  }
}

function configureHeavy(a4: number) {
  if (!wantPoly && !wantTune) {
    poly = null;
    tuner = null;
    return;
  }
  if (!poly || poly.opts.a4 !== a4) {
    poly = new PolyDetector(rate, { a4 });
    tuner = null;
  }
  if (wantTune && !tuner) tuner = new TuneAnalyzer(rate, poly);
  if (!wantTune) tuner = null;
}

function onBlock(block: Float32Array) {
  const len = ring.length;
  for (let i = 0; i < block.length; i++) {
    ring[writePos] = block[i];
    writePos = (writePos + 1) % len;
  }
  if (rec) {
    rec.push(block);
    recLength += block.length;
    if (recLength >= recMax) finishRecording();
  }
  sinceLast += block.length;
  if (sinceLast >= hop) {
    sinceLast = 0;
    analyse();
    // the polyphonic analysis and the tuner measurement are heavier: every second hop (~43 ms)
    if (poly && ++heavyBlocks >= 2) {
      heavyBlocks = 0;
      analyseHeavy();
    }
  }
}

self.onmessage = (e: MessageEvent<ToWorker>) => {
  const msg = e.data;
  if (msg.type === 'init') {
    const frameSize = PitchDetector.frameSizeFor(msg.sampleRate);
    detector = new PitchDetector(msg.sampleRate, frameSize);
    rate = msg.sampleRate;
    // long enough for the analysis frame and for half a second of recording pre-roll
    ring = new Float32Array(Math.max(16384, frameSize * 2, Math.ceil(msg.sampleRate * 0.5)));
    frameBuf = new Float64Array(frameSize);
    writePos = 0;
    hop = Math.round(msg.sampleRate * 0.02); // ~50 analyses per second
    msg.port.onmessage = (ev: MessageEvent<Float32Array>) => onBlock(ev.data);
    post({ type: 'ready', frameSize, hop });
  } else if (msg.type === 'config') {
    if (msg.hop) hop = msg.hop;
  } else if (msg.type === 'record-start') {
    const pre = latest(Math.round(msg.preRoll * rate));
    rec = [pre];
    recLength = pre.length;
    recMax = Math.round(msg.maxSeconds * rate) + pre.length;
  } else if (msg.type === 'record-stop') {
    finishRecording();
  } else if (msg.type === 'analysis') {
    wantPoly = msg.poly;
    wantTune = msg.tune;
    tuneTarget = msg.target;
    configureHeavy(msg.a4);
  }
};
