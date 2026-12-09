/**
 * Notentrainer: tasks (what to play) and their evaluation (what was played).
 *
 * Levels: 1 single notes · 2 intervals · 3 triads · 4 seventh chords · 5 extended chords ·
 * 6 altered and slash chords. Every task carries its notes spelled correctly (Fis vs. Ges), so
 * notation and names follow from it, and a stable id for statistics.
 */
import { CHORD_TYPE_BY_ID, CHORD_TYPES, chordTokens, spellChordRoot, type ChordType } from '../theory/chords';
import { parseInterval } from '../theory/intervals';
import {
  isBlackKey,
  keyScale,
  mod,
  pitchClass,
  spellWithPreference,
  transposeSpelled,
  withOctave,
  type Key,
  type Letter,
  type SpelledNote,
  type SpelledPitch,
} from '../theory/notes';

export type Level = 1 | 2 | 3 | 4 | 5 | 6;
export type TaskKind = 'note' | 'interval' | 'chord';
export type Register = 'treble' | 'bass' | 'grand';

export const LEVELS: Record<Level, { kind: TaskKind; name: string }> = {
  1: { kind: 'note', name: 'Einzelnoten' },
  2: { kind: 'interval', name: 'Intervalle' },
  3: { kind: 'chord', name: 'Dreiklänge' },
  4: { kind: 'chord', name: 'Vierklänge' },
  5: { kind: 'chord', name: 'Erweiterte Akkorde' },
  6: { kind: 'chord', name: 'Alterierte & Slash-Akkorde' },
};

/** Note range per register for notes and intervals, and where the lowest chord tone may lie. */
export const REGISTERS: Record<Register, { name: string; from: number; to: number; chordBass: [number, number] }> = {
  treble: { name: 'Violinschlüssel', from: 60, to: 84, chordBass: [60, 71] },
  bass: { name: 'Bassschlüssel', from: 36, to: 60, chordBass: [48, 59] },
  grand: { name: 'Beide', from: 36, to: 84, chordBass: [48, 71] },
};

/** Major keys that can be chosen (levels 1–4). */
export const KEY_NAMES = ['C', 'G', 'D', 'A', 'E', 'B', 'F#', 'F', 'Bb', 'Eb', 'Ab', 'Db'] as const;

