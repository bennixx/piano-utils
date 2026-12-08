/**
 * Tuner evaluation on the single-note recordings: the partial-based measurement (TuneAnalyzer, as in
 * the app) and the earlier periodicity measurement (MPM) against a reference – a partial fit over
 * a long stretch of the held tone.
 *
 * node tools/run.mjs tools/eval-tuner.ts [zip]
 */
import { PitchDetector } from '../src/core/dsp/pitch';
import { PolyDetector } from '../src/core/dsp/poly';
import { fitPartials, partialFreq, Spectrum } from '../src/core/dsp/spectrum';
import { midiToFreq } from '../src/core/theory/notes';
import { median } from '../src/core/tuning/live';
import { TuneAnalyzer } from '../src/core/tuning/measure';
import { CheckSession } from '../src/core/tuning/session';
import { onsetOf } from './eval-partials';
import { frames, loadRecordings, pad, type TestRecording } from './lib/recordings';

const cents = (f: number, midi: number) => 1200 * Math.log2(f / midiToFreq(midi));

/** reference: partial 1 from a fit over up to 1.5 s of the held tone */
export function reference(r: TestRecording): { cents: number; B: number } | null {
  const midi = r.notes[0];
  const sr = r.sampleRate;
  const start = onsetOf(r) + Math.round(0.1 * sr);
  const len = Math.min(r.samples.length - start, Math.round((midi < 60 ? 1.5 : 0.6) * sr));
  const frame = r.samples.subarray(start, start + len);
  const spec = new Spectrum(sr, frame.length * 4);
  const mag = spec.compute(frame);
  let max = 0;
  for (const m of mag) max = Math.max(max, m);
  const fit = fitPartials(spec.peaks(20, 10000, max * 1e-4), midiToFreq(midi), { maxFreq: 10000 });
  return fit ? { cents: cents(partialFreq(fit.f0, 1, fit.B), midi), B: fit.B } : null;
}

export async function main(args: string[]) {
  const opts: Record<string, number> = {};
  for (let i = 0; i < args.length; i++) if (args[i] === '--opt') {
    const [k, v] = args[++i].split('=');
    opts[k] = Number(v);
  }
  const quiet = args.includes('--quiet');
  const recs = loadRecordings(args.find((a) => a.endsWith('.zip'))).filter((r) => r.key.startsWith('ton-'));
  const sr = recs[0].sampleRate;
  const poly = new PolyDetector(sr);
  const tuner = new TuneAnalyzer(sr, poly);
  const mpm = new PitchDetector(sr, PitchDetector.frameSizeFor(sr));
  console.log('Taste | Referenz | Teiltöne: Check (Fehler, Zeit)  Median 0,2–1 s  Streuung  Taste falsch | MPM: Check (Fehler)');
  const errs = { check: [] as number[], med: [] as number[], mpm: [] as number[] };
  for (const r of recs) {
    const midi = r.notes[0];
    const ref = reference(r);
    if (!ref) continue;
    const on = onsetOf(r);

    // partial measurement, every 2048 samples like the worker
    const readings: { t: number; c: number; midi: number }[] = [];
    const session = new CheckSession([midi]);
    Object.assign(session.opts, opts);
    let check = '—';
    for (let end = tuner.frameSize; end <= r.samples.length; end += 2048) {
      const reading = tuner.measure(r.samples.subarray(end - tuner.frameSize, end), { target: midi });
      if (!reading) continue;
      const t = (end - on) / sr;
      readings.push({ t, c: cents(reading.freq, midi), midi: reading.midi });
      if (check === '—') {
        const ev = session.push(reading, 440);
        if (ev?.type === 'measured') {
          const e = ev.measurement.cents - ref.cents;
          errs.check.push(Math.abs(e));
          check = `${pad(ev.measurement.cents.toFixed(1), 6)} (${pad((e >= 0 ? '+' : '') + e.toFixed(1), 5)}, ${t.toFixed(2)} s)`;
        }
      }
    }
    const win = readings.filter((x) => x.t >= 0.2 && x.t <= 1 && x.midi === midi).map((x) => x.c);
    const med = median(win);
    const spread = median(win.map((c) => Math.abs(c - med))) * 1.4826;
    const wrongKey = readings.filter((x) => x.t >= 0.1 && x.midi !== midi).length;
    if (win.length) errs.med.push(Math.abs(med - ref.cents));

    // earlier pipeline: MPM readings into the check (with its former clarity gate)
    const old = new CheckSession([midi]);
    old.opts.minClarity = 0.9;
    let oldCheck = '—';
    for (const { frame, end } of frames(r.samples, mpm.frameSize)) {
      const p = mpm.detect(frame);
      const ev = old.push(p, 440);
      if (ev?.type === 'measured') {
        const e = ev.measurement.cents - ref.cents;
        errs.mpm.push(Math.abs(e));
        oldCheck = `${pad(ev.measurement.cents.toFixed(1), 6)} (${(e >= 0 ? '+' : '') + e.toFixed(1)})`;
        void end;
        break;
      }
    }
    if (!quiet) console.log(
      `${pad(r.noteNames[0], 4, true)}  | ${pad(ref.cents.toFixed(1), 6)}   | ${pad(check, 28, true)} ${pad(win.length ? med.toFixed(1) : '–', 8)}  ${pad(win.length ? spread.toFixed(1) : '–', 8)}  ${pad(wrongKey, 6)}       | ${oldCheck}`,
    );
  }
  const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
  console.log(
    `\nmittlerer Fehler zur Referenz: Check ${mean(errs.check).toFixed(2)} ct (${errs.check.length} gemessen) · Median ${mean(errs.med).toFixed(2)} ct · MPM-Check ${mean(errs.mpm).toFixed(2)} ct (${errs.mpm.length} gemessen)`,
  );
}
