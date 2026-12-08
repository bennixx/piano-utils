/**
 * Notentrainer: tasks (what to play) and their evaluation (what was played).
 *
 * Levels of step 1: 1 single notes · 2 intervals · 3 triads · 4 seventh chords.
 * Every task carries its notes spelled correctly (Fis vs. Ges), so notation and names follow
 * from it, and a stable id for statistics.
 */
import { CHORD_TYPE_BY_ID, chordTokens, spellChordRoot, type ChordType } from '../theory/chords';
import { parseInterval } from '../theory/intervals';
import { isBlackKey, mod, spellWithPreference, transposeSpelled, withOctave, type SpelledNote, type SpelledPitch } from '../theory/notes';

export type Level = 1 | 2 | 3 | 4;
export type TaskKind = 'note' | 'interval' | 'chord';
export type Register = 'treble' | 'bass' | 'grand';

export const LEVELS: Record<Level, { kind: TaskKind; name: string }> = {
  1: { kind: 'note', name: 'Einzelnoten' },
  2: { kind: 'interval', name: 'Intervalle' },
  3: { kind: 'chord', name: 'Dreiklänge' },
  4: { kind: 'chord', name: 'Vierklänge' },
};

/** Note range per register for notes and intervals, and where the lowest chord tone may lie. */
export const REGISTERS: Record<Register, { name: string; from: number; to: number; chordBass: [number, number] }> = {
  treble: { name: 'Violinschlüssel', from: 60, to: 84, chordBass: [60, 71] },
  bass: { name: 'Bassschlüssel', from: 36, to: 60, chordBass: [48, 59] },
  grand: { name: 'Beide', from: 36, to: 84, chordBass: [48, 71] },
};

export interface TaskTone {
  /** interval token above the root ("1", "b3", "5" …) */
  token: string;
  note: SpelledPitch;
  midi: number;
  /** may be left out when "Quinte darf fehlen" is on */
  optional: boolean;
}

export interface Task {
  /** identifies the task independent of the octave, for statistics */
  id: string;
  kind: TaskKind;
  level: Level;
  /** ascending; tones[0] is the lowest (bass) note */
  tones: TaskTone[];
  /** note, lower interval note or chord root */
  root: SpelledNote;
  /** chords only */
  type?: ChordType;
  /** chords: 0 = root position, 1 = first inversion … */
  inversion: number;
  /** intervals: size in semitones */
  semitones?: number;
}

export interface GenOptions {
  level: Level;
  register: Register;
  /** black keys and accidentals (otherwise white keys / natural roots only) */
  accidentals: boolean;
  /** level 2: interval sizes in semitones (1–12) */
  intervals: number[];
  /** levels 3–4: chord type ids */
  chordTypes: string[];
  /** levels 3–4: also inversions */
  inversions: boolean;
}

export const INTERVAL_SIZES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;
/** short German labels for the interval chips */
export const INTERVAL_SHORT: Record<number, string> = {
  1: 'k2', 2: 'g2', 3: 'k3', 4: 'g3', 5: 'r4', 6: 'Tritonus', 7: 'r5', 8: 'k6', 9: 'g6', 10: 'k7', 11: 'g7', 12: 'Oktave',
};
/** interval tokens per size; the tritone can be an augmented fourth or a diminished fifth */
const INTERVAL_TOKENS: Record<number, string[]> = {
  1: ['b2'], 2: ['2'], 3: ['b3'], 4: ['3'], 5: ['4'], 6: ['#4', 'b5'], 7: ['5'], 8: ['b6'], 9: ['6'], 10: ['b7'], 11: ['7'], 12: ['8'],
};

export const TRIAD_TYPES = ['maj', 'min', 'dim', 'aug', 'sus2', 'sus4'];
export const SEVENTH_TYPES = ['7', 'maj7', 'm7', 'm7b5', 'dim7', 'mmaj7', '6', 'm6', '7sus4', 'aug7', 'maj7#5'];

export const DEFAULT_GEN: GenOptions = {
  level: 1,
  register: 'treble',
  accidentals: false,
  intervals: [...INTERVAL_SIZES],
  chordTypes: ['maj', 'min', 'dim', 'aug', '7', 'maj7', 'm7', 'm7b5', 'dim7'],
  inversions: true,
};

export type Rng = () => number;
const pick = <T>(xs: readonly T[], rng: Rng): T => xs[Math.floor(rng() * xs.length) % xs.length];
const range = (a: number, b: number) => Array.from({ length: Math.max(0, b - a + 1) }, (_, i) => a + i);

