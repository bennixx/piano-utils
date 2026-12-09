/**
 * Harmony: what a chord does in a key (scale degree, function) and which scales fit it.
 */
import type { ChordType } from './chords';
import { parseInterval } from './intervals';
import { type Key, keyScale, LETTERS, mod, pitchClass, type SpelledNote, transposeSpelled } from './notes';

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];

const NUMERAL_SUFFIX: Record<string, string> = {
  dim: '°',
  dim7: '°7',
  m7b5: 'ø7',
  aug: '+',
  aug7: '+7',
  'maj7#5': '+maj7',
};

const isMinorType = (t: ChordType) => t.tones.includes('b3');

/** Roman numeral of a chord on a degree, e.g. "V7", "ii7", "viiø7", "♭VII". */
export function romanNumeral(degree: number, type: ChordType, accidental = 0): string {
  const base = isMinorType(type) ? ROMAN[degree].toLowerCase() : ROMAN[degree];
  const suffix = NUMERAL_SUFFIX[type.id] ?? (isMinorType(type) ? type.suffix.replace(/^m/, '') : type.suffix);
  const acc = accidental < 0 ? '♭'.repeat(-accidental) : '♯'.repeat(accidental);
  return acc + base + suffix;
}

export type FunctionGroup = 'T' | 'S' | 'D';

export interface ChordFunction {
  /** scale degree 0–6 by the root's letter */
  degree: number;
  /** the root differs from the scale note by this many semitones (♭VII: -1) */
  accidental: number;
  numeral: string;
  /** all chord tones belong to the key (minor: with the raised 6th and 7th) */
  diatonic: boolean;
  /** symbol of the function theory ("T", "Sp", "D", "DD", "(D)") */
  symbol: string | null;
  /** German name, e.g. "Subdominantparallele", "Zwischendominante zu ii" */
  name: string;
  group: FunctionGroup | null;
}

const MAJOR_FUNCTIONS: [string, string, FunctionGroup][] = [
  ['T', 'Tonika', 'T'],
  ['Sp', 'Subdominantparallele', 'S'],
  ['Dp', 'Dominantparallele', 'T'],
  ['S', 'Subdominante', 'S'],
  ['D', 'Dominante', 'D'],
  ['Tp', 'Tonikaparallele', 'T'],
  ['D̸', 'Dominante ohne Grundton', 'D'],
];
const MINOR_FUNCTIONS: [string, string, FunctionGroup][] = [
  ['t', 'Molltonika', 'T'],
  ['s', 'Subdominante (mit Sexte)', 'S'],
  ['tP', 'Tonikaparallele', 'T'],
  ['s', 'Mollsubdominante', 'S'],
  ['d', 'Molldominante', 'D'],
  ['sP', 'Subdominantparallele', 'S'],
  ['dP', 'Dominantparallele', 'D'],
];

/** Tones that belong to the key: the scale, in minor also the raised 6th and 7th. */
function keyPcs(key: Key): Set<number> {
  const scale = keyScale(key);
  const pcs = new Set(scale.map(pitchClass));
  if (key.mode === 'minor') {
    pcs.add(mod(pitchClass(scale[5]) + 1, 12));
    pcs.add(mod(pitchClass(scale[6]) + 1, 12));
  }
  return pcs;
}

/** dominant-like: major third and minor seventh, or a plain major triad */
const isDominantType = (t: ChordType) => (t.tones.includes('3') && t.tones.includes('b7')) || t.id === 'maj';

/**
 * Scale degree and function of a chord in a key. `chordPcs` are the sounding pitch classes (to
 * tell whether the chord belongs to the key).
 */
