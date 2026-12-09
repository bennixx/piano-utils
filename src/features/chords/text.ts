/** Texts of the chord recognizer. */
import { chordSymbol, detectChords, type ChordCandidate } from '../../core/theory/chords';
import { chordFunction } from '../../core/theory/harmony';
import { intervalLabel } from '../../core/theory/intervals';
import { type Key, keySignature, mod, type NamingSystem, noteName, spellMidi } from '../../core/theory/notes';

/** "G-Dur (1♯)", "fis-Moll (3♯)" */
export function keyLabel(key: Key, naming: NamingSystem): string {
  const n = noteName(key.tonic, naming);
  const name = key.mode === 'minor' ? `${naming === 'de' ? n.toLowerCase() : n}-Moll` : `${n}-Dur`;
  const sig = keySignature(key);
  return `${name}${sig ? ` (${Math.abs(sig)}${sig > 0 ? '♯' : '♭'})` : ''}`;
}

const OMITTED: Record<string, string> = { '5': 'Quinte', '9': 'None', '11': 'Undezime', '#11': 'übermäßige Undezime', b13: 'kleine Tredezime' };

/** "ohne Quinte", "ohne None und Quinte" */
export function omittedText(c: ChordCandidate): string {
  if (!c.omitted.length) return '';
  return `ohne ${c.omitted.map((t) => OMITTED[t] ?? intervalLabel(t)).join(' und ')}`;
}

/** Symbol and degree of stored keys, with the reading chosen back then. */
export function describeKeys(keys: number[], pick: number, key: Key | null, naming: NamingSystem): { symbol: string; numeral: string } {
  const cands = detectChords(keys, key);
  const c = cands[pick] ?? cands[0];
  if (!c) return { symbol: keys.map((m) => noteName(spellMidi(m, key), naming)).join(' '), numeral: '' };
  const numeral = key ? chordFunction(c.root, c.type, keys.map((m) => mod(m, 12)), key).numeral : '';
  return { symbol: chordSymbol(c, naming), numeral };
}
