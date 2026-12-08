import { describe, expect, it } from 'vitest';
import { NoteHub } from '../input/hub';
import { PolyNoteTracker } from '../input/mic-poly';
import { midiToFreq } from '../theory/notes';
import { stretchCents } from '../tuning/reference';
import { inharmonicity, partialProfile, PolyDetector } from './poly';
import { fitPartials, partialFreq, Spectrum } from './spectrum';
import { verifyChord } from './verify';

const SR = 48000;

/** Piano-like chord: each key with stretched tuning, inharmonic partials and the measured profile. */
function chord(keys: number[], length = 8192, levels: number[] = []): Float64Array {
  const out = new Float64Array(length);
  keys.forEach((midi, j) => {
    const f0 = midiToFreq(midi) * Math.pow(2, stretchCents(midi, 'normal') / 1200);
    const B = inharmonicity(midi);
    const prof = partialProfile(midi, 30, 1);
    const gain = 0.05 * (levels[j] ?? 1);
    for (let n = 1; n <= 30; n++) {
      const f = partialFreq(f0, n, B);
      if (f > 9000) break;
      const a = gain * Math.pow(10, prof[n - 1] / 20);
      for (let i = 0; i < length; i++) out[i] += a * Math.sin((2 * Math.PI * f * i) / SR + n * 1.7 + j);
    }
  });
  return out;
}

const keysOf = (r: { notes: { midi: number }[] }) => r.notes.map((n) => n.midi).sort((a, b) => a - b);

describe('Spektrum und Teiltöne', () => {
  it('misst Frequenz und Amplitude eines Sinus genau', () => {
    const sp = new Spectrum(SR, 16384);
    const x = Float64Array.from({ length: 8192 }, (_, i) => 0.3 * Math.sin((2 * Math.PI * 1234.5 * i) / SR));
    sp.compute(x);
    const [p] = sp.peaks(100, 5000, 0.01);
    expect(p.freq).toBeCloseTo(1234.5, 1);
    expect(p.mag).toBeCloseTo(0.3, 2);
  });
  it('bestimmt Grundton und Inharmonizität aus den Teiltönen', () => {
    const f0 = 55;
    const B = 3e-4;
    const x = new Float64Array(48000);
    for (let n = 2; n <= 20; n++) {
      const f = partialFreq(f0, n, B);
      for (let i = 0; i < x.length; i++) x[i] += (0.1 / n) * Math.sin((2 * Math.PI * f * i) / SR + n);
    }
    const sp = new Spectrum(SR, 65536 * 2);
    sp.compute(x);
    const fit = fitPartials(sp.peaks(20, 3000, 1e-4), 55 * 1.01)!;
    // the fundamental itself is missing, yet it is found from the other partials
    expect(Math.abs(1200 * Math.log2(fit.f0 / f0))).toBeLessThan(0.3);
    expect(fit.B).toBeGreaterThan(2.7e-4);
    expect(fit.B).toBeLessThan(3.3e-4);
  });
});

describe('Mehrstimmige Erkennung', () => {
  const det = new PolyDetector(SR);
  it('erkennt einen Dur-Dreiklang', () => {
    expect(keysOf(det.detect(chord([60, 64, 67])))).toEqual([60, 64, 67]);
  });
  it('erkennt einen Vierklang mit Bass', () => {
    expect(keysOf(det.detect(chord([43, 59, 62, 65])))).toEqual([43, 59, 62, 65]);
  });
  it('verwechselt einen Ton nicht mit seiner Oktave', () => {
    // E3's second partial is E4: only E3 was played
    expect(keysOf(det.detect(chord([52])))).toEqual([52]);
    expect(keysOf(det.detect(chord([45, 57])))).toEqual([45, 57]);
    // known weakness: a doubled octave gets only a small share, but clearly more than without it
    const share = (keys: number[]) => {
      const h = det.detect(chord(keys)).activations;
      return h[64 - 21] / Math.max(...h);
    };
    expect(share([52])).toBeLessThan(0.05);
    expect(share([52, 64])).toBeGreaterThan(0.15);
  });
  it('findet A0 trotz fast fehlendem Grundton', () => {
    expect(keysOf(det.detect(chord([21], 8192))).includes(21)).toBe(true);
  });
  it('meldet bei Stille nichts', () => {
    expect(det.detect(new Float64Array(8192)).notes).toEqual([]);
  });
});

describe('Prüf-Modus', () => {
  const det = new PolyDetector(SR);
  const h = det.detect(chord([60, 64, 67])).activations;
  it('nimmt den richtigen Akkord an', () => {
    expect(verifyChord(h, det.keys, [60, 64, 67]).ok).toBe(true);
  });
  it('meldet falsche und fehlende Töne', () => {
    const r = verifyChord(h, det.keys, [60, 63, 67]);
    expect(r.ok).toBe(false);
    expect(r.missing).toEqual([63]);
    expect(r.extra).toEqual([64]);
  });
  it('ignoriert im Tonklassen-Modus die Oktave', () => {
    expect(verifyChord(h, det.keys, [48, 52, 55], 'classes').ok).toBe(true);
    expect(verifyChord(h, det.keys, [48, 52, 55], 'keys').ok).toBe(false);
  });
});

describe('Noten aus der mehrstimmigen Erkennung', () => {
  const frame = (...midis: number[]) => ({
    type: 'poly' as const,
    notes: midis.map((midi) => ({ midi, strength: 1 })),
    activations: new Float32Array(88),
    rms: 0.01,
    time: 0,
  });
  it('startet Töne erst nach zwei Rahmen und beendet sie nach einer Pause', () => {
    const hub = new NoteHub();
    const t = new PolyNoteTracker(hub);
    const sounding = () => [...hub.active].sort((a, b) => a - b);
    t.push(frame(60, 64));
    expect(sounding()).toEqual([]);
    t.push(frame(60, 64, 67));
    expect(sounding()).toEqual([60, 64]);
    t.push(frame(60, 64, 67));
    expect(sounding()).toEqual([60, 64, 67]);
    for (let i = 0; i < 4; i++) t.push(frame(67));
    expect(sounding()).toEqual([67]);
  });
});