export function chordFunction(root: SpelledNote, type: ChordType, chordPcs: Iterable<number>, key: Key): ChordFunction {
  const scale = keyScale(key);
  const degree = mod(LETTERS.indexOf(root.letter) - LETTERS.indexOf(key.tonic.letter), 7);
  let accidental = mod(pitchClass(root) - pitchClass(scale[degree]) + 6, 12) - 6;
  const inKey = keyPcs(key);
  const diatonic = [...chordPcs].every((pc) => inKey.has(mod(pc, 12)));
  // minor: the leading-tone chord and the major dominant are counted as belonging to the key
  const raisedLeading = key.mode === 'minor' && (degree === 6 || degree === 5) && accidental === 1;
  if (raisedLeading) accidental = 0;
  const numeral = romanNumeral(degree, type, accidental);

  if (diatonic && accidental === 0) {
    if (key.mode === 'major') {
      const [symbol, name, group] = MAJOR_FUNCTIONS[degree];
      return { degree, accidental, numeral, diatonic, symbol, name, group };
    }
    if (degree === 4 && !isMinorType(type)) return { degree, accidental, numeral, diatonic, symbol: 'D', name: 'Dominante', group: 'D' };
    if (degree === 6 && raisedLeading)
      return { degree, accidental, numeral, diatonic, symbol: 'D̸', name: 'Dominante ohne Grundton', group: 'D' };
    const [symbol, name, group] = MINOR_FUNCTIONS[degree];
    return { degree, accidental, numeral, diatonic, symbol, name, group };
  }

  // secondary dominant: a dominant chord a fifth above a degree of the key
  if (isDominantType(type)) {
    const target = transposeSpelled(root, -4, -7);
    const targetDegree = mod(LETTERS.indexOf(target.letter) - LETTERS.indexOf(key.tonic.letter), 7);
    const targetInKey = pitchClass(scale[targetDegree]) === pitchClass(target);
    if (targetInKey && targetDegree !== 0) {
      const targetNumeral = ROMAN[targetDegree];
      const minorTarget = key.mode === 'major' ? [1, 2, 5].includes(targetDegree) : [0, 3, 4].includes(targetDegree);
      const tn = minorTarget ? targetNumeral.toLowerCase() : targetNumeral;
      const v = type.id === 'maj' ? 'V' : `V${type.suffix}`;
      if (targetDegree === 4)
        return { degree, accidental, numeral: `${v}/V`, diatonic: false, symbol: 'DD', name: 'Doppeldominante', group: 'D' };
      return { degree, accidental, numeral: `${v}/${tn}`, diatonic: false, symbol: '(D)', name: `Zwischendominante zu ${tn}`, group: null };
    }
  }
  return { degree, accidental, numeral, diatonic: false, symbol: null, name: diatonic ? 'leitereigen' : 'leiterfremd', group: null };
}

// ---------------------------------------------------------------------------
// Scales

export interface ScaleType {
  id: string;
  name: string;
  tones: string[];
}

export const SCALES: readonly ScaleType[] = [
  { id: 'ionian', name: 'Ionisch (Dur)', tones: ['1', '2', '3', '4', '5', '6', '7'] },
  { id: 'dorian', name: 'Dorisch', tones: ['1', '2', 'b3', '4', '5', '6', 'b7'] },
  { id: 'phrygian', name: 'Phrygisch', tones: ['1', 'b2', 'b3', '4', '5', 'b6', 'b7'] },
  { id: 'lydian', name: 'Lydisch', tones: ['1', '2', '3', '#4', '5', '6', '7'] },
  { id: 'mixolydian', name: 'Mixolydisch', tones: ['1', '2', '3', '4', '5', '6', 'b7'] },
  { id: 'aeolian', name: 'Äolisch (natürliches Moll)', tones: ['1', '2', 'b3', '4', '5', 'b6', 'b7'] },
  { id: 'locrian', name: 'Lokrisch', tones: ['1', 'b2', 'b3', '4', 'b5', 'b6', 'b7'] },
  { id: 'harmonic-minor', name: 'Harmonisch Moll', tones: ['1', '2', 'b3', '4', '5', 'b6', '7'] },
  { id: 'melodic-minor', name: 'Melodisch Moll', tones: ['1', '2', 'b3', '4', '5', '6', '7'] },
  { id: 'locrian-2', name: 'Lokrisch ♮2', tones: ['1', '2', 'b3', '4', 'b5', 'b6', 'b7'] },
  { id: 'lydian-aug', name: 'Lydisch übermäßig', tones: ['1', '2', '3', '#4', '#5', '6', '7'] },
  { id: 'lydian-dominant', name: 'Lydisch dominant', tones: ['1', '2', '3', '#4', '5', '6', 'b7'] },
  { id: 'mixolydian-b13', name: 'Mixolydisch ♭13', tones: ['1', '2', '3', '4', '5', 'b6', 'b7'] },
  { id: 'phrygian-dominant', name: 'Mixolydisch ♭9 ♭13 (HM5)', tones: ['1', 'b2', '3', '4', '5', 'b6', 'b7'] },
  { id: 'altered', name: 'Alteriert', tones: ['1', 'b2', 'b3', '3', '#4', 'b6', 'b7'] },
  { id: 'half-whole', name: 'Halbton-Ganzton', tones: ['1', 'b2', 'b3', '3', '#4', '5', '6', 'b7'] },
  { id: 'whole-half', name: 'Ganzton-Halbton', tones: ['1', '2', 'b3', '4', 'b5', 'b6', '6', '7'] },
  { id: 'whole-tone', name: 'Ganzton', tones: ['1', '2', '3', '#4', '#5', 'b7'] },
  { id: 'major-pent', name: 'Dur-Pentatonik', tones: ['1', '2', '3', '5', '6'] },
  { id: 'minor-pent', name: 'Moll-Pentatonik', tones: ['1', 'b3', '4', '5', 'b7'] },
];

const SCALE_BY_ID = new Map(SCALES.map((s) => [s.id, s]));

