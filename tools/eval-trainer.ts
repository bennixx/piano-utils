/**
 * Evaluates the microphone check of the Notentrainer (MicChecker) on the test recordings, the way
 * the app runs it (activations every 2048 samples):
 *  - the played chord as the task must be solved, and how fast after the attack,
 *  - changed tasks (one note a semitone off, a note more or less, another inversion) must not be,
 *  - a task started while the previous chord still rings must wait for a new attack.
 *
 * node tools/run.mjs tools/eval-trainer.ts [--verbose] [--opt rise=1.6]
 */
import { PolyDetector } from '../src/core/dsp/poly';
import { DEFAULT_MIC_CHECK, MicChecker, type MicCheckOptions } from '../src/core/trainer/mic-check';
import type { CheckMode, Task, TaskTone } from '../src/core/trainer/tasks';
import { spellMidi } from '../src/core/theory/notes';
import { onsetOf } from './eval-partials';
import { midiToName } from './lib/names';
import { loadRecordings, pad, type TestRecording } from './lib/recordings';

const HOP = 2048;

function taskOf(keys: number[]): Task {
  const sorted = [...keys].sort((a, b) => a - b);
  const tones: TaskTone[] = sorted.map((midi, i) => ({ token: i ? `x${i}` : '1', note: spellMidi(midi), midi, optional: false }));
  return { id: sorted.join(','), kind: sorted.length > 1 ? 'chord' : 'note', level: 3, tones, root: tones[0].note, inversion: 0 };
}

type Variant = { keys: number[]; label: string; correct: Record<CheckMode, boolean> };

function variants(truth: number[]): Variant[] {
  const t = [...truth].sort((a, b) => a - b);
  const all = (v: boolean) => ({ classes: v, inversion: v, exact: v });
  const out: Variant[] = [{ keys: t, label: 'richtig', correct: all(true) }];
  const pcs = (xs: number[]) => [...new Set(xs.map((m) => m % 12))].sort().join();
  t.forEach((m, i) => {
    for (const d of [-1, 1]) {
      const e = [...t];
      e[i] = m + d;
      if (!t.includes(m + d) && pcs(e) !== pcs(t)) out.push({ keys: e, label: `${midiToName(m)}→${midiToName(m + d)}`, correct: all(false) });
    }
  });
  const inv = [...t.slice(1), t[0] + 12];
  if (inv[0] % 12 !== t[0] % 12) {
    // same notes, another one in the bass: right for 'classes' only
    out.push({ keys: inv, label: 'andere Umkehrung', correct: { classes: true, inversion: false, exact: false } });
  }
  if (t.length > 1) {
    t.forEach((m) => {
      const e = t.filter((x) => x !== m);
      if (pcs(e) !== pcs(t)) out.push({ keys: e, label: `zusätzlich ${midiToName(m)}`, correct: all(false) });
    });
  }
  const add = t[t.length - 1] + (t.length > 1 ? 3 : 4);
  if (add <= 108) out.push({ keys: [...t, add], label: `fehlt ${midiToName(add)}`, correct: all(false) });
  return out;
}

interface Frame {
  activations: Float64Array;
  rms: number;
  end: number;
}

/** Activations every HOP samples, as the worker delivers them. */
function analyse(det: PolyDetector, samples: Float32Array): Frame[] {
  const n = det.opts.frameSize;
  const out: Frame[] = [];
  for (let end = n; end <= samples.length; end += HOP) {
    const r = det.detect(samples.subarray(end - n, end));
    out.push({ activations: Float64Array.from(r.activations), rms: r.rms, end });
  }
  return out;
}

/** Feed frames ending in [from, to) to the checker; returns the sample position of 'ok' or null. */
function run(checker: MicChecker, frames: Frame[], from = 0, to = Infinity): number | null {
  for (const f of frames) {
    if (f.end < from || f.end >= to) continue;
    if (checker.push(f) === 'ok') return f.end;
  }
  return null;
}

/** Recording a, then recording b starting `gap` seconds after a's attack (b added on top). */
function sequence(a: TestRecording, b: TestRecording, gap: number): { samples: Float32Array; bStart: number } {
  const sr = a.sampleRate;
  const aOn = onsetOf(a);
  const bOn = onsetOf(b);
  const bStart = aOn + Math.round(gap * sr) - (bOn - Math.round(0.05 * sr));
  const len = Math.max(a.samples.length, bStart + b.samples.length);
  const out = new Float32Array(len);
  out.set(a.samples);
  for (let i = 0; i < b.samples.length; i++) if (bStart + i >= 0) out[bStart + i] += b.samples[i];
  return { samples: out, bStart: bStart + bOn };
}

