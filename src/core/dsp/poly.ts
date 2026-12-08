/**
 * Polyphonic note detection for the piano: key templates and non-negative least squares.
 *
 * Every piano key has a template: the expected spectrum of the key, built from its partials
 * (positions with stretch and inharmonicity, amplitudes from a measured piano profile). The
 * spectrum of a frame is explained as a non-negative mix of templates; keys with a clear share are
 * reported. Overlapping partials (E3's 2nd partial is E4) are handled by the amplitudes: E4 is only
 * needed when there is more energy at E4 than E3's template explains.
 *
 * Both the frame and the templates are reduced to the same grid: quarter-tone bands, each the
 * maximum of the spectrum in it (robust against small tuning deviations), compressed with a power.
 */
import { stretchCents } from '../tuning/reference';
import { midiToFreq, PIANO_HIGHEST, PIANO_LOWEST } from '../theory/notes';
import { PIANO_PROFILE } from './piano-profile';
import { partialFreq, Spectrum } from './spectrum';

export interface PolyOptions {
  a4: number;
  frameSize: number;
  /** FFT length = frameSize · zeroPad */
  zeroPad: number;
  minFreq: number;
  maxFreq: number;
  /** grid bands per semitone */
  bandsPerSemitone: number;
  /** each band takes the maximum over ± this many cents around its centre */
  poolCents: number;
  /** magnitude compression exponent */
  compress: number;
  /** ignore spectrum parts more than this many dB below the frame's maximum */
  rangeDb: number;
  /** sparsity weight (L1) */
  lambda: number;
  iterations: number;
  /**
   * keys with an activation ≥ this fraction of the strongest are reported. Note: a doubled octave
   * (E3 + E4) shows only a small activation for the upper key, because the lower key's template
   * already explains most of its partials; a lower threshold for that case found more false octaves
   * than real ones on the test recordings.
   */
  relThreshold: number;
  maxPartials: number;
  /** smoothing of the measured partial profile over neighbouring partials (dB average ± n) */
  profileSmooth: number;
  minRms: number;
}

export const DEFAULT_POLY: PolyOptions = {
  a4: 440,
  frameSize: 8192,
  zeroPad: 2,
  minFreq: 25,
  maxFreq: 6000,
  bandsPerSemitone: 4,
  poolCents: 15,
  compress: 0.4,
  rangeDb: 40,
  lambda: 0,
  iterations: 60,
  relThreshold: 0.25,
  maxPartials: 40,
  profileSmooth: 1,
  minRms: 0.0003,
};

export interface DetectedNote {
  midi: number;
  /** activation relative to the strongest key (1 = strongest) */
  strength: number;
}

/** Partial levels in dB for any key, interpolated between the measured keys. */
export function partialProfile(midi: number, count: number, smooth: number): number[] {
  const P = PIANO_PROFILE;
  let i = P.findIndex((p) => p.midi >= midi);
  if (i < 0) i = P.length - 1;
  const hi = P[i];
  const lo = P[Math.max(0, i - (hi.midi > midi ? 1 : 0))];
  const t = hi.midi === lo.midi ? 0 : (midi - lo.midi) / (hi.midi - lo.midi);
  const level = (p: (typeof P)[number], n: number) => {
    // beyond the measured partials: keep falling 3 dB per partial
    if (n < p.db.length) return p.db[n];
    return Math.max(-60, p.db[p.db.length - 1] - 3 * (n - p.db.length + 1));
  };
  const raw = Array.from({ length: count }, (_, n) => level(lo, n) * (1 - t) + level(hi, n) * t);
  if (smooth <= 0) return raw;
  return raw.map((_, n) => {
    let s = 0;
    let c = 0;
    for (let j = Math.max(0, n - smooth); j <= Math.min(count - 1, n + smooth); j++) {
      s += raw[j];
      c++;
    }
    return s / c;
  });
}

export function inharmonicity(midi: number): number {
  const P = PIANO_PROFILE;
  if (midi <= P[0].midi) return P[0].B;
  for (let i = 1; i < P.length; i++) {
    if (midi <= P[i].midi) {
      const t = (midi - P[i - 1].midi) / (P[i].midi - P[i - 1].midi);
      return Math.exp(Math.log(P[i - 1].B) * (1 - t) + Math.log(P[i].B) * t);
    }
  }
  // above the highest measured key: B keeps growing about as fast as in the treble
  const last = P[P.length - 1];
  return last.B * Math.pow(10, (midi - last.midi) / 30);
}

/** Magnitude of the Hann window's transform at x (unpadded) bins from the peak, peak = 1. */
function hannKernel(x: number): number {
  const sinc = (y: number) => (Math.abs(y) < 1e-9 ? 1 : Math.sin(Math.PI * y) / (Math.PI * y));
  return Math.abs(sinc(x) + 0.5 * sinc(x - 1) + 0.5 * sinc(x + 1));
}

export class PolyDetector {
  readonly opts: PolyOptions;
  readonly sampleRate: number;
  readonly spectrum: Spectrum;
  readonly keys: number[] = [];
  /** band ranges in FFT bins */
  private bandLo: Int32Array = new Int32Array(0);
  private bandHi: Int32Array = new Int32Array(0);
  /** templates (keys × bands), unit length */
  private T: Float64Array[] = [];
  private TtT: Float64Array[] = [];
  private v = new Float64Array(0);

