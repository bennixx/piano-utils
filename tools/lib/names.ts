import { noteName, spellMidi } from '../../src/core/theory/notes';

/** English note name with octave, e.g. C#4 */
export function midiToName(m: number): string {
  const p = spellMidi(m);
  return noteName(p, 'en', true) + p.octave;
}
