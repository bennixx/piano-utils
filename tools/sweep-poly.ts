/**
 * Coordinate search over detector options on the labelled recordings.
 * node tools/run.mjs tools/sweep-poly.ts [rounds=2]
 */
import { DEFAULT_POLY } from '../src/core/dsp/poly';
import { evaluate, segments } from './eval-poly';
import { loadRecordings } from './lib/recordings';

const GRID: Record<string, number[]> = {
  lambda: [0, 0.01, 0.02, 0.05, 0.1, 0.2],
  relThreshold: [0.15, 0.2, 0.25, 0.3, 0.35, 0.45],
  compress: [0.3, 0.4, 0.5, 0.6, 0.8, 1],
  rangeDb: [30, 40, 50, 60],
  poolCents: [15, 25, 30, 40, 50],
  profileSmooth: [0, 1, 2, 3],
  frameSize: [4096, 8192, 16384],
  bandsPerSemitone: [1, 2, 3, 4],
  maxFreq: [3000, 4500, 6000, 8000],
};

export async function main(args: string[]) {
  const rounds = Number(args[0] ?? 2);
  const segs = segments(loadRecordings());
  const score = (o: Record<string, number>) => {
    const r = evaluate(segs, o);
    return { s: r.f1 + r.pcF1 * 0.5 + (r.clipExact + r.pcExact) / r.count / 4, r };
  };
  let best: Record<string, number> = {};
  let bestScore = score(best);
  console.log('Start', bestScore.s.toFixed(3), bestScore.r.f1.toFixed(3), bestScore.r.clipExact, bestScore.r.pcExact);
  for (let round = 0; round < rounds; round++) {
    for (const [k, values] of Object.entries(GRID)) {
      for (const v of values) {
        if ((best[k] ?? (DEFAULT_POLY as unknown as Record<string, number>)[k]) === v) continue;
        const cand = { ...best, [k]: v };
        const sc = score(cand);
        if (sc.s > bestScore.s + 1e-4) {
          best = cand;
          bestScore = sc;
          console.log(`${k}=${v}`.padEnd(22), sc.s.toFixed(3), `F1 ${sc.r.f1.toFixed(3)} TK-F1 ${sc.r.pcF1.toFixed(3)} exakt ${sc.r.clipExact} TK ${sc.r.pcExact}`);
        }
      }
    }
  }
  console.log('Bestes', JSON.stringify(best));
}
