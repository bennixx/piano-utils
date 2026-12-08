/**
 * Evaluation of a Stimmungs-Check.
 *
 * Two separate questions:
 *  - Gesamtlage: is the whole piano higher/lower than the reference? (mean deviation)
 *  - Reinheit: how uneven is it in itself? (spread around that mean) – this is what sounds "verstimmt".
 */
import { deviationFromReference, type StretchLevel } from './reference';

export interface KeyDeviation {
  midi: number;
  /** deviation from the reference in cents */
  dev: number;
}

export interface Grade {
  level: 0 | 1 | 2 | 3 | 4;
  label: string;
}

export interface TuningStats {
  count: number;
  /** mean deviation from the reference (Gesamtlage) */
  mean: number;
  /** standard deviation around the mean (Unreinheit in sich) */
  spread: number;
  /** keys clearly out of line relative to the mean, worst first */
  worst: KeyDeviation[];
  regions: { label: string; mean: number | null; count: number }[];
  grade: Grade;
}

export function deviations(results: Iterable<{ midi: number; cents: number }>, level: StretchLevel): KeyDeviation[] {
  return [...results].map((r) => ({ midi: r.midi, dev: deviationFromReference(r.midi, r.cents, level) })).sort((a, b) => a.midi - b.midi);
}

export function gradeFor(spread: number): Grade {
  if (spread < 3) return { level: 0, label: 'sehr gut gestimmt' };
  if (spread < 6) return { level: 1, label: 'gut gestimmt' };
  if (spread < 10) return { level: 2, label: 'leicht verstimmt' };
  if (spread < 18) return { level: 3, label: 'verstimmt' };
  return { level: 4, label: 'stark verstimmt' };
}

const REGIONS: [string, number, number][] = [
  ['Bass (A0–H2)', 21, 47],
  ['Mitte (C3–H5)', 48, 83],
  ['Diskant (C6–C8)', 84, 108],
];

export function computeStats(devs: KeyDeviation[]): TuningStats | null {
  if (devs.length === 0) return null;
  const mean = devs.reduce((s, d) => s + d.dev, 0) / devs.length;
  const variance = devs.reduce((s, d) => s + (d.dev - mean) ** 2, 0) / devs.length;
  const spread = Math.sqrt(variance);
  // keys clearly out of line (≥ 3 ct from the mean), worst first
  const worst = [...devs]
    .filter((d) => Math.abs(d.dev - mean) >= 3)
    .sort((a, b) => Math.abs(b.dev - mean) - Math.abs(a.dev - mean))
    .slice(0, 5);
  const regions = REGIONS.map(([label, lo, hi]) => {
    const inside = devs.filter((d) => d.midi >= lo && d.midi <= hi);
    return { label, count: inside.length, mean: inside.length ? inside.reduce((s, d) => s + d.dev, 0) / inside.length : null };
  });
  return { count: devs.length, mean, spread, worst, regions, grade: gradeFor(spread) };
}

/** Colour class for a deviation in cents. */
export function devClass(dev: number): 'ok' | 'warn' | 'bad' {
  const a = Math.abs(dev);
  return a < 5 ? 'ok' : a < 15 ? 'warn' : 'bad';
}

export function formatCents(c: number, digits = 1): string {
  let v = c.toFixed(digits);
  if (Number(v) === 0) v = (0).toFixed(digits); // no "-0"
  else if (c > 0) v = '+' + v;
  return v.replace('-', '−') + ' ct';
}
