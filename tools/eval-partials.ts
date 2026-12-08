/**
 * Partial analysis of the single-note recordings: fundamental from the partial fit, inharmonicity B,
 * strength of the first partials, compared with the periodicity measurement (MPM) of the tuner.
 *
 * node tools/run.mjs tools/eval-partials.ts [zip]
 */
import { PitchDetector } from '../src/core/dsp/pitch';
import { fitPartials, Spectrum } from '../src/core/dsp/spectrum';
import { median } from '../src/core/tuning/live';
import { freqToMidi, midiToFreq } from '../src/core/theory/notes';
import { db, frames, loadRecordings, pad, type TestRecording } from './lib/recordings';

/** start of the first sound: first 10 ms block 20 dB above the background */
export function onsetOf(r: TestRecording): number {
  const win = Math.round(r.sampleRate * 0.01);
  const lv: number[] = [];
  for (let s = 0; s + win <= r.samples.length; s += win) {
    let e = 0;
    for (let i = s; i < s + win; i++) e += r.samples[i] ** 2;
    lv.push(Math.sqrt(e / win));
  }
  const noise = [...lv].sort((a, b) => a - b)[Math.floor(lv.length * 0.1)];
  const i = lv.findIndex((v) => v > noise * 10);
  return i < 0 ? 0 : i * win;
}

export async function main(args: string[]) {
  const recs = loadRecordings(args[0]).filter((r) => r.key.startsWith('ton-'));
  console.log('Taste  Fenster | Teilton-Fit: Abw.   B         Teiltöne | MPM: Abw. | Stärke Teilton 1…8 (dB zum stärksten)');
  for (const r of recs) {
    const midi = r.notes[0];
    const sr = r.sampleRate;
    const onset = onsetOf(r);
    const len = Math.min(r.samples.length - onset - Math.round(0.05 * sr), Math.round((midi < 60 ? 1.5 : 0.6) * sr));
    const frame = r.samples.subarray(onset + Math.round(0.05 * sr), onset + Math.round(0.05 * sr) + len);
    const spec = new Spectrum(sr, frame.length * 4);
    const mag = spec.compute(frame);
    let max = 0;
    for (const m of mag) max = Math.max(max, m);
    const peaks = spec.peaks(20, 12000, max * 1e-4);
    const fit = fitPartials(peaks, midiToFreq(midi), { maxFreq: 12000 });

    const det = new PitchDetector(sr, PitchDetector.frameSizeFor(sr));
    const mpm = [...frames(r.samples, det.frameSize)]
      .map(({ frame, end }) => ({ t: end, ...det.detect(frame) }))
      .filter((p) => p.t > onset + 0.1 * sr && p.clarity >= 0.9 && p.rms >= 0.0003)
      .map((p) => (freqToMidi(p.freq) - midi) * 100)
      .filter((c) => Math.abs(c) < 60);

    let line = `${pad(r.noteNames[0], 4, true)} ${pad((len / sr).toFixed(2), 5)} s |`;
    if (fit) {
      const strongest = Math.max(...fit.partials.map((p) => p.mag));
      const strength = Array.from({ length: 8 }, (_, i) => {
        const p = fit.partials.find((q) => q.n === i + 1);
        return pad(p ? db(p.mag / strongest).toFixed(0) : '–', 4);
      }).join('');
      line += ` ${pad(((freqToMidi(fit.f0) - midi) * 100).toFixed(1), 8)} ct ${pad(fit.B.toExponential(1), 8)} ${pad(fit.partials.length, 6)}    |`;
      line += ` ${pad(mpm.length ? median(mpm).toFixed(1) : '–', 6)} ct | ${strength}`;
    } else line += ' kein Fit';
    console.log(line);
  }
}
