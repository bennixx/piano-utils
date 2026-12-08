/**
 * Chord dictionary and chord recognition.
 */

import { parseInterval, intervalLabel } from './intervals';
import {
  type Key,
  type NamingSystem,
  type SpelledNote,
  type SpelledPitch,
  mod,
  noteName,
  pitchClass,
  spellInKey,
  spellPitchClass,
  spellWithPreference,
  defaultSpelling,
  transposeSpelled,
  withOctave,
} from './notes';

/**
 * Trainer difficulty level of a chord type:
 * 3 = triads, 4 = seventh chords, 5 = extended, 6 = altered / complex
 */
export type ChordLevel = 3 | 4 | 5 | 6;

export interface ChordType {
  id: string;
  /** symbol suffix after the root, e.g. "m7♭5" */
  suffix: string;
  /** German description */
  name: string;
  /** tones that must sound */
  tones: string[];
  /** tones that belong to the chord but may be left out */
  optional?: string[];
  level: ChordLevel;
  /** small extra ranking penalty for uncommon readings */
  rare?: boolean;
}

export const CHORD_TYPES: readonly ChordType[] = [
  // --- Dreiklänge
  { id: 'maj', suffix: '', name: 'Dur', tones: ['1', '3', '5'], level: 3 },
  { id: 'min', suffix: 'm', name: 'Moll', tones: ['1', 'b3', '5'], level: 3 },
  { id: 'dim', suffix: '°', name: 'vermindert', tones: ['1', 'b3', 'b5'], level: 3 },
  { id: 'aug', suffix: '+', name: 'übermäßig', tones: ['1', '3', '#5'], level: 3 },
  { id: 'sus2', suffix: 'sus2', name: 'Sekundvorhalt', tones: ['1', '2', '5'], level: 3 },
  { id: 'sus4', suffix: 'sus4', name: 'Quartvorhalt', tones: ['1', '4', '5'], level: 3 },
  // --- Vierklänge
  { id: '7', suffix: '7', name: 'Dominantseptakkord', tones: ['1', '3', 'b7'], optional: ['5'], level: 4 },
  { id: 'maj7', suffix: 'maj7', name: 'großer Septakkord', tones: ['1', '3', '7'], optional: ['5'], level: 4 },
  { id: 'm7', suffix: 'm7', name: 'Moll-Septakkord', tones: ['1', 'b3', 'b7'], optional: ['5'], level: 4 },
  { id: 'm7b5', suffix: 'm7♭5', name: 'halbvermindert', tones: ['1', 'b3', 'b5', 'b7'], level: 4 },
  { id: 'dim7', suffix: '°7', name: 'verminderter Septakkord', tones: ['1', 'b3', 'b5', 'bb7'], level: 4 },
  { id: 'mmaj7', suffix: 'm(maj7)', name: 'Moll mit großer Septime', tones: ['1', 'b3', '7'], optional: ['5'], level: 4 },
  { id: '6', suffix: '6', name: 'Dur mit Sexte', tones: ['1', '3', '6'], optional: ['5'], level: 4 },
  { id: 'm6', suffix: 'm6', name: 'Moll mit Sexte', tones: ['1', 'b3', '6'], optional: ['5'], level: 4 },
  { id: '7sus4', suffix: '7sus4', name: 'Septakkord mit Quartvorhalt', tones: ['1', '4', 'b7'], optional: ['5'], level: 4 },
  { id: 'aug7', suffix: '7♯5', name: 'übermäßiger Septakkord', tones: ['1', '3', '#5', 'b7'], level: 4 },
  { id: 'maj7#5', suffix: 'maj7♯5', name: 'übermäßig mit großer Septime', tones: ['1', '3', '#5', '7'], level: 4, rare: true },
  // --- Erweitert
  { id: 'add9', suffix: 'add9', name: 'Dur mit None', tones: ['1', '3', '9'], optional: ['5'], level: 5 },
  { id: 'madd9', suffix: 'm(add9)', name: 'Moll mit None', tones: ['1', 'b3', '9'], optional: ['5'], level: 5 },
  { id: '69', suffix: '6/9', name: 'Sexte und None', tones: ['1', '3', '6', '9'], optional: ['5'], level: 5 },
  { id: 'm69', suffix: 'm6/9', name: 'Moll mit Sexte und None', tones: ['1', 'b3', '6', '9'], optional: ['5'], level: 5 },
  { id: '9', suffix: '9', name: 'Dominant-Nonenakkord', tones: ['1', '3', 'b7', '9'], optional: ['5'], level: 5 },
  { id: 'maj9', suffix: 'maj9', name: 'großer Nonenakkord', tones: ['1', '3', '7', '9'], optional: ['5'], level: 5 },
  { id: 'm9', suffix: 'm9', name: 'Moll-Nonenakkord', tones: ['1', 'b3', 'b7', '9'], optional: ['5'], level: 5 },
  { id: '9sus4', suffix: '9sus4', name: 'Nonenakkord mit Quartvorhalt', tones: ['1', '4', 'b7', '9'], optional: ['5'], level: 5 },
  { id: '11', suffix: '11', name: 'Undezimenakkord', tones: ['1', 'b7', '9', '11'], optional: ['5'], level: 5 },
  { id: 'm11', suffix: 'm11', name: 'Moll-Undezimenakkord', tones: ['1', 'b3', 'b7', '11'], optional: ['5', '9'], level: 5 },
  { id: '13', suffix: '13', name: 'Dominant-Tredezimenakkord', tones: ['1', '3', 'b7', '13'], optional: ['5', '9'], level: 5 },
  { id: 'maj13', suffix: 'maj13', name: 'großer Tredezimenakkord', tones: ['1', '3', '7', '13'], optional: ['5', '9'], level: 5 },
  { id: 'm13', suffix: 'm13', name: 'Moll-Tredezimenakkord', tones: ['1', 'b3', 'b7', '13'], optional: ['5', '9', '11'], level: 5 },
  { id: 'maj7#11', suffix: 'maj7♯11', name: 'lydischer Akkord', tones: ['1', '3', '7', '#11'], optional: ['5', '9'], level: 5 },
  // --- Alteriert / komplex
  { id: '7b5', suffix: '7♭5', name: 'Septakkord mit tiefer Quinte', tones: ['1', '3', 'b5', 'b7'], level: 6 },
  { id: '7b9', suffix: '7♭9', name: 'Septakkord mit kleiner None', tones: ['1', '3', 'b7', 'b9'], optional: ['5'], level: 6 },
  { id: '7#9', suffix: '7♯9', name: 'Septakkord mit übermäßiger None', tones: ['1', '3', 'b7', '#9'], optional: ['5'], level: 6 },
  { id: '7#11', suffix: '7♯11', name: 'Septakkord mit übermäßiger Undezime', tones: ['1', '3', 'b7', '#11'], optional: ['5', '9'], level: 6 },
  { id: '7b13', suffix: '7♭13', name: 'Septakkord mit kleiner Tredezime', tones: ['1', '3', 'b7', 'b13'], optional: ['9'], level: 6 },
  { id: '7b9b13', suffix: '7♭9♭13', name: 'alterierter Dominantakkord', tones: ['1', '3', 'b7', 'b9', 'b13'], level: 6 },
  { id: '7#5#9', suffix: '7♯5♯9', name: 'alterierter Dominantakkord', tones: ['1', '3', '#5', 'b7', '#9'], level: 6 },
  { id: '13b9', suffix: '13♭9', name: 'Tredezimenakkord mit kleiner None', tones: ['1', '3', 'b7', 'b9', '13'], optional: ['5'], level: 6 },
  { id: '7alt', suffix: '7alt', name: 'alterierter Dominantakkord', tones: ['1', '3', 'b7', 'b9', '#9'], optional: ['#11', 'b13'], level: 6 },
  { id: 'mmaj9', suffix: 'm(maj9)', name: 'Moll mit großer Septime und None', tones: ['1', 'b3', '7', '9'], optional: ['5'], level: 6, rare: true },
];