/** Scales that are commonly played over a chord type, most common first. */
const CHORD_SCALES: Record<string, string[]> = {
  maj: ['ionian', 'lydian', 'major-pent', 'mixolydian'],
  min: ['dorian', 'aeolian', 'phrygian', 'minor-pent'],
  dim: ['locrian', 'whole-half'],
  aug: ['whole-tone', 'lydian-aug'],
  sus2: ['mixolydian', 'ionian', 'major-pent'],
  sus4: ['mixolydian', 'dorian'],
  '7': ['mixolydian', 'lydian-dominant', 'half-whole', 'altered'],
  maj7: ['ionian', 'lydian'],
  m7: ['dorian', 'aeolian', 'phrygian', 'minor-pent'],
  m7b5: ['locrian', 'locrian-2'],
  dim7: ['whole-half'],
  mmaj7: ['melodic-minor', 'harmonic-minor'],
  '6': ['ionian', 'major-pent', 'lydian'],
  m6: ['dorian', 'melodic-minor'],
  '7sus4': ['mixolydian'],
  aug7: ['whole-tone', 'altered'],
  'maj7#5': ['lydian-aug'],
  add9: ['ionian', 'lydian', 'major-pent'],
  madd9: ['aeolian', 'dorian'],
  '69': ['major-pent', 'ionian', 'lydian'],
  m69: ['dorian', 'melodic-minor'],
  '9': ['mixolydian', 'lydian-dominant'],
  maj9: ['ionian', 'lydian'],
  m9: ['dorian', 'aeolian'],
  '9sus4': ['mixolydian'],
  '11': ['mixolydian'],
  m11: ['dorian', 'aeolian'],
  '13': ['mixolydian', 'lydian-dominant'],
  maj13: ['ionian', 'lydian'],
  m13: ['dorian'],
  'maj7#11': ['lydian'],
  '7b5': ['whole-tone', 'altered', 'lydian-dominant'],
  '7b9': ['half-whole', 'phrygian-dominant'],
  '7#9': ['altered', 'half-whole'],
  '7#11': ['lydian-dominant'],
  '7b13': ['mixolydian-b13', 'phrygian-dominant'],
  '7b9b13': ['phrygian-dominant', 'altered'],
  '7#5#9': ['altered'],
  '13b9': ['half-whole'],
  '7alt': ['altered'],
  mmaj9: ['melodic-minor'],
};

const MAJOR_MODES = ['ionian', 'dorian', 'phrygian', 'lydian', 'mixolydian', 'aeolian', 'locrian'];

export interface ScaleChoice {
  scale: ScaleType;
  notes: SpelledNote[];
  /** the scale is the key's own mode on this degree */
  fromKey: boolean;
}

/**
 * Scales that fit a chord (they contain all its tones), spelled from the root. With a key, the
 * key's own mode on the chord's degree comes first.
 */
export function scalesForChord(root: SpelledNote, type: ChordType, key?: Key | null, degree?: number): ScaleChoice[] {
  const ids = [...(CHORD_SCALES[type.id] ?? [])];
  let own: string | null = null;
  if (key && degree !== undefined) {
    own = MAJOR_MODES[mod(degree + (key.mode === 'minor' ? 5 : 0), 7)];
    const ownScale = SCALE_BY_ID.get(own)!;
    const ownNotes = ownScale.tones.map((t) => parseInterval(t).pc);
    const keyNotes = keyScale(key).map((n) => mod(pitchClass(n) - pitchClass(root), 12));
    // only when the mode really is the key's scale from this root
    if (ownNotes.every((pc) => keyNotes.includes(pc))) ids.unshift(own);
    else own = null;
  }
  const out: ScaleChoice[] = [];
  for (const id of new Set(ids)) {
    const scale = SCALE_BY_ID.get(id)!;
    const pcs = scale.tones.map((t) => parseInterval(t).pc);
    if (!type.tones.every((t) => pcs.includes(parseInterval(t).pc))) continue;
    out.push({
      scale,
      fromKey: id === own,
      notes: scale.tones.map((t) => {
        const i = parseInterval(t);
        return transposeSpelled(root, i.steps, i.semitones);
      }),
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Keys by name

/** Major and minor keys by the circle of fifths, as names for parseKey ("C", "Am", "F#m", "Bb"). */
export const MAJOR_KEY_NAMES = ['C', 'G', 'D', 'A', 'E', 'B', 'F#', 'F', 'Bb', 'Eb', 'Ab', 'Db'];
export const MINOR_KEY_NAMES = ['Am', 'Em', 'Bm', 'F#m', 'C#m', 'G#m', 'D#m', 'Dm', 'Gm', 'Cm', 'Fm', 'Bbm'];

/** "C" → C major, "F#m" → F sharp minor; null for anything else. */
export function parseKey(name: string | null | undefined): Key | null {
  const m = /^([A-G])(#|b)?(m)?$/.exec(name ?? '');
  if (!m) return null;
  return {
    tonic: { letter: m[1] as SpelledNote['letter'], acc: m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0 },
    mode: m[3] ? 'minor' : 'major',
  };
}
