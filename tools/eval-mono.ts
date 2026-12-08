/**
 * Single-note evaluation: how the monophonic pitch detector and the tuning check behave on real
 * recordings. Prints levels, how long the tone passes the gates and the measured deviation.
 *
 * node tools/run.mjs tools/eval-mono.ts [zip]
 */
import { SIGNAL_RMS } from '../src/core/audio/levels';
import { PitchDetector } from '../src/core/dsp/pitch';
import { median } from '../src/core/tuning/live';
import { CheckSession } from '../src/core/tuning/session';
import { freqToMidi } from '../src/core/theory/notes';
import { db, frames, loadRecordings, pad } from './lib/recordings';

export async function main(args: string[]) {
  const recs = loadRecordings(args[0]);
  const sr = recs[0].sampleRate;
  const frameSize = PitchDetector.frameSizeFor(sr);
  const det = new PitchDetector(sr, frameSize, { minRms: 0 });
  const dt = 1024 / sr;
  console.log(`Abtastrate ${sr} Hz, Rahmen ${frameSize}, alle ${(dt * 1000).toFixed(1)} ms\n`);
  console.log(
    'Aufnahme       Rauschen  Max   | ≥-50dB&kl≥.9  ≥-70dB&kl≥.9 | Abw. (ct)  Streuung  falsche Note | Check (alt)  Check (jetzt)',
  );
  for (const r of recs) {
    if (r.notes.length !== 1 && r.key !== 'stille') continue;
    const target = r.notes[0];
    const res = [...frames(r.samples, frameSize)].map(({ frame, end }) => ({ t: end / sr, ...det.detect(frame) }));
    const noise = median(res.filter((x) => x.t < 0.3).map((x) => x.rms));
    const maxRms = Math.max(...res.map((x) => x.rms));
    const passOld = res.filter((x) => x.rms >= 0.003 && x.clarity >= 0.9);
    const passNew = res.filter((x) => x.rms >= SIGNAL_RMS && x.clarity >= 0.9);
    let line = `${pad(r.key, 14, true)} ${pad(db(noise).toFixed(0), 6)} ${pad(db(maxRms).toFixed(0), 6)}   | ${pad((passOld.length * dt).toFixed(2), 6)} s     ${pad((passNew.length * dt).toFixed(2), 6)} s    |`;
    if (target !== undefined) {
      const cents = passNew.map((x) => (freqToMidi(x.freq, 440) - target) * 100);
      const right = cents.filter((c) => Math.abs(c) < 60);
      const wrong = cents.length - right.length;
      const later = right.slice(5);
      const med = median(later);
      const spread = median(later.map((c) => Math.abs(c - med))) * 1.4826;
      const check = (minRms?: number) => {
        const s = new CheckSession([target]);
        if (minRms) s.opts.minRms = minRms;
        for (const x of res) {
          const ev = s.push({ type: 'pitch', freq: x.freq, clarity: x.clarity, rms: x.rms, time: x.t * 1000 }, 440);
          if (ev?.type === 'measured') return `${ev.measurement.cents.toFixed(1)} ct @${x.t.toFixed(1)}s`;
        }
        return '—';
      };
      const octaves = cents.filter((c) => Math.abs(c) >= 60).map((c) => Math.round(c / 100));
      const wrongInfo = wrong ? `${wrong} (${[...new Set(octaves)].join(',')})` : '0';
      line += ` ${pad(med.toFixed(1), 7)}  ${pad(spread.toFixed(1), 7)}   ${pad(wrongInfo, 12)} | ${pad(check(0.003), 12)} ${pad(check(), 12)}`;
    }
    console.log(line);
  }
}
