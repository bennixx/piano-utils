/**
 * Notes, spelling and naming.
 *
 * A note is either a raw MIDI number (pitch only) or a SpelledNote (letter + accidental),
 * which is needed for correct notation (Fis vs. Ges) and naming.
 */

export type Letter = 'C' | 'D' | 'E' | 'F' | 'G' | 'A' | 'B';
export const LETTERS: readonly Letter[] = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
/** Semitone offset of each natural letter from C. */
export const LETTER_PC: Readonly<Record<Letter, number>> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

export type NamingSystem = 'de' | 'en';

export interface SpelledNote {
  letter: Letter;
  /** -2 = double flat … +2 = double sharp */
  acc: number;
}

export interface SpelledPitch extends SpelledNote {
  /** Scientific octave: C4 = middle C (MIDI 60). Octave follows the letter, so B♯3 = MIDI 60. */
  octave: number;
}

export const mod = (n: number, m: number): number => ((n % m) + m) % m;

export function pitchClass(note: SpelledNote): number {
  return mod(LETTER_PC[note.letter] + note.acc, 12);
}

export function spelledToMidi(p: SpelledPitch): number {
  return (p.octave + 1) * 12 + LETTER_PC[p.letter] + p.acc;
}

/** Give a spelled note the octave that makes it sound at `midi` (pitch class must match). */
export function withOctave(note: SpelledNote, midi: number): SpelledPitch {
  const octave = Math.floor((midi - LETTER_PC[note.letter] - note.acc) / 12) - 1;
  return { ...note, octave };
}

/** Transpose a spelled note by a diatonic step count and a semitone count (an interval). */
export function transposeSpelled(note: SpelledNote, steps: number, semitones: number): SpelledNote {
  const li = LETTERS.indexOf(note.letter);
  const letter = LETTERS[mod(li + steps, 7)];
  const target = LETTER_PC[note.letter] + note.acc + semitones;
  // accidental = distance from the new letter's natural pitch, folded into -6…+6 (octave-independent)
  const acc = mod(target - LETTER_PC[letter] + 6, 12) - 6;
  return { letter, acc };
}

// ---------------------------------------------------------------------------
// Default spelling (no key context)

/** Common spelling per pitch class when nothing else is known. */
const DEFAULT_SPELLING: readonly SpelledNote[] = [
  { letter: 'C', acc: 0 },
  { letter: 'C', acc: 1 },
  { letter: 'D', acc: 0 },
  { letter: 'E', acc: -1 },
  { letter: 'E', acc: 0 },
  { letter: 'F', acc: 0 },
  { letter: 'F', acc: 1 },
  { letter: 'G', acc: 0 },
  { letter: 'A', acc: -1 },
  { letter: 'A', acc: 0 },
  { letter: 'B', acc: -1 },
  { letter: 'B', acc: 0 },
];

export function defaultSpelling(pc: number): SpelledNote {
  return DEFAULT_SPELLING[mod(pc, 12)];
}

/** Spell a pitch class preferring sharps (+1) or flats (-1). Naturals stay natural. */
export function spellWithPreference(pc: number, prefer: 1 | -1): SpelledNote {
  pc = mod(pc, 12);
  for (const letter of LETTERS) if (LETTER_PC[letter] === pc) return { letter, acc: 0 };
  for (const letter of LETTERS) if (mod(LETTER_PC[letter] + prefer, 12) === pc) return { letter, acc: prefer };
  return defaultSpelling(pc);
}

// ---------------------------------------------------------------------------
// Keys

export interface Key {
  tonic: SpelledNote;
  mode: 'major' | 'minor';
}

const MAJOR_STEPS = [0, 2, 4, 5, 7, 9, 11];
const MINOR_STEPS = [0, 2, 3, 5, 7, 8, 10];

/** The seven spelled scale notes of a key (natural minor for minor keys). */
export function keyScale(key: Key): SpelledNote[] {
  const steps = key.mode === 'major' ? MAJOR_STEPS : MINOR_STEPS;
  return steps.map((semi, i) => transposeSpelled(key.tonic, i, semi));
}

/** Number of sharps (>0) or flats (<0) in the key signature. */
export function keySignature(key: Key): number {
  return keyScale(key).reduce((sum, n) => sum + n.acc, 0);
}

