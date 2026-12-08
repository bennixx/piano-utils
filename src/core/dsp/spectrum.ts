/**
 * Magnitude spectrum (Hann window, zero padding) with peak picking at sub-bin precision, and the
 * partial model of a piano string.
 *
 * Piano strings are stiff, so their partials are not exact multiples of the fundamental:
 *   f_n = n · f0 · √(1 + B·n²)
 * with the inharmonicity coefficient B (about 1e-4 in the bass up to 1e-2 in the high treble).
 */
import { FFT, nextPow2 } from './fft';

export interface Peak {
  freq: number;
  /** linear amplitude (a sine of amplitude A gives about A) */
  mag: number;
}

export class Spectrum {
  readonly size: number;
  readonly sampleRate: number;
  readonly mag: Float64Array;
  private readonly fft: FFT;
  private readonly re: Float64Array;
  private readonly im: Float64Array;
  private window = new Float64Array(0);
  private windowSum = 1;

  /** `size` is the FFT length; frames may be shorter (zero padding refines the bin spacing). */
  constructor(sampleRate: number, size: number) {
    this.size = nextPow2(size);
    this.sampleRate = sampleRate;
    this.fft = new FFT(this.size);
    this.re = new Float64Array(this.size);
    this.im = new Float64Array(this.size);
    this.mag = new Float64Array(this.size / 2 + 1);
  }

  get binHz(): number {
    return this.sampleRate / this.size;
  }

  compute(frame: ArrayLike<number>): Float64Array {
    const n = Math.min(frame.length, this.size);
    if (this.window.length !== n) {
      this.window = new Float64Array(n);
      let sum = 0;
      for (let i = 0; i < n; i++) {
        this.window[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1));
        sum += this.window[i];
      }
      this.windowSum = sum;
    }
    let mean = 0;
    for (let i = 0; i < n; i++) mean += frame[i];
    mean /= n;
    const { re, im, mag } = this;
    re.fill(0);
    im.fill(0);
    for (let i = 0; i < n; i++) re[i] = (frame[i] - mean) * this.window[i];
    this.fft.transform(re, im);
    const scale = 2 / this.windowSum;
    for (let k = 0; k < mag.length; k++) mag[k] = Math.hypot(re[k], im[k]) * scale;
    return mag;
  }

  /** Local maxima between the frequencies whose amplitude exceeds `floor`, refined on the log scale. */
  peaks(minFreq: number, maxFreq: number, floor: number): Peak[] {
    const { mag } = this;
    const lo = Math.max(1, Math.floor(minFreq / this.binHz));
    const hi = Math.min(mag.length - 2, Math.ceil(maxFreq / this.binHz));
    const out: Peak[] = [];
    for (let k = lo; k <= hi; k++) {
      const b = mag[k];
      if (b < floor || b < mag[k - 1] || b <= mag[k + 1]) continue;
      const [pos, val] = interpolateLog(mag[k - 1], b, mag[k + 1]);
      out.push({ freq: (k + pos) * this.binHz, mag: val });
    }
    return out;
  }
}

/** Parabolic interpolation of the log magnitude (very accurate for a Hann window). */
function interpolateLog(a: number, b: number, c: number): [number, number] {
  const la = Math.log(a + 1e-20);
  const lb = Math.log(b + 1e-20);
  const lc = Math.log(c + 1e-20);
  const denom = la - 2 * lb + lc;
  if (denom >= 0) return [0, b];
  const p = (0.5 * (la - lc)) / denom;
  return [p, Math.exp(lb - 0.25 * (la - lc) * p)];
}

export const partialFreq = (f0: number, n: number, B: number) => n * f0 * Math.sqrt(1 + B * n * n);

export interface PartialFit {
  f0: number;
  B: number;
  /** partials that were found: number, measured frequency, amplitude */
  partials: { n: number; freq: number; mag: number }[];
}

/**
 * Find the partials of a string with roughly known fundamental among spectral peaks and fit f0 and B.
 * The fit is grown step by step (first few partials, then more), because a wrong B shifts high
 * partials far from their predicted place.
 */
export function fitPartials(
  peaks: Peak[],
  f0Guess: number,
  opts: { maxPartials?: number; maxFreq?: number; B?: number; tolerance?: number } = {},
): PartialFit | null {
  const maxPartials = opts.maxPartials ?? 40;
  const maxFreq = opts.maxFreq ?? 8000;
  const tolerance = opts.tolerance ?? 0.03; // relative, about half a semitone
  let f0 = f0Guess;
  let B = opts.B ?? 0;
  let found: PartialFit['partials'] = [];
  for (const limit of [4, 8, 16, maxPartials]) {
    found = [];
    for (let n = 1; n <= limit; n++) {
      const want = partialFreq(f0, n, B);
      if (want > maxFreq) break;
      // strongest peak within the tolerance, narrower for higher partials once B is known
      const tol = want * (limit > 4 ? tolerance / 2 : tolerance);
      let best: Peak | null = null;
      for (const p of peaks) if (Math.abs(p.freq - want) <= tol && (!best || p.mag > best.mag)) best = p;
      if (best) found.push({ n, freq: best.freq, mag: best.mag });
    }
    if (found.length < 2) {
      if (!found.length) return null;
      const { n, freq } = found[0];
      return { f0: freq / (n * Math.sqrt(1 + B * n * n)), B, partials: found };
    }
    // weighted least squares: (f_n / n)² = f0² + f0²·B·n²
    let sw = 0;
    let sx = 0;
    let sy = 0;
    let sxx = 0;
    let sxy = 0;
    for (const p of found) {
      const w = Math.sqrt(p.mag);
      const x = p.n * p.n;
      const y = (p.freq / p.n) ** 2;
      sw += w;
      sx += w * x;
      sy += w * y;
      sxx += w * x * x;
      sxy += w * x * y;
    }
    const det = sw * sxx - sx * sx;
    if (det <= 0) {
      f0 = Math.sqrt(sy / sw);
      continue;
    }
    const slope = (sw * sxy - sx * sy) / det;
    const icept = (sy * sxx - sx * sxy) / det;
    if (icept <= 0) break;
    f0 = Math.sqrt(icept);
    B = Math.max(0, slope / icept);
  }
  return { f0, B, partials: found };
}
