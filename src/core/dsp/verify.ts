/**
 * Check mode for the trainer: were the expected keys played (and nothing else)?
 *
 * Checking is easier than free recognition: the expected keys only need a clear share in the
 * detector's activations, while other keys must stay well below the strongest one.
 */

export type VerifyMode = 'keys' | 'classes';

export interface VerifyOptions {
  /** an expected key counts as played from this share of the strongest activation */
  present: number;
  /** an unexpected key counts as wrong from this share */
  absent: number;
}

/**
 * Measured on recordings of an upright piano: with pitch classes 93 % of correctly played chords are
 * accepted and 98 % of wrong ones rejected; exact keys are harder (octave confusions): 80 % / 95 %.
 */
export const DEFAULT_VERIFY: Record<VerifyMode, VerifyOptions> = {
  keys: { present: 0.12, absent: 0.45 },
  classes: { present: 0.12, absent: 0.3 },
};

export interface VerifyResult {
  ok: boolean;
  /** expected keys (or pitch classes) that were not heard */
  missing: number[];
  /** unexpected keys (or pitch classes) that were heard */
  extra: number[];
}

/**
 * @param activations detector activations per key (same order as `keys`)
 * @param mode 'keys': exact keys · 'classes': pitch classes, the octave doesn't matter
 */
export function verifyChord(
  activations: ArrayLike<number>,
  keys: readonly number[],
  expected: readonly number[],
  mode: VerifyMode = 'keys',
  opts: VerifyOptions = DEFAULT_VERIFY[mode],
): VerifyResult {
  let max = 0;
  for (let i = 0; i < activations.length; i++) max = Math.max(max, activations[i]);
  if (max <= 0) return { ok: false, missing: [...expected], extra: [] };
  const rel = (i: number) => activations[i] / max;

  if (mode === 'keys') {
    const want = new Set(expected);
    const missing = expected.filter((m) => {
      const i = keys.indexOf(m);
      return i < 0 || rel(i) < opts.present;
    });
    const extra = keys.filter((m, i) => !want.has(m) && rel(i) >= opts.absent);
    return { ok: !missing.length && !extra.length, missing, extra };
  }

  const byClass = new Array<number>(12).fill(0);
  keys.forEach((m, i) => (byClass[m % 12] = Math.max(byClass[m % 12], rel(i))));
  const want = new Set(expected.map((m) => ((m % 12) + 12) % 12));
  const missing = [...want].filter((pc) => byClass[pc] < opts.present);
  const extra = byClass.map((v, pc) => (!want.has(pc) && v >= opts.absent ? pc : -1)).filter((pc) => pc >= 0);
  return { ok: !missing.length && !extra.length, missing, extra };
}