export const CHORD_TYPE_BY_ID: ReadonlyMap<string, ChordType> = new Map(CHORD_TYPES.map((t) => [t.id, t]));

// ---------------------------------------------------------------------------

export interface ChordTone {
  token: string;
  label: string;
  note: SpelledNote;
  pc: number;
}

export interface ChordCandidate {
  root: SpelledNote;
  type: ChordType;
  /** set when the lowest note is not the root (inversion or foreign bass) */
  bass: SpelledNote | null;
  /** true when the bass note is not part of the chord ("C/D") */
  foreignBass: boolean;
  /** chord tones in chord order (sounding ones only) */
  tones: ChordTone[];
  /** optional tones that are left out */
  omitted: string[];
  /** token of the chord tone in the bass ("1", "3", "5", "b7" …), null for foreign bass */
  bassToken: string | null;
  /** lower = more likely */
  score: number;
}

/** All chord tones incl. optional ones, ascending from the root. */
export function chordTokens(t: ChordType): string[] {
  return [...t.tones, ...(t.optional ?? [])].sort((a, b) => parseInterval(a).semitones - parseInterval(b).semitones);
}

/** Spell the root so the chord needs few accidentals (Des-Dur rather than Cis-Dur). */
export function spellChordRoot(rootPc: number, type: ChordType, key?: Key | null): SpelledNote {
  if (key) return spellInKey(rootPc, key);
  const options = [defaultSpelling(rootPc), spellWithPreference(rootPc, 1), spellWithPreference(rootPc, -1)];
  let best = options[0];
  let bestCost = Infinity;
  for (const root of options) {
    const cost = chordTokens(type).reduce((sum, tok) => {
      const i = parseInterval(tok);
      const n = transposeSpelled(root, i.steps, i.semitones);
      return sum + Math.abs(n.acc) + (Math.abs(n.acc) > 1 ? 3 : 0);
    }, 0);
    if (cost < bestCost) {
      bestCost = cost;
      best = root;
    }
  }
  return best;
}

