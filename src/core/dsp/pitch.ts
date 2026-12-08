/**
 * Monophonic pitch detection with the McLeod Pitch Method (normalised square difference function).
 * The autocorrelation is computed via FFT, so a frame costs O(N log N).
 *
 * Reference: P. McLeod, G. Wyvill – "A smarter way to find pitch" (2005).
 */
import { FFT, nextPow2 } from './fft';

export interface PitchResult {
  /** Hz, 0 when nothing was found */
  freq: number;
  /** 0–1, how periodic the signal is (≥ 0.9 = clean tone) */
  clarity: number;
  /** signal level (root mean square) */
  rms: number;
}

export interface PitchDetectorOptions {
  minFreq?: number;
  maxFreq?: number;
  /** MPM key-maximum threshold (0.8–0.97) */
  threshold?: number;
  /** frames below this RMS are treated as silence */
  minRms?: number;
}

export class PitchDetector {
  readonly sampleRate: number;
  readonly frameSize: number;
  private readonly fft: FFT;
  private readonly re: Float64Array;
  private readonly im: Float64Array;
  private readonly nsdf: Float64Array;
  private readonly x: Float64Array;
  private readonly opts: Required<PitchDetectorOptions>;

  constructor(sampleRate: number, frameSize: number, options: PitchDetectorOptions = {}) {
    this.sampleRate = sampleRate;
    this.frameSize = frameSize;
    this.opts = { minFreq: 25, maxFreq: 4500, threshold: 0.9, minRms: 0.0001, ...options };
    const fftSize = nextPow2(frameSize * 2);
    this.fft = new FFT(fftSize);
    this.re = new Float64Array(fftSize);
    this.im = new Float64Array(fftSize);
    this.nsdf = new Float64Array(frameSize);
    this.x = new Float64Array(frameSize);
  }

  /** Recommended frame size for a sample rate (~85 ms, enough for A0 = 27.5 Hz). */
  static frameSizeFor(sampleRate: number): number {
    return nextPow2(sampleRate * 0.08);
  }

  detect(frame: ArrayLike<number>): PitchResult {
    const n = this.frameSize;
    const { x, re, im, nsdf } = this;
    // copy, remove DC, measure level
    let mean = 0;
    for (let i = 0; i < n; i++) mean += frame[i];
    mean /= n;
    let energy = 0;
    for (let i = 0; i < n; i++) {
      const v = frame[i] - mean;
      x[i] = v;
      energy += v * v;
    }
    const rms = Math.sqrt(energy / n);
    if (rms < this.opts.minRms) return { freq: 0, clarity: 0, rms };

    // autocorrelation r(τ) via FFT
    re.fill(0);
    im.fill(0);
    re.set(x);
    this.fft.transform(re, im);
    for (let i = 0; i < re.length; i++) {
      re[i] = re[i] * re[i] + im[i] * im[i];
      im[i] = 0;
    }
    this.fft.transform(re, im, true);
    const scale = 1 / re.length;

    // NSDF n(τ) = 2 r(τ) / m(τ), m(τ) = Σ x_j² + x_{j+τ}²
    const maxLag = Math.min(Math.floor(this.sampleRate / this.opts.minFreq) + 2, n - 1);
    let m = 2 * energy;
    for (let tau = 0; tau <= maxLag; tau++) {
      if (tau > 0) m -= x[tau - 1] * x[tau - 1] + x[n - tau] * x[n - tau];
      nsdf[tau] = m > 1e-12 ? (2 * re[tau] * scale) / m : 0;
    }

    // key maxima: highest point of each positive lobe after the first zero crossing
    const minLag = Math.max(2, Math.floor(this.sampleRate / this.opts.maxFreq));
    const peaks: number[] = [];
    let tau = 1;
    while (tau < maxLag && nsdf[tau] > 0) tau++; // leave the lobe around τ = 0
    let best = -1;
    let inLobe = false;
    for (; tau < maxLag; tau++) {
      if (nsdf[tau] > 0) {
        inLobe = true;
        if (best < 0 || nsdf[tau] > nsdf[best]) best = tau;
      } else if (inLobe) {
        if (best >= minLag) peaks.push(best);
        inLobe = false;
        best = -1;
      }
    }
    if (inLobe && best >= minLag && best < maxLag - 1) peaks.push(best);
    if (peaks.length === 0) return { freq: 0, clarity: 0, rms };

    // compare interpolated peak heights: for short periods the sampled maximum can be far below the true one
    const interp = peaks.map((p) => this.interpolate(p));
    let highest = 0;
    for (const [, v] of interp) highest = Math.max(highest, v);
    const idx = interp.findIndex(([, v]) => v >= this.opts.threshold * highest);
    let [period, clarity] = interp[idx];

    // Refine using multiples of the period: the interpolation error stays about the same in samples,
    // so measuring k periods and dividing by k improves precision. Doubling keeps each guess close.
    const limit = n * 0.5;
    for (let k = 2; period * k < limit && period * k < maxLag - 2; k *= 2) {
      const center = Math.round(period * k);
      let p = center;
      for (let t = center - 2; t <= center + 2; t++) if (nsdf[t] > nsdf[p]) p = t;
      const [pos, val] = this.interpolate(p);
      if (val < 0.7 * clarity) break;
      const refined = pos / k;
      if (Math.abs(refined - period) > period * 0.02) break;
      period = refined;
    }

    return { freq: this.sampleRate / period, clarity: Math.min(1, clarity), rms };
  }

  /** Parabolic interpolation around index i → [position, value]. */
  private interpolate(i: number): [number, number] {
    const a = this.nsdf[i - 1];
    const b = this.nsdf[i];
    const c = this.nsdf[i + 1];
    const denom = a - 2 * b + c;
    if (denom === 0) return [i, b];
    const delta = (0.5 * (a - c)) / denom;
    return [i + delta, b - 0.25 * (a - c) * delta];
  }
}