export async function main(args: string[]) {
  const verbose = args.includes('--verbose');
  const base: Partial<MicCheckOptions> = {};
  for (let i = 0; i < args.length; i++) if (args[i] === '--opt') {
    const [k, v] = args[++i].split('=');
    (base as Record<string, number>)[k] = Number(v);
  }
  const all = loadRecordings().filter(
    (r) => r.notes.length && !['jv-cluster', 'int-c3-c4', 'ped-arp', 'ped-wechsel'].includes(r.key),
  );
  // step 1 of the trainer: up to four notes
  const recs = args.includes('--all') ? all : all.filter((r) => r.notes.length <= 4);
  const sr = recs[0].sampleRate;
  const det = new PolyDetector(sr);
  const cache = new Map(recs.map((r) => [r, analyse(det, r.samples)]));
  const chords = recs.filter((r) => r.notes.length >= 3);
  const seqs = chords.map((a, i) => {
    const b = chords[(i + 1) % chords.length];
    const { samples, bStart } = sequence(a, b, 1.2);
    return { a, b, bStart, frames: analyse(det, samples), switchAt: onsetOf(a) + Math.round(0.6 * sr) };
  });

  const sweep = args[args.indexOf('--sweep') + 1];
  const grids: Record<string, Partial<MicCheckOptions>[]> = {
    rule: [
      [3, 4],
      [4, 5],
      [5, 6],
      [6, 8],
    ].flatMap(([need, window]) => [10, 14, 18, 1000].map((maxFrames) => ({ need, window, maxFrames }))),
    bass: [0.02, 0.05, 0.08, 0.12].flatMap((bassFloor) => [0, 0.15, 0.25, 0.4].map((bassClassRel) => ({ bassFloor, bassClassRel }))),
    rise: [1.4, 1.6, 2, 3].map((rise) => ({ rise })),
  };
  const grid = args.includes('--sweep') ? grids[sweep].map((g) => ({ ...base, ...g })) : [base];

  for (const opts of grid) {
    const line: string[] = [];
    for (const mode of ['classes', 'inversion', 'exact'] as CheckMode[]) {
      let acc = 0;
      let accAll = 0;
      let rej = 0;
      let rejAll = 0;
      const times: number[] = [];
      const misses: string[] = [];
      for (const rec of recs) {
        const on = onsetOf(rec);
        for (const v of variants(rec.notes)) {
          const checker = new MicChecker(det.keys, opts);
          checker.start(taskOf(v.keys), { mode, allowNoFifth: false });
          const at = run(checker, cache.get(rec)!);
          const t = at === null ? null : (at - on) / sr;
          if (v.correct[mode]) {
            accAll++;
            if (t !== null) {
              acc++;
              if (v.label === 'richtig') times.push(t);
            } else misses.push(`${rec.key}: ${v.label} nicht erkannt`);
          } else {
            rejAll++;
            if (t === null) rej++;
            else misses.push(`${rec.key}: ${v.label} angenommen nach ${t.toFixed(2)} s`);
          }
        }
      }
      times.sort((a, b) => a - b);
      const med = times[Math.floor(times.length / 2)] ?? NaN;
      const p90 = times[Math.floor(times.length * 0.9)] ?? NaN;
      line.push(`${mode} ${pad(((100 * acc) / accAll).toFixed(0), 3)}/${pad(((100 * rej) / rejAll).toFixed(0), 3)} % ${med.toFixed(2)}–${p90.toFixed(2)} s`);
      if (verbose) {
        console.log(`${mode}: richtig gelöst ${acc}/${accAll} · falsch abgelehnt ${rej}/${rejAll}`);
        for (const m of misses) console.log('   ', m);
      }
    }

    // previous chord still ringing: the new task must wait for its own attack
    let early = 0;
    let later = 0;
    let heard = 0;
    for (const { a, b, bStart, frames, switchAt } of seqs) {
      const checker = new MicChecker(det.keys, opts);
      checker.start(taskOf(a.notes), { mode: 'classes', allowNoFifth: false });
      run(checker, frames, 0, switchAt);
      checker.start(taskOf(b.notes), { mode: 'classes', allowNoFifth: false });
      const before = checker.attacks;
      run(checker, frames, switchAt, bStart + Math.round(0.35 * sr));
      if (checker.attacks > before) heard++;
      else if (verbose) console.log(`    ${a.key} → ${b.key}: neuer Anschlag nicht erkannt`);
      const at = run(checker, frames, bStart + Math.round(0.35 * sr));
      const solved = at ?? (checker.status === 'ok' ? 0 : null);
      if (solved !== null && solved < bStart && solved > 0) early++;
      else if (solved !== null || checker.status === 'ok') later++;
    }
    // no new attack during the decay of single recordings
    let spurious = 0;
    for (const rec of recs) {
      const checker = new MicChecker(det.keys, opts);
      checker.start(taskOf(rec.notes), { mode: 'classes', allowNoFifth: false });
      const settle = onsetOf(rec) + Math.round(0.4 * sr);
      run(checker, cache.get(rec)!, 0, settle);
      const n = checker.attacks;
      checker.start(taskOf([...rec.notes, 108]), { mode: 'classes', allowNoFifth: false });
      run(checker, cache.get(rec)!, settle);
      if (checker.attacks > n) {
        spurious++;
        if (verbose) console.log(`    ${rec.key}: Anschlag im Nachklang`);
      }
    }
    const o = { ...DEFAULT_MIC_CHECK, ...opts };
    console.log(
      `${o.need}/${o.window} max ${pad(o.maxFrames, 4)} rise ${o.rise} bass ${o.bassFloor}/${o.bassClassRel} | ${line.join(' | ')} | Folge: Anschlag ${heard}/${seqs.length}, gelöst ${later} (${early} zu früh) · Anschlag im Nachklang ${spurious}/${recs.length}`,
    );
  }
  console.log('(je Bewertung: richtig gelöst / falsch abgelehnt, Zeit nach Anschlag Median–90 %)');
}
