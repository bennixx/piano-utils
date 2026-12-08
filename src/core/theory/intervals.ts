/**
 * Interval tokens as used in chord definitions: optional accidental prefix + degree.
 * Examples: "1", "b3", "3", "#5", "bb7", "b9", "#11", "13".
 */

const DEGREE_SEMIS = [0, 2, 4, 5, 7, 9, 11];

export interface IntervalInfo {
  token: string;
  degree: number;
  /** diatonic steps above the root (degree - 1) */
  steps: number;
  /** semitones above the root (may exceed 12 for 9/11/13) */
  semitones: number;
  /** semitone class 0–11 */
  pc: number;
}

const cache = new Map<string, IntervalInfo>();

export function parseInterval(token: string): IntervalInfo {
  const hit = cache.get(token);
  if (hit) return hit;
  const m = /^(bb|b|#|##)?(\d+)$/.exec(token);
  if (!m) throw new Error(`Ungültiges Intervall: ${token}`);
  const accStr = m[1] ?? '';
  const degree = Number(m[2]);
  const acc = accStr === 'bb' ? -2 : accStr === 'b' ? -1 : accStr === '#' ? 1 : accStr === '##' ? 2 : 0;
  const steps = degree - 1;
  const semitones = DEGREE_SEMIS[steps % 7] + 12 * Math.floor(steps / 7) + acc;
  const info: IntervalInfo = { token, degree, steps, semitones, pc: ((semitones % 12) + 12) % 12 };
  cache.set(token, info);
  return info;
}

/** Pretty label: "b7" → "♭7", "#11" → "♯11". */
export function intervalLabel(token: string): string {
  return token.replace(/bb/g, '𝄫').replace(/b/g, '♭').replace(/##/g, '𝄪').replace(/#/g, '♯');
}

const SIMPLE_NAMES_DE = [
  'Prime',
  'kleine Sekunde',
  'große Sekunde',
  'kleine Terz',
  'große Terz',
  'reine Quarte',
  'Tritonus',
  'reine Quinte',
  'kleine Sexte',
  'große Sexte',
  'kleine Septime',
  'große Septime',
];

/** German name of an interval given in semitones (direction ignored). */
export function intervalNameDe(semitones: number): string {
  const s = Math.abs(semitones);
  if (s === 0) return 'Prime';
  if (s % 12 === 0) return s === 12 ? 'Oktave' : `${s / 12} Oktaven`;
  const base = SIMPLE_NAMES_DE[s % 12];
  return s > 12 ? `${base} + Oktave` : base;
}