/** Spell a pitch class in the context of a key. */
export function spellInKey(pc: number, key: Key): SpelledNote {
  pc = mod(pc, 12);
  const scale = keyScale(key);
  const inScale = scale.find((n) => pitchClass(n) === pc);
  if (inScale) return inScale;
  if (key.mode === 'minor') {
    // raised 6th and 7th of melodic/harmonic minor
    for (const deg of [5, 6]) {
      const raised = { ...scale[deg], acc: scale[deg].acc + 1 };
      if (pitchClass(raised) === pc) return raised;
    }
  }
  const sig = keySignature(key);
  return spellWithPreference(pc, sig < 0 ? -1 : 1);
}

export function spellPitchClass(pc: number, key?: Key | null): SpelledNote {
  return key ? spellInKey(pc, key) : defaultSpelling(pc);
}

export function spellMidi(midi: number, key?: Key | null): SpelledPitch {
  return withOctave(spellPitchClass(midi, key), midi);
}

// ---------------------------------------------------------------------------
// Naming

const EN_ACC: Record<number, string> = { [-2]: '𝄫', [-1]: '♭', 0: '', 1: '♯', 2: '𝄪' };
const EN_ACC_ASCII: Record<number, string> = { [-2]: 'bb', [-1]: 'b', 0: '', 1: '#', 2: '##' };

/** German note name: C, Cis, Des, Es, As, H, B (= B♭), Heses (= B𝄫), Eis, His … */
function germanName(n: SpelledNote): string {
  if (n.letter === 'B') {
    if (n.acc === 0) return 'H';
    if (n.acc === -1) return 'B';
    if (n.acc === -2) return 'Heses';
    return 'H' + 'is'.repeat(n.acc);
  }
  if (n.acc > 0) return n.letter + 'is'.repeat(n.acc);
  if (n.acc < 0) {
    // vowels contract: Es, As (Eses, Ases)
    const stem = n.letter === 'E' || n.letter === 'A' ? n.letter + 's' : n.letter + 'es';
    return stem + 'es'.repeat(-n.acc - 1);
  }
  return n.letter;
}

export function noteName(n: SpelledNote, system: NamingSystem = 'de', ascii = false): string {
  if (system === 'de') return germanName(n);
  return n.letter + (ascii ? EN_ACC_ASCII[n.acc] : EN_ACC[n.acc]);
}

export function pitchName(p: SpelledPitch, system: NamingSystem = 'de'): string {
  return noteName(p, system) + p.octave;
}

/** Name for a raw MIDI number, both enharmonic spellings for black keys (e.g. "Cis/Des"). */
export function midiNameBoth(midi: number, system: NamingSystem = 'de'): string {
  const pc = mod(midi, 12);
  const sharp = spellWithPreference(pc, 1);
  const flat = spellWithPreference(pc, -1);
  const a = noteName(sharp, system);
  const b = noteName(flat, system);
  return a === b ? a : `${a}/${b}`;
}

export function isBlackKey(midi: number): boolean {
  return [1, 3, 6, 8, 10].includes(mod(midi, 12));
}

// ---------------------------------------------------------------------------
// Frequency

export const A4_MIDI = 69;

export function midiToFreq(midi: number, a4 = 440): number {
  return a4 * Math.pow(2, (midi - A4_MIDI) / 12);
}

/** Fractional MIDI number for a frequency. */
export function freqToMidi(freq: number, a4 = 440): number {
  return A4_MIDI + 12 * Math.log2(freq / a4);
}

/** Nearest MIDI note and deviation in cents (-50 … +50). */
export function freqToNote(freq: number, a4 = 440): { midi: number; cents: number } {
  const m = freqToMidi(freq, a4);
  const midi = Math.round(m);
  return { midi, cents: (m - midi) * 100 };
}

export const PIANO_LOWEST = 21; // A0
export const PIANO_HIGHEST = 108; // C8

/** Parse a scientific pitch name like "C4", "F#3", "Bb2", "Ebb5" into a MIDI number. */
export function parseNote(name: string): number {
  const m = /^([A-Ga-g])(#{1,2}|b{1,2})?(-?\d)$/.exec(name.trim());
  if (!m) throw new Error(`Ungültiger Notenname: ${name}`);
  const letter = m[1].toUpperCase() as Letter;
  const acc = !m[2] ? 0 : m[2][0] === '#' ? m[2].length : -m[2].length;
  return spelledToMidi({ letter, acc, octave: Number(m[3]) });
}