export function keyFromName(name: string | null | undefined): Key | null {
  const m = /^([A-G])(#|b)?$/.exec(name ?? '');
  if (!m) return null;
  return { tonic: { letter: m[1] as Letter, acc: m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0 }, mode: 'major' };
}

export interface TaskTone {
  /** interval token above the root ("1", "b3", "5" …) */
  token: string;
  note: SpelledPitch;
  midi: number;
  /** may be left out when "optional tones may be missing" is on (the fifth of a seventh chord …) */
  optional: boolean;
}

export interface Task {
  /** identifies the task independent of the octave (notes: with octave), for statistics */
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
  /** slash chords: the triad stands over this foreign bass note (tones[0]) */
  slash?: boolean;
  /** intervals: size in semitones */
  semitones?: number;
  /** task taken from a key: shown with its key signature; chords also as a scale degree (0–6) */
  key?: Key;
  degree?: number;
}

export interface GenOptions {
  level: Level;
  register: Register;
  /** black keys and accidentals (otherwise white keys / natural roots only); unused with a key */
  accidentals: boolean;
  /** level 2: interval sizes in semitones (1–12) */
  intervals: number[];
  /** levels 3–6: chord type ids (levels 6 also SLASH_TYPES) */
  chordTypes: string[];
  /** levels 3–4: also inversions */
  inversions: boolean;
  /** levels 1–4: a major key ("G", "Bb" …): notes from its scale, chords on its degrees; '' = none */
  key: string;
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

const typesOfLevel = (level: number) => CHORD_TYPES.filter((t) => t.level === level).map((t) => t.id);
export const TRIAD_TYPES = typesOfLevel(3);
export const SEVENTH_TYPES = typesOfLevel(4);
export const EXTENDED_TYPES = typesOfLevel(5);
/** a major triad over a foreign bass: a whole step above the root (F/G), a fourth (C/F), a whole step below (C/B♭) */
export const SLASH_TYPES: Record<string, string> = { slash2: '2', slash4: '4', slashb7: 'b7' };
export const ALTERED_TYPES = [...typesOfLevel(6), ...Object.keys(SLASH_TYPES)];

export function typesForLevel(level: Level): string[] {
  return level === 3 ? TRIAD_TYPES : level === 4 ? SEVENTH_TYPES : level === 5 ? EXTENDED_TYPES : level === 6 ? ALTERED_TYPES : [];
}

export const DEFAULT_GEN: GenOptions = {
  level: 1,
  register: 'treble',
  accidentals: false,
  intervals: [...INTERVAL_SIZES],
  chordTypes: [
    ...['maj', 'min', 'dim', 'aug'],
    ...['7', 'maj7', 'm7', 'm7b5', 'dim7'],
    ...['add9', 'madd9', '9', 'maj9', 'm9', '13'],
    ...['7b9', '7#9', '7#11', '7alt', 'slash2', 'slash4'],
  ],
  inversions: true,
  key: '',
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

const noteId = (n: SpelledNote) => `${n.letter}${n.acc}`;

/** The key of the options, if it applies to the level. */
function keyOf(o: GenOptions): Key | null {
  return o.level <= 4 ? keyFromName(o.key) : null;
}

function noteTask(o: GenOptions, rng: Rng): Task | null {
  const { from, to } = REGISTERS[o.register];
  const key = keyOf(o);
  const scale = key ? keyScale(key) : null;
  const keys = range(from, to).filter((m) => (scale ? scale.some((n) => pitchClass(n) === mod(m, 12)) : o.accidentals || !isBlackKey(m)));
  const midi = pick(keys, rng);
  const note = scale ? scale.find((n) => pitchClass(n) === mod(midi, 12))! : spellKey(midi, rng);
  const t = tone('1', note, midi);
  return { id: `n:${midi}:${noteId(note)}`, kind: 'note', level: 1, tones: [t], root: note, inversion: 0, ...(key ? { key } : {}) };
}

function intervalTask(o: GenOptions, rng: Rng): Task | null {
  const sizes = o.intervals.filter((s) => s >= 1 && s <= 12);
  if (!sizes.length) return null;
  const { from, to } = REGISTERS[o.register];
  const key = keyOf(o);
  const scale = key ? keyScale(key) : null;
  const inScale = (n: SpelledNote) => !scale || scale.some((x) => x.letter === n.letter && x.acc === n.acc);
  const semis = pick(sizes, rng);
  const lows = range(from, to - semis).filter((m) =>
    scale ? scale.some((n) => pitchClass(n) === mod(m, 12)) : o.accidentals || !isBlackKey(m),
  );
  if (!lows.length) return null;
  const low = pick(lows, rng);
  const lower = scale ? scale.find((n) => pitchClass(n) === mod(low, 12))! : spellKey(low, rng);
  // a token whose upper note needs at most one accidental (and none without accidentals), or lies in the key
  const options = INTERVAL_TOKENS[semis]
    .map((token) => {
      const i = parseInterval(token);
      return { token, upper: transposeSpelled(lower, i.steps, i.semitones) };
    })
    .filter(({ upper }) => (scale ? inScale(upper) : Math.abs(upper.acc) <= (o.accidentals ? 1 : 0)));
  if (!options.length) return null;
  const { token, upper } = pick(options, rng);
  return {
    id: `i:${semis}:${noteId(lower)}`,
    kind: 'interval',
    level: 2,
    tones: [tone('1', lower, low), tone(token, upper, low + semis)],
    root: lower,
    inversion: 0,
    semitones: semis,
    ...(key ? { key } : {}),
  };
}

/** Close position of a chord: offsets above the lowest tone, for a given inversion. */
export function voicing(tokens: string[], inversion: number): { token: string; offset: number }[] {
  const order = [...tokens.slice(inversion), ...tokens.slice(0, inversion)];
  return stack(order);
}

/** Tokens stacked upwards from the first one, each above the previous. */
function stack(order: string[]): { token: string; offset: number }[] {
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

/** Diatonic chord type from the semitone steps of stacked thirds. */
const STACKED: Record<string, string> = {
  '4,7': 'maj', '3,7': 'min', '3,6': 'dim', '4,8': 'aug',
  '4,7,11': 'maj7', '4,7,10': '7', '3,7,10': 'm7', '3,6,10': 'm7b5', '3,6,9': 'dim7', '3,7,11': 'mmaj7',
  '4,8,11': 'maj7#5', '4,8,10': 'aug7',
};

/** The chord on a degree of the key (triad on level 3, seventh chord on level 4). */
export function diatonicChord(key: Key, degree: number, level: 3 | 4): { root: SpelledNote; type: ChordType } | null {
  const scale = keyScale(key);
  const root = scale[degree];
  const steps = (level === 3 ? [2, 4] : [2, 4, 6]).map((d) => mod(pitchClass(scale[(degree + d) % 7]) - pitchClass(root), 12));
  const type = CHORD_TYPE_BY_ID.get(STACKED[steps.join(',')] ?? '');
  return type ? { root, type } : null;
}

function placeChord(o: GenOptions, rng: Rng, root: SpelledNote, voice: { token: string; offset: number }[], optional: Set<string>) {
  const bassPc = mod(pitchClass(root) + parseInterval(voice[0].token).pc, 12);
  const [lo, hi] = REGISTERS[o.register].chordBass;
  const basses = range(lo, hi).filter((m) => mod(m, 12) === bassPc);
  if (!basses.length) return null;
  const bass = pick(basses, rng);
  return voice.map(({ token, offset }) => {
    const i = parseInterval(token);
    return tone(token, transposeSpelled(root, i.steps, i.semitones), bass + offset, optional.has(token));
  });
}

function chordTask(o: GenOptions, rng: Rng): Task | null {
  const level = o.level as 3 | 4 | 5 | 6;
  const choices = o.chordTypes.filter((id) => (id in SLASH_TYPES ? level === 6 : CHORD_TYPE_BY_ID.get(id)?.level === level));
  if (!choices.length) return null;
  const rootPcs = o.accidentals ? range(0, 11) : [0, 2, 4, 5, 7, 9, 11];
  const choice = pick(choices, rng);

  if (choice in SLASH_TYPES) {
    const type = CHORD_TYPE_BY_ID.get('maj')!;
    const token = SLASH_TYPES[choice];
    const root = spellChordRoot(pick(rootPcs, rng), type);
    const tones = placeChord(o, rng, root, stack([token, '1', '3', '5']), new Set());
    if (!tones) return null;
    return { id: `s:${token}:${noteId(root)}`, kind: 'chord', level, tones, root, type, inversion: 0, slash: true };
  }

  const key = level <= 4 ? keyOf(o) : null;
  let type = CHORD_TYPE_BY_ID.get(choice)!;
  let root: SpelledNote;
  let degree: number | undefined;
  if (key) {
    degree = Math.floor(rng() * 7) % 7;
    const d = diatonicChord(key, degree, level as 3 | 4);
    // only the chosen chord types: in a major key e.g. the seventh degree is diminished
    if (!d || !choices.includes(d.type.id)) return null;
    ({ root, type } = d);
  } else root = spellChordRoot(pick(rootPcs, rng), type);
  const tokens = chordTokens(type);
  const inversion = o.inversions && level <= 4 ? Math.floor(rng() * tokens.length) % tokens.length : 0;
  const tones = placeChord(o, rng, root, voicing(tokens, inversion), new Set(type.optional ?? []));
  if (!tones) return null;
  return {
    id: `c:${type.id}:${noteId(root)}:${inversion}`,
    kind: 'chord',
    level,
    tones,
    root,
    type,
    inversion,
    ...(key ? { key, degree } : {}),
  };
}

/** Make a task for the options (null when the options allow none). */
export function makeTask(o: GenOptions, rng: Rng = Math.random): Task | null {
  const make = o.level === 1 ? noteTask : o.level === 2 ? intervalTask : chordTask;
  for (let attempt = 0; attempt < 60; attempt++) {
    const t = make(o, rng);
    if (t) return t;
  }
  return null;
}

/**
 * A random task for the options. `avoid` (usually the previous task's id) is not repeated when
 * there is any other choice.
 */
export function generateTask(o: GenOptions, rng: Rng = Math.random, avoid?: string): Task | null {
  let fallback: Task | null = null;
  for (let attempt = 0; attempt < 20; attempt++) {
    const t = makeTask(o, rng);
    if (!t) return fallback;
    if (t.id !== avoid) return t;
    fallback = t;
  }
  return fallback;
}

/** Largest distance between the lowest and highest tone of the chosen chords. */
function chordSpan(o: Pick<GenOptions, 'level' | 'chordTypes' | 'inversions'>): number {
  let span = 0;
  for (const id of o.chordTypes) {
    if (id in SLASH_TYPES) {
      if (o.level === 6) span = Math.max(span, stack([SLASH_TYPES[id], '1', '3', '5']).at(-1)!.offset);
      continue;
    }
    const t = CHORD_TYPE_BY_ID.get(id);
    if (!t || t.level !== o.level) continue;
    const tokens = chordTokens(t);
    const inversions = o.inversions && o.level <= 4 ? tokens.length : 1;
    for (let i = 0; i < inversions; i++) span = Math.max(span, voicing(tokens, i).at(-1)!.offset);
  }
  return span || 11;
}

/** Keyboard section that shows every task of the options (from and to are C keys). */
export function keyboardRange(o: Pick<GenOptions, 'level' | 'register' | 'chordTypes' | 'inversions'>): { from: number; to: number } {
  const r = REGISTERS[o.register];
  if (o.level <= 2) return { from: r.from, to: r.to };
  const top = r.chordBass[1] + chordSpan(o);
  return { from: r.chordBass[0], to: Math.ceil((top + 1) / 12) * 12 };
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
