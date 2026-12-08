/**
 * Pitch measurement for the tuner from the partials of the string.
 *
 * The periodicity of a piano tone (what the McLeod method measures) lies above its first partial,
 * because piano strings are inharmonic. Measured on an upright: 3–4 cents in the middle, 13–16
 * cents in the bass, where the fundamental is very weak; A0 could not be measured at all. Instead:
 *  1. find the key with the polyphonic detector (strongest activation – this works for A0 too),
 *  2. fit the key's partials f_n = n·f0·√(1 + B·n²) in a high-resolution spectrum,
 *  3. report the frequency of partial 1, f0·√(1 + B), which tuners and tuning curves refer to.
 */
import { inharmonicity, PolyDetector } from '../dsp/poly';
import { fitPartials, partialFreq, Spectrum } from '../dsp/spectrum';
import { midiToFreq } from '../theory/notes';
import { stretchCents } from './reference';

export interface TuneReading {
  /** the key that was measured */
  midi: number;
  /** frequency of partial 1 in Hz */
  freq: number;
  /** inharmonicity coefficient of the string */
  B: number;
  /** number of partials used */
  partials: number;
  /** share of this key in the detector's total activation (0–1): low when several keys sound */
  clarity: number;
  rms: number;
}

/** below this fundamental the long analysis window is used (partials lie close together) */
const LONG_BELOW_HZ = 150;

export class TuneAnalyzer {
  readonly poly: PolyDetector;
  readonly sampleRate: number;
  /** samples the caller must provide to measure() */
  readonly frameSize: number;
  private readonly shortSpec: Spectrum;
  private readonly longSpec: Spectrum;

  constructor(sampleRate: number, poly: PolyDetector) {
    this.sampleRate = sampleRate;
    this.poly = poly;
    const short = poly.opts.frameSize;
    this.frameSize = short * 2;
    this.shortSpec = new Spectrum(sampleRate, short * 4);
    this.longSpec = new Spectrum(sampleRate, this.frameSize * 4);
  }

  /**
   * Measure the newest `frameSize` samples. `activations` (from poly.detect on the newest
   * poly.opts.frameSize samples) is computed here when not given. With `target` the target key is
   * measured whenever it sounds clearly, otherwise the strongest key.
   */
  measure(frame: ArrayLike<number>, opts: { activations?: ArrayLike<number>; rms?: number; target?: number | null } = {}): TuneReading | null {
    const short = this.poly.opts.frameSize;
    const recent = sliceEnd(frame, short);
    let { activations, rms } = opts;
    if (!activations || rms === undefined) {
      const r = this.poly.detect(recent);
      activations = r.activations;
      rms = r.rms;
    }
    if (rms < this.poly.opts.minRms) return null;

    const keys = this.poly.keys;
    let best = -1;
    let sum = 0;
    for (let i = 0; i < activations.length; i++) {
      sum += activations[i];
      if (best < 0 || activations[i] > activations[best]) best = i;
    }
    if (best < 0 || activations[best] <= 0) return null;
    // the detector sometimes prefers an octave above the played key (its 2nd partial is strong)
    while (best >= 12 && activations[best - 12] >= 0.25 * activations[best]) best -= 12;
    const target = opts.target ?? null;
    const ti = target === null ? -1 : keys.indexOf(target);
    if (ti >= 0 && activations[ti] >= 0.3 * activations[best]) best = ti;
    const midi = keys[best];

    const a4 = this.poly.opts.a4;
    const guess = midiToFreq(midi, a4) * Math.pow(2, stretchCents(midi, 'normal') / 1200);
    const long = guess < LONG_BELOW_HZ;
    const spec = long ? this.longSpec : this.shortSpec;
    const mag = spec.compute(long ? frame : recent);
    let max = 0;
    for (let k = 1; k < mag.length; k++) if (mag[k] > max) max = mag[k];
    const maxFreq = Math.min(8000, this.sampleRate / 2 - 500);
    const peaks = spec.peaks(guess * 0.8, maxFreq, max * 2e-3);
    const fit = fitPartials(peaks, guess, { maxFreq, B: inharmonicity(midi) });
    if (!fit) return null;
    const freq = partialFreq(fit.f0, 1, fit.B);
    // a fit that wandered off to a neighbouring key is no measurement of this one
    if (Math.abs(1200 * Math.log2(freq / midiToFreq(midi, a4))) > 60) return null;
    return { midi, freq, B: fit.B, partials: fit.partials.length, clarity: sum > 0 ? activations[best] / sum : 0, rms };
  }
}

function sliceEnd(frame: ArrayLike<number>, n: number): ArrayLike<number> {
  if (frame.length <= n) return frame;
  if ('subarray' in frame) return (frame as Float64Array).subarray(frame.length - n);
  return Array.prototype.slice.call(frame, frame.length - n) as number[];
}
