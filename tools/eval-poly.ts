/**
 * Evaluates the polyphonic detector on the labelled recordings.
 *
 * Per recording the frames of the held sound are analysed (from shortly after the attack).
 * Frame level: precision / recall of the keys. Clip level: keys found in at least half the frames.
 *
 * node tools/run.mjs tools/eval-poly.ts [zip] [--verbose] [--opt name=value …]
 */
import { DEFAULT_POLY, PolyDetector } from '../src/core/dsp/poly';
import { midiToName } from './lib/names';
import { loadRecordings, pad, type TestRecording } from './lib/recordings';
import { onsetOf } from './eval-partials';

export interface Segment {
  rec: TestRecording;
  truth: number[];
  from: number;
  to: number;
}

/** The part of each recording in which exactly the labelled keys sound. */
export function segments(recs: TestRecording[], start = 0.15, length = 1.25): Segment[] {
  const out: Segment[] = [];
  for (const rec of recs) {
    if (!rec.notes.length) continue;
    const sr = rec.sampleRate;
    const end = rec.samples.length;
    if (rec.key === 'ped-arp') out.push({ rec, truth: rec.notes, from: end - 1.5 * sr, to: end });
    else if (rec.key === 'ped-wechsel') out.push({ rec, truth: [43, 65, 71, 74], from: end - 1.0 * sr, to: end });
    else {
      const on = onsetOf(rec);
      out.push({ rec, truth: rec.notes, from: on + start * sr, to: Math.min(end, on + (start + length) * sr) });
    }
  }
  return out;
}

export interface Score {
  tp: number;
  fp: number;
  fn: number;
}
export const f1 = (s: Score) => (2 * s.tp) / Math.max(1, 2 * s.tp + s.fp + s.fn);

export function evaluate(segs: Segment[], opts: Record<string, number>, verbose = false) {
  const total: Score = { tp: 0, fp: 0, fn: 0 };
  const pcTotal: Score = { tp: 0, fp: 0, fn: 0 };
  let clipExact = 0;
  let pcExact = 0;
  let det: PolyDetector | null = null;
  for (const seg of segs) {
    const { rec, truth } = seg;
    if (!det || det.sampleRate !== rec.sampleRate) det = new PolyDetector(rec.sampleRate, opts);
    const n = det.opts.frameSize;
    const hop = 2048;
    const counts = new Map<number, number>();
    let frames = 0;
    const s: Score = { tp: 0, fp: 0, fn: 0 };
    for (let end = Math.max(n, Math.round(seg.from) + n / 2); end <= seg.to; end += hop) {
      const { notes, rms } = det.detect(rec.samples.subarray(end - n, end));
      if (rms < det.opts.minRms) continue; // the tone has faded
      frames++;
      const got = new Set(notes.map((x) => x.midi));
      for (const m of got) counts.set(m, (counts.get(m) ?? 0) + 1);
      for (const m of got) truth.includes(m) ? s.tp++ : s.fp++;
      for (const m of truth) if (!got.has(m)) s.fn++;
      const pcs = new Set([...got].map((m) => m % 12));
      const tpcs = new Set(truth.map((m) => m % 12));
      for (const p of pcs) tpcs.has(p) ? pcTotal.tp++ : pcTotal.fp++;
      for (const p of tpcs) if (!pcs.has(p)) pcTotal.fn++;
    }
    total.tp += s.tp;
    total.fp += s.fp;
    total.fn += s.fn;
    const clip = [...counts].filter(([, c]) => c >= frames / 2).map(([m]) => m).sort((a, b) => a - b);
    const exact = clip.length === truth.length && clip.every((m, i) => m === [...truth].sort((a, b) => a - b)[i]);
    const pcSet = (xs: number[]) => [...new Set(xs.map((m) => m % 12))].sort((a, b) => a - b).join(',');
    if (exact) clipExact++;
    if (pcSet(clip) === pcSet(truth)) pcExact++;
    if (verbose) {
      const missing = truth.filter((m) => !clip.includes(m)).map(midiToName);
      const extra = clip.filter((m) => !truth.includes(m)).map(midiToName);
      console.log(
        `${exact ? '✓' : '✗'} ${pad(rec.key, 14, true)} F1 ${pad(f1(s).toFixed(2), 5)}  ${pad(truth.map(midiToName).join(' '), 26, true)} ` +
          (exact ? '' : `fehlt: ${missing.join(' ') || '–'}  zu viel: ${extra.join(' ') || '–'}`),
      );
    }
  }
  return { f1: f1(total), pcF1: f1(pcTotal), clipExact, pcExact, count: segs.length, total };
}

export async function main(args: string[]) {
  const verbose = args.includes('--verbose');
  const opts: Record<string, number> = {};
  let start = 0.15;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--opt') {
      const [k, v] = args[++i].split('=');
      opts[k] = Number(v);
    } else if (args[i] === '--start') start = Number(args[++i]);
  }
  const zip = args.find((a) => a.endsWith('.zip'));
  const segs = segments(loadRecordings(zip), start);
  const r = evaluate(segs, opts, verbose);
  console.log(
    `\nTasten-F1 ${r.f1.toFixed(3)} · Tonklassen-F1 ${r.pcF1.toFixed(3)} · exakt erkannt ${r.clipExact}/${r.count} · Tonklassen exakt ${r.pcExact}/${r.count}`,
  );
  console.log(JSON.stringify({ ...DEFAULT_POLY, ...opts }));
}
