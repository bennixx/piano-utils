import { describe, expect, it } from 'vitest';
import { FFT } from './fft';
import { PitchDetector } from './pitch';

const SR = 48000;
const cents = (f: number, ref: number) => 1200 * Math.log2(f / ref);

/** Piano-like tone: decaying partials with inharmonicity B, optional weak fundamental. */
function tone(f0: number, opts: { partials?: number; B?: number; fundamental?: number; noise?: number } = {}) {
  const { partials = 1, B = 0, fundamental = 1, noise = 0 } = opts;
  const size = PitchDetector.frameSizeFor(SR);
  const out = new Float64Array(size);
  let seed = 1;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  for (let k = 1; k <= partials; k++) {
    const fk = k * f0 * Math.sqrt(1 + B * k * k);
    if (fk > SR / 2) break;
    const amp = (k === 1 ? fundamental : 1) / k;
    for (let i = 0; i < size; i++) out[i] += 0.3 * amp * Math.sin((2 * Math.PI * fk * i) / SR + k);
  }
  for (let i = 0; i < size; i++) out[i] += noise * rnd();
  return out;
}

describe('FFT', () => {
  it('Hin- und Rücktransformation ergibt das Original', () => {
    const fft = new FFT(16);
    const re = Float64Array.from({ length: 16 }, (_, i) => Math.sin(i) + i * 0.1);
    const orig = re.slice();
    const im = new Float64Array(16);
    fft.transform(re, im);
    fft.transform(re, im, true);
    for (let i = 0; i < 16; i++) expect(re[i] / 16).toBeCloseTo(orig[i], 10);
  });
  it('findet die Frequenz eines Sinus', () => {
    const n = 64;
    const fft = new FFT(n);
    const re = Float64Array.from({ length: n }, (_, i) => Math.cos((2 * Math.PI * 5 * i) / n));
    const im = new Float64Array(n);
    fft.transform(re, im);
    const mags = Array.from(re, (r, i) => Math.hypot(r, im[i]));
    expect(mags.indexOf(Math.max(...mags.slice(0, n / 2)))).toBe(5);
  });
});

describe('Tonhöhenerkennung (MPM)', () => {
  const det = new PitchDetector(SR, PitchDetector.frameSizeFor(SR));

  it('Sinus 440 Hz auf 0,5 Cent genau', () => {
    const r = det.detect(tone(440));
    expect(Math.abs(cents(r.freq, 440))).toBeLessThan(0.5);
    expect(r.clarity).toBeGreaterThan(0.95);
  });

  it('erkennt Verstimmung von +7 Cent', () => {
    const f = 261.6256 * Math.pow(2, 7 / 1200);
    const r = det.detect(tone(f, { partials: 8 }));
    expect(Math.abs(cents(r.freq, f))).toBeLessThan(0.5);
  });

  for (const f of [27.5, 55, 110, 220, 880, 1760, 3520, 4186]) {
    it(`obertonreicher Ton ${f} Hz ohne Oktavfehler`, () => {
      const r = det.detect(tone(f, { partials: 12 }));
      expect(Math.abs(cents(r.freq, f))).toBeLessThan(f > 3000 ? 5 : 1.5);
    });
  }

  it('A0 mit sehr schwachem Grundton', () => {
    const r = det.detect(tone(27.5, { partials: 20, fundamental: 0.05 }));
    expect(Math.abs(cents(r.freq, 27.5))).toBeLessThan(3);
  });

  it('inharmonischer Klavierton (B = 0,0004) ohne Oktavfehler', () => {
    const r = det.detect(tone(130.81, { partials: 15, B: 0.0004 }));
    expect(Math.abs(cents(r.freq, 130.81))).toBeLessThan(10);
  });

  it('Rauschen hat geringe Klarheit', () => {
    const noise = tone(440, { partials: 0, noise: 0.3 });
    expect(det.detect(noise).clarity).toBeLessThan(0.6);
  });

  it('Stille liefert keine Frequenz', () => {
    const r = det.detect(new Float64Array(det.frameSize));
    expect(r.freq).toBe(0);
  });
});