function matchType(intervalPcs: Set<number>, type: ChordType): { omitted: string[]; tokens: string[] } | null {
  const required = type.tones.map((t) => parseInterval(t).pc);
  for (const pc of required) if (!intervalPcs.has(pc)) return null;
  const optional = type.optional ?? [];
  const allowed = new Set([...required, ...optional.map((t) => parseInterval(t).pc)]);
  for (const pc of intervalPcs) if (!allowed.has(pc)) return null;
  const omitted = optional.filter((t) => !intervalPcs.has(parseInterval(t).pc));
  const tokens = chordTokens(type).filter((t) => !omitted.includes(t));
  return { omitted, tokens };
}

function scoreCandidate(type: ChordType, omitted: string[], inverted: boolean, foreignBass: boolean): number {
  let s = (type.level - 3) * 0.6 + CHORD_TYPES.indexOf(type) * 0.01;
  if (type.rare) s += 0.8;
  for (const o of omitted) s += o === '5' ? 0.4 : 0.9;
  if (inverted) s += 1.5;
  if (foreignBass) s += 3;
  return s;
}

/**
 * Recognise chords from sounding MIDI notes. Returns candidates sorted best first.
 * Needs at least three different pitch classes.
 */
export function detectChords(midiNotes: Iterable<number>, key?: Key | null): ChordCandidate[] {
  const notes = [...new Set(midiNotes)].sort((a, b) => a - b);
  if (notes.length === 0) return [];
  const bassPc = mod(notes[0], 12);
  const pcs = [...new Set(notes.map((n) => mod(n, 12)))];
  const results: ChordCandidate[] = [];

  const collect = (chordPcs: number[], foreignBass: boolean) => {
    if (chordPcs.length < 3) return;
    for (const rootPc of chordPcs) {
      const intervals = new Set(chordPcs.map((pc) => mod(pc - rootPc, 12)));
      for (const type of CHORD_TYPES) {
        const m = matchType(intervals, type);
        if (!m) continue;
        const root = spellChordRoot(rootPc, type, key);
        const tones: ChordTone[] = m.tokens.map((token) => {
          const i = parseInterval(token);
          const note = transposeSpelled(root, i.steps, i.semitones);
          return { token, label: intervalLabel(token), note, pc: pitchClass(note) };
        });
        let bass: SpelledNote | null = null;
        let bassToken: string | null = null;
        if (foreignBass) {
          bass = spellPitchClass(bassPc, key);
        } else if (bassPc !== rootPc) {
          const t = tones.find((x) => x.pc === bassPc)!;
          bass = t.note;
          bassToken = t.token;
        } else {
          bassToken = '1';
        }
        results.push({
          root,
          type,
          bass,
          foreignBass,
          tones,
          omitted: m.omitted,
          bassToken,
          score: scoreCandidate(type, m.omitted, bass !== null && !foreignBass, foreignBass),
        });
      }
    }
  };

  collect(pcs, false);
  // Slash chord over a foreign bass note: upper structure without the bass pitch class
  collect(
    pcs.filter((pc) => pc !== bassPc),
    true,
  );

  results.sort((a, b) => a.score - b.score);
  // drop duplicates (same symbol)
  const seen = new Set<string>();
  return results.filter((c) => {
    const k = chordSymbol(c, 'en');
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

export function chordSymbol(c: Pick<ChordCandidate, 'root' | 'type' | 'bass'>, system: NamingSystem = 'de'): string {
  const base = noteName(c.root, system) + c.type.suffix;
  return c.bass ? `${base}/${noteName(c.bass, system)}` : base;
}

/** German description of the bass position, e.g. "Grundstellung", "Terz im Bass". */
export function inversionName(c: ChordCandidate): string {
  if (c.foreignBass) return 'fremder Basston';
  switch (c.bassToken) {
    case '1':
      return 'Grundstellung';
    case '3':
    case 'b3':
      return '1. Umkehrung (Terz im Bass)';
    case '5':
    case 'b5':
    case '#5':
      return '2. Umkehrung (Quinte im Bass)';
    case 'b7':
    case '7':
    case 'bb7':
      return '3. Umkehrung (Septime im Bass)';
    default:
      return `${intervalLabel(c.bassToken ?? '')} im Bass`;
  }
}

/** Spell sounding MIDI notes according to a recognised chord (for notation and names). */
export function spellNotesForChord(midiNotes: number[], c: ChordCandidate | null, key?: Key | null): SpelledPitch[] {
  return midiNotes.map((midi) => {
    const pc = mod(midi, 12);
    const tone = c?.tones.find((t) => t.pc === pc)?.note ?? (c?.bass && pitchClass(c.bass) === pc ? c.bass : null);
    return withOctave(tone ?? spellPitchClass(pc, key), midi);
  });
}

/** Build the MIDI notes of a chord in close position from a root MIDI note (for trainer/lexicon). */
export function chordMidiNotes(rootMidi: number, type: ChordType, includeOptional = true): number[] {
  const tokens = includeOptional ? chordTokens(type) : [...type.tones];
  return tokens.map((t) => rootMidi + parseInterval(t).semitones).sort((a, b) => a - b);
}