/** Natural, or randomly sharp or flat for a black key. */
function spellKey(midi: number, rng: Rng): SpelledNote {
  return spellWithPreference(mod(midi, 12), rng() < 0.5 ? 1 : -1);
}

const tone = (token: string, note: SpelledNote, midi: number, optional = false): TaskTone => ({
  token,
  note: withOctave(note, midi),
  midi,
  optional,
});

function noteTask(o: GenOptions, rng: Rng): Task | null {
  const { from, to } = REGISTERS[o.register];
  const keys = range(from, to).filter((m) => o.accidentals || !isBlackKey(m));
  const midi = pick(keys, rng);
  const note = spellKey(midi, rng);
  const t = tone('1', note, midi);
  return { id: `n:${midi}:${note.letter}${note.acc}`, kind: 'note', level: 1, tones: [t], root: note, inversion: 0 };
}

function intervalTask(o: GenOptions, rng: Rng): Task | null {
  const sizes = o.intervals.filter((s) => s >= 1 && s <= 12);
  if (!sizes.length) return null;
  const { from, to } = REGISTERS[o.register];
  const semis = pick(sizes, rng);
  const lows = range(from, to - semis).filter((m) => o.accidentals || !isBlackKey(m));
  if (!lows.length) return null;
  const low = pick(lows, rng);
  const lower = spellKey(low, rng);
  // a token whose upper note needs at most one accidental (and none without accidentals)
  const options = INTERVAL_TOKENS[semis]
    .map((token) => {
      const i = parseInterval(token);
      return { token, upper: transposeSpelled(lower, i.steps, i.semitones) };
    })
    .filter(({ upper }) => Math.abs(upper.acc) <= (o.accidentals ? 1 : 0));
  if (!options.length) return null;
  const { token, upper } = pick(options, rng);
  return {
    id: `i:${semis}:${lower.letter}${lower.acc}`,
    kind: 'interval',
    level: 2,
    tones: [tone('1', lower, low), tone(token, upper, low + semis)],
    root: lower,
    inversion: 0,
    semitones: semis,
  };
}

/** Close position of a chord: offsets above the lowest tone, for a given inversion. */
export function voicing(tokens: string[], inversion: number): { token: string; offset: number }[] {
  const order = [...tokens.slice(inversion), ...tokens.slice(0, inversion)];
  const out: { token: string; offset: number }[] = [];
  let prev = -1;
  const basePc = parseInterval(order[0]).pc;
  for (const token of order) {
    const pc = mod(parseInterval(token).pc - basePc, 12);
    let off = pc;
    while (off <= prev) off += 12;
    out.push({ token, offset: off });
    prev = off;
  }
  return out;
}

function chordTask(o: GenOptions, rng: Rng): Task | null {
  const level = o.level as 3 | 4;
  const types = o.chordTypes.map((id) => CHORD_TYPE_BY_ID.get(id)).filter((t): t is ChordType => !!t && t.level === level);
  if (!types.length) return null;
  const type = pick(types, rng);
  const tokens = chordTokens(type);
  const inversion = o.inversions ? Math.floor(rng() * tokens.length) % tokens.length : 0;
  const rootPcs = o.accidentals ? range(0, 11) : [0, 2, 4, 5, 7, 9, 11];
  const rootPc = pick(rootPcs, rng);
  const root = spellChordRoot(rootPc, type);
  const voice = voicing(tokens, inversion);
  const bassPc = mod(rootPc + parseInterval(voice[0].token).pc, 12);
  const [lo, hi] = REGISTERS[o.register].chordBass;
  const basses = range(lo, hi).filter((m) => mod(m, 12) === bassPc);
  if (!basses.length) return null;
  const bass = pick(basses, rng);
  const optional = new Set(type.optional ?? []);
  const tones = voice.map(({ token, offset }) => {
    const i = parseInterval(token);
    return tone(token, transposeSpelled(root, i.steps, i.semitones), bass + offset, optional.has(token));
  });
  return {
    id: `c:${type.id}:${root.letter}${root.acc}:${inversion}`,
    kind: 'chord',
    level,
    tones,
    root,
    type,
    inversion,
  };
}

/**
 * A random task for the options. `avoid` (usually the previous task's id) is not repeated when
 * there is any other choice.
 */
export function generateTask(o: GenOptions, rng: Rng = Math.random, avoid?: string): Task | null {
  const make = o.level === 1 ? noteTask : o.level === 2 ? intervalTask : chordTask;
  let fallback: Task | null = null;
  for (let attempt = 0; attempt < 60; attempt++) {
    const t = make(o, rng);
    if (!t) continue;
    if (t.id !== avoid) return t;
    fallback = t;
  }
  return fallback;
}

