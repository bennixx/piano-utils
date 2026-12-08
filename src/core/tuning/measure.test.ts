import { describe, expect, it } from 'vitest';
import { PitchDetector } from '../dsp/pitch';
import { inharmonicity, partialProfile, PolyDetector } from '../dsp/poly';
import { partialFreq } from '../dsp/spectrum';
import { midiToFreq } from '../theory/notes';
import { TuneAnalyzer } from './measure';
import { CheckSession, framesFor } from './session';

const SR = 48000;
const cents = (f: number, ref: number) => 1200 * Math.log2(f / ref);

/** Piano-like tone: partial 1 at `detune` cents from equal temperament, measured partial levels. */
function tone(midi: number, detune: number, length: number, B = inharmonicity(midi)): { x: Float64Array; f1: number } {
  const f1 = midiToFreq(midi) * Math.pow(2, detune / 1200);
  const f0 = f1 / Math.sqrt(1 + B);
  const prof = partialProfile(midi, 40, 1);
  const x = new Float64Array(length);
  for (let n = 1; n <= 40; n++) {
    const f = partialFreq(f0, n, B);
    if (f > 9000) break;
    const a = 0.03 * Math.pow(10, prof[n - 1] / 20);
    for (let i = 0; i < length; i++) x[i] += a * Math.sin((2 * Math.PI * f * i) / SR + n * 0.9);
  }
  return { x, f1 };
}

describe('Teiltonmessung fürs Stimmgerät', () => {
  const analyzer = new TuneAnalyzer(SR, new PolyDetector(SR));

  it.each([
    [21, -35],
    [28, -17],
    [36, -8],
    [60, 2],
    [69, 3],
    [81, 9],
    [96, 22],
  ])('misst Taste %i (%f ct) auf Bruchteile eines Cents', (midi, detune) => {
    const { x, f1 } = tone(midi, detune, analyzer.frameSize);
    const r = analyzer.measure(x)!;
    expect(r.midi).toBe(midi);
    expect(Math.abs(cents(r.freq, f1))).toBeLessThan(0.3);
  });

  it('bestimmt die Inharmonizität', () => {
    const { x } = tone(33, -10, analyzer.frameSize, 2.5e-4);
    const r = analyzer.measure(x)!;
    expect(r.B).toBeGreaterThan(2.2e-4);
    expect(r.B).toBeLessThan(2.8e-4);
    expect(r.partials).toBeGreaterThan(20);
  });

  it('ist dort genau, wo die Periodizität (MPM) daneben liegt', () => {
    // E1: weak fundamental, inharmonic partials
    const { x, f1 } = tone(28, -17, analyzer.frameSize);
    const mpm = new PitchDetector(SR, PitchDetector.frameSizeFor(SR)).detect(x.subarray(x.length - 4096));
    const r = analyzer.measure(x)!;
    expect(Math.abs(cents(r.freq, f1))).toBeLessThan(0.3);
    expect(Math.abs(cents(mpm.freq, f1))).toBeGreaterThan(3);
  });

  it('misst im Check die erwartete Taste, auch wenn eine andere lauter ist', () => {
    const a = tone(60, 0, analyzer.frameSize);
    const b = tone(64, 4, analyzer.frameSize);
    const mix = a.x.map((v, i) => v * 1.5 + b.x[i]);
    expect(analyzer.measure(mix)!.midi).toBe(60);
    const r = analyzer.measure(mix, { target: 64 })!;
    expect(r.midi).toBe(64);
    // shared partials (E4 4th ≈ C4 5th) cost a little precision
    expect(Math.abs(cents(r.freq, b.f1))).toBeLessThan(2.5);
  });

  it('meldet bei Stille nichts', () => {
    expect(analyzer.measure(new Float64Array(analyzer.frameSize))).toBeNull();
  });
});

describe('Check mit Teiltonmessung', () => {
  it('wartet im Bass länger als im Diskant', () => {
    const bass = framesFor(28);
    const treble = framesFor(96);
    expect(bass.settle + bass.need).toBeGreaterThan(treble.settle + treble.need);
  });

  it('speichert die Inharmonizität mit', () => {
    const s = new CheckSession([45]);
    const freq = midiToFreq(45) * Math.pow(2, -3 / 1200);
    for (let i = 0; i < 30 && !s.results.has(45); i++) s.push({ freq, clarity: 0.6, rms: 0.01, B: 1.8e-4 }, 440);
    expect(s.results.get(45)!.cents).toBeCloseTo(-3, 1);
    expect(s.results.get(45)!.B).toBeCloseTo(1.8e-4, 6);
  });
});
