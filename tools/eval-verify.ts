/**
 * Evaluates the check mode of the trainer: were exactly the expected keys played?
 *
 * For every recording the true chord must be accepted; changed expectations must be rejected:
 * one note a semitone off, one note too many (the player missed it), one note too few (the player
 * played an extra one).
 *
 * node tools/run.mjs tools/eval-verify.ts
 */
import { PolyDetector } from '../src/core/dsp/poly';
import { DEFAULT_VERIFY, verifyChord, type VerifyMode, type VerifyOptions } from '../src/core/dsp/verify';
import { segments } from './eval-poly';
import { midiToName } from './lib/names';
import { loadRecordings, pad } from './lib/recordings';

type Case = { expected: number[]; correct: boolean; label: string };

function cases(truth: number[]): Case[] {
  const t = [...truth].sort((a, b) => a - b);
  const out: Case[] = [{ expected: t, correct: true, label: 'richtig' }];
  t.forEach((m, i) => {
    for (const d of [-1, 1]) {
      const e = [...t];
      e[i] = m + d;
      if (!t.includes(m + d)) out.push({ expected: e, correct: false, label: `${midiToName(m)}→${midiToName(m + d)}` });
    }
  });
  if (t.length > 1) t.forEach((m) => out.push({ expected: t.filter((x) => x !== m), correct: false, label: `zusätzlich ${midiToName(m)}` }));
  const top = t[t.length - 1];
  const add = top + (t.length > 1 ? 3 : 4);
  if (add <= 108) out.push({ expected: [...t, add], correct: false, label: `fehlt ${midiToName(add)}` });
  return out;
}

export async function main(args: string[]) {
  const segs = segments(loadRecordings(), 0.1, 0.5);
  const det = new PolyDetector(segs[0].rec.sampleRate);
  const n = det.opts.frameSize;
  const verbose = args.includes('--verbose');
  const grid: (VerifyOptions | null)[] = args.includes('--sweep')
    ? [0.05, 0.08, 0.12, 0.18, 0.25].flatMap((present) => [0.2, 0.25, 0.3, 0.35, 0.45].map((absent) => ({ present, absent })))
    : [null];
  // activations per segment, computed once
  const acts = segs.map((seg) => {
    const frames: Float64Array[] = [];
    for (let end = Math.round(seg.from) + n / 2; end <= seg.to; end += 2048) {
      const r = det.detect(seg.rec.samples.subarray(end - n, end));
      if (r.rms >= det.opts.minRms) frames.push(Float64Array.from(r.activations));
    }
    return frames;
  });
  for (const grid1 of grid) for (const mode of ['keys', 'classes'] as VerifyMode[]) {
    const vo = grid1 ?? DEFAULT_VERIFY[mode];
    let accOk = 0;
    let accAll = 0;
    let rejOk = 0;
    let rejAll = 0;
    const misses: string[] = [];
    for (const [si, seg] of segs.entries()) {
      if (seg.rec.key === 'jv-cluster' || seg.rec.key === 'int-c3-c4') continue; // played differently than labelled
      const frames = acts[si];
      for (const c of cases(seg.truth)) {
        if (mode === 'classes' && !c.correct) {
          // in class mode a different octave is no error: skip variants that keep the classes
          const pcs = (xs: number[]) => [...new Set(xs.map((m) => m % 12))].sort().join();
          if (pcs(c.expected) === pcs(seg.truth)) continue;
        }
        const votes = frames.filter((h) => verifyChord(h, det.keys, c.expected, mode, vo).ok).length;
        const accepted = votes >= frames.length / 2;
        if (c.correct) {
          accAll++;
          if (accepted) accOk++;
          else misses.push(`${seg.rec.key}: richtig, aber abgelehnt`);
        } else {
          rejAll++;
          if (!accepted) rejOk++;
          else misses.push(`${seg.rec.key}: ${c.label} angenommen`);
        }
      }
    }
    console.log(
      `${vo.present.toFixed(2)}/${vo.absent.toFixed(2)} ${pad(mode === 'keys' ? 'Exakte Tasten' : 'Tonklassen', 14, true)} richtig angenommen ${accOk}/${accAll} (${((100 * accOk) / accAll).toFixed(0)} %) · falsch abgelehnt ${rejOk}/${rejAll} (${((100 * rejOk) / rejAll).toFixed(0)} %)`,
    );
    if (verbose) for (const m of misses) console.log('   ', m);
  }
}