/** Keyboard section that shows every task of the options (from and to are C keys). */
export function keyboardRange(o: Pick<GenOptions, 'level' | 'register'>): { from: number; to: number } {
  const r = REGISTERS[o.register];
  if (o.level <= 2) return { from: r.from, to: r.to };
  return { from: r.chordBass[0], to: r.chordBass[1] + 13 };
}

// ---------------------------------------------------------------------------
// Evaluation

/**
 * 'classes': the right note names in any octave and order ·
 * 'inversion': additionally the right lowest note (inversion) ·
 * 'exact': exactly the shown keys
 */
export type CheckMode = 'classes' | 'inversion' | 'exact';

export interface CheckOptions {
  mode: CheckMode;
  /** optional chord tones (the fifth of seventh chords) may be left out */
  allowNoFifth: boolean;
}

export interface CheckResult {
  ok: boolean;
  /** expected tones that were not played */
  missing: TaskTone[];
  /** played keys that don't belong to the task (MIDI) */
  extra: number[];
  /** 'inversion' mode: the lowest played note is the wrong chord tone */
  wrongBass: boolean;
}

/** May this tone be left out? */
const omittable = (t: TaskTone, o: CheckOptions) => o.allowNoFifth && t.optional;

/** Evaluate keys played on MIDI or the screen keyboard. */
export function checkKeys(task: Task, played: readonly number[], o: CheckOptions): CheckResult {
  const keys = [...new Set(played)].sort((a, b) => a - b);
  if (o.mode === 'exact') {
    const want = new Set(task.tones.map((t) => t.midi));
    const missing = task.tones.filter((t) => !keys.includes(t.midi) && !omittable(t, o));
    const extra = keys.filter((m) => !want.has(m));
    return { ok: keys.length > 0 && !missing.length && !extra.length, missing, extra, wrongBass: false };
  }
  const pcs = new Set(keys.map((m) => mod(m, 12)));
  const want = new Set(task.tones.map((t) => mod(t.midi, 12)));
  const missing = firstPerClass(task.tones.filter((t) => !pcs.has(mod(t.midi, 12)) && !omittable(t, o)));
  const extra = keys.filter((m) => !want.has(mod(m, 12)));
  const wrongBass = o.mode === 'inversion' && keys.length > 0 && mod(keys[0], 12) !== mod(task.tones[0].midi, 12);
  return { ok: keys.length > 0 && !missing.length && !extra.length && !wrongBass, missing, extra, wrongBass };
}

function firstPerClass(tones: TaskTone[]): TaskTone[] {
  const seen = new Set<number>();
  return tones.filter((t) => {
    const pc = mod(t.midi, 12);
    if (seen.has(pc)) return false;
    seen.add(pc);
    return true;
  });
}

export type AttemptStatus = 'idle' | 'playing' | 'ok' | 'wrong';

/**
 * Checking keys held on a MIDI keyboard: solved as soon as the held keys fit. When every key is
 * released, all keys pressed so far are judged: a wrong key (or bass) is an error, while missing
 * notes keep the attempt open, so a chord can also be played as an arpeggio.
 */
export class KeyAttempt {
  private pressed = new Set<number>();
  status: AttemptStatus = 'idle';
  /** latest judgement; while 'playing' after a release it lists the notes still missing */
  result: CheckResult | null = null;
  /** the keys of that judgement */
  judged: number[] = [];

  reset(): void {
    this.pressed.clear();
    this.status = 'idle';
    this.result = null;
    this.judged = [];
  }

  update(held: readonly number[], task: Task, o: CheckOptions): AttemptStatus {
    if (this.status === 'ok') return this.status;
    if (held.length) {
      if (this.status === 'wrong') this.pressed.clear();
      for (const m of held) this.pressed.add(m);
      const r = checkKeys(task, held, o);
      if (r.ok) {
        this.status = 'ok';
        this.result = r;
        this.judged = [...held];
      } else this.status = 'playing';
      return this.status;
    }
    if (!this.pressed.size) return this.status;
    this.judged = [...this.pressed].sort((a, b) => a - b);
    const r = checkKeys(task, this.judged, o);
    this.result = r;
    if (r.ok) this.status = 'ok';
    else if (r.extra.length || !r.missing.length) {
      this.status = 'wrong';
      this.pressed.clear();
    } else this.status = 'playing';
    return this.status;
  }
}
