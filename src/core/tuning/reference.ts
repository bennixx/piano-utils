/**
 * Reference tunings for the piano.
 *
 * Pianos are tuned "stretched": because real strings are slightly inharmonic, the bass is tuned
 * lower and the treble higher than equal temperament (Railsback curve). Comparing a well tuned piano
 * with plain equal temperament would therefore show large, intended "deviations" at both ends.
 */
import { midiToFreq } from '../theory/notes';

export type StretchLevel = 'none' | 'light' | 'normal' | 'strong';

export const STRETCH_LABELS: Record<StretchLevel, string> = {
  none: 'Gleichstufig (ohne Spreizung)',
  light: 'Leichte Spreizung (Flügel)',
  normal: 'Typische Spreizung',
  strong: 'Starke Spreizung (kleines Klavier)',
};

const STRETCH_FACTOR: Record<StretchLevel, number> = { none: 0, light: 0.6, normal: 1, strong: 1.5 };

/** Typical stretch in cents relative to equal temperament (approximated Railsback curve). */
const CURVE: readonly [number, number][] = [
  [21, -30],
  [28, -18],
  [33, -12],
  [40, -6],
  [45, -3.5],
  [52, -1.5],
  [57, -0.5],
  [64, 0],
  [69, 0],
  [76, 1],
  [81, 2.5],
  [88, 5],
  [93, 8],
  [100, 15],
  [105, 22],
  [108, 28],
];

/** Intended offset of a key from equal temperament in cents. */
export function stretchCents(midi: number, level: StretchLevel): number {
  const f = STRETCH_FACTOR[level];
  if (f === 0) return 0;
  if (midi <= CURVE[0][0]) return CURVE[0][1] * f;
  for (let i = 1; i < CURVE.length; i++) {
    const [m1, c1] = CURVE[i];
    if (midi <= m1) {
      const [m0, c0] = CURVE[i - 1];
      return (c0 + ((c1 - c0) * (midi - m0)) / (m1 - m0)) * f;
    }
  }
  return CURVE[CURVE.length - 1][1] * f;
}

/** Target frequency of a key: equal temperament at A4 plus the stretch. */
export function targetFreq(midi: number, a4: number, level: StretchLevel): number {
  return midiToFreq(midi, a4) * Math.pow(2, stretchCents(midi, level) / 1200);
}

/** Deviation from the reference, given the measured deviation from equal temperament. */
export function deviationFromReference(midi: number, centsFromET: number, level: StretchLevel): number {
  return centsFromET - stretchCents(midi, level);
}