  constructor(sampleRate: number, options: Partial<PolyOptions> = {}) {
    this.opts = { ...DEFAULT_POLY, ...options };
    this.sampleRate = sampleRate;
    this.spectrum = new Spectrum(sampleRate, this.opts.frameSize * this.opts.zeroPad);
    for (let m = PIANO_LOWEST; m <= PIANO_HIGHEST; m++) this.keys.push(m);
    this.prepare();
  }

  private prepare() {
    const o = this.opts;
    const binHz = this.spectrum.binHz;
    const nBins = this.spectrum.mag.length;
    // bands: centred on the (stretched) key frequencies and in between
    const ref = (m: number) => midiToFreq(m, o.a4) * Math.pow(2, stretchCents(Math.round(m), 'normal') / 1200);
    const lo: number[] = [];
    const hi: number[] = [];
    const pool = Math.pow(2, o.poolCents / 1200);
    for (let m = 12 * Math.log2(o.minFreq / o.a4) + 69; ; m += 1 / o.bandsPerSemitone) {
      const f = ref(m);
      if (f > o.maxFreq) break;
      const l = Math.max(1, Math.floor(f / pool / binHz));
      const h = Math.min(nBins - 1, Math.ceil((f * pool) / binHz));
      lo.push(l);
      hi.push(Math.max(l, h));
    }
    this.bandLo = Int32Array.from(lo);
    this.bandHi = Int32Array.from(hi);
    const G = lo.length;
    this.v = new Float64Array(G);

    // templates: partial spectrum (sum of window kernels), pooled and compressed like a frame
    const lin = new Float64Array(nBins);
    const pad = o.zeroPad;
    this.T = this.keys.map((midi) => {
      lin.fill(0);
      const f0 = ref(midi);
      const B = inharmonicity(midi);
      const levels = partialProfile(midi, o.maxPartials, o.profileSmooth);
      for (let n = 1; n <= o.maxPartials; n++) {
        const f = partialFreq(f0, n, B);
        if (f > o.maxFreq * 1.05) break;
        const a = Math.pow(10, levels[n - 1] / 20);
        if (a < 1e-3) continue;
        const c = f / binHz;
        for (let k = Math.max(1, Math.floor(c - 3 * pad)); k <= Math.min(nBins - 1, Math.ceil(c + 3 * pad)); k++) {
          lin[k] += a * hannKernel((k - c) / pad);
        }
      }
      const t = new Float64Array(G);
      let norm = 0;
      for (let g = 0; g < G; g++) {
        let m = 0;
        for (let k = this.bandLo[g]; k <= this.bandHi[g]; k++) if (lin[k] > m) m = lin[k];
        t[g] = Math.pow(m, o.compress);
        norm += t[g] * t[g];
      }
      norm = Math.sqrt(norm) || 1;
      for (let g = 0; g < G; g++) t[g] /= norm;
      return t;
    });
    const K = this.keys.length;
    this.TtT = Array.from({ length: K }, (_, i) => {
      const row = new Float64Array(K);
      for (let j = 0; j < K; j++) {
        let s = 0;
        const a = this.T[i];
        const b = this.T[j];
        for (let g = 0; g < G; g++) s += a[g] * b[g];
        row[j] = s;
      }
      return row;
    });
  }

  /** Detect the keys sounding in a frame (newest `frameSize` samples). */
  detect(frame: ArrayLike<number>): { notes: DetectedNote[]; activations: Float64Array; rms: number } {
    const o = this.opts;
    const K = this.keys.length;
    let e = 0;
    for (let i = 0; i < frame.length; i++) e += frame[i] * frame[i];
    const rms = Math.sqrt(e / Math.max(1, frame.length));
    const h = new Float64Array(K);
    if (rms < o.minRms) return { notes: [], activations: h, rms };

    const mag = this.spectrum.compute(frame);
    const { v } = this;
    const G = v.length;
    let max = 0;
    for (let g = 0; g < G; g++) {
      let m = 0;
      for (let k = this.bandLo[g]; k <= this.bandHi[g]; k++) if (mag[k] > m) m = mag[k];
      v[g] = m;
      if (m > max) max = m;
    }
    const floor = max * Math.pow(10, -o.rangeDb / 20);
    let norm = 0;
    for (let g = 0; g < G; g++) {
      v[g] = Math.pow(Math.max(0, v[g] - floor), o.compress);
      norm += v[g] * v[g];
    }
    norm = Math.sqrt(norm) || 1;
    for (let g = 0; g < G; g++) v[g] /= norm;

    // Tᵀv, start values
    const Tv = new Float64Array(K);
    for (let i = 0; i < K; i++) {
      let s = 0;
      const t = this.T[i];
      for (let g = 0; g < G; g++) s += t[g] * v[g];
      Tv[i] = s;
      h[i] = Math.max(s, 1e-6);
    }
    // multiplicative updates (Lee & Seung) with L1 sparsity
    const TtTh = new Float64Array(K);
    for (let it = 0; it < o.iterations; it++) {
      for (let i = 0; i < K; i++) {
        const row = this.TtT[i];
        let s = 0;
        for (let j = 0; j < K; j++) s += row[j] * h[j];
        TtTh[i] = s;
      }
      for (let i = 0; i < K; i++) h[i] *= Tv[i] / (TtTh[i] + o.lambda + 1e-12);
    }
    let hMax = 0;
    for (let i = 0; i < K; i++) hMax = Math.max(hMax, h[i]);
    const notes: DetectedNote[] = [];
    if (hMax > 0) for (let i = 0; i < K; i++) if (h[i] >= o.relThreshold * hMax) notes.push({ midi: this.keys[i], strength: h[i] / hMax });
    return { notes, activations: h, rms };
  }
}
