import { describe, expect, it } from 'vitest';
import {
  freqToNote,
  keySignature,
  midiNameBoth,
  midiToFreq,
  noteName,
  pitchName,
  spellMidi,
  transposeSpelled,
  type Key,
} from './notes';
import { chordSymbol, detectChords, inversionName, spellNotesForChord } from './chords';
import { intervalNameDe, parseInterval } from './intervals';

const n = (letter: 'C' | 'D' | 'E' | 'F' | 'G' | 'A' | 'B', acc = 0) => ({ letter, acc });

describe('Notennamen', () => {
  it('deutsch', () => {
    expect(noteName(n('C', 1))).toBe('Cis');
    expect(noteName(n('D', -1))).toBe('Des');
    expect(noteName(n('E', -1))).toBe('Es');
    expect(noteName(n('A', -1))).toBe('As');
    expect(noteName(n('B'))).toBe('H');
    expect(noteName(n('B', -1))).toBe('B');
    expect(noteName(n('B', -2))).toBe('Heses');
    expect(noteName(n('E', -2))).toBe('Eses');
    expect(noteName(n('F', 2))).toBe('Fisis');
    expect(noteName(n('E', 1))).toBe('Eis');
    expect(noteName(n('B', 1))).toBe('His');
  });
  it('international', () => {
    expect(noteName(n('B', -1), 'en')).toBe('B♭');
    expect(noteName(n('F', 1), 'en')).toBe('F♯');
    expect(noteName(n('B', -1), 'en', true)).toBe('Bb');
  });
  it('Oktaven', () => {
    expect(pitchName(spellMidi(60))).toBe('C4');
    expect(pitchName(spellMidi(21), 'en')).toBe('A0');
    expect(midiNameBoth(61)).toBe('Cis/Des');
    expect(midiNameBoth(70)).toBe('Ais/B');
  });
});

describe('Schreibweise', () => {
  it('transponiert diatonisch', () => {
    expect(transposeSpelled(n('E', -1), 2, 4)).toEqual(n('G'));
    expect(transposeSpelled(n('C', 1), 2, 4)).toEqual(n('E', 1));
    expect(transposeSpelled(n('C'), 6, 9)).toEqual(n('B', -2));
    expect(transposeSpelled(n('D'), 8, 14)).toEqual(n('E')); // None
  });
  it('Tonarten', () => {
    const d: Key = { tonic: n('D'), mode: 'major' };
    const des: Key = { tonic: n('D', -1), mode: 'major' };
    expect(keySignature(d)).toBe(2);
    expect(keySignature(des)).toBe(-5);
    expect(noteName(spellMidi(66, d))).toBe('Fis');
    expect(noteName(spellMidi(66, des))).toBe('Ges');
    const am: Key = { tonic: n('A'), mode: 'minor' };
    expect(noteName(spellMidi(68, am))).toBe('Gis'); // Leitton
  });
});

describe('Frequenz', () => {
  it('A4 und Abweichung', () => {
    expect(midiToFreq(69)).toBeCloseTo(440);
    expect(midiToFreq(69, 443)).toBeCloseTo(443);
    const r = freqToNote(440 * Math.pow(2, 10 / 1200));
    expect(r.midi).toBe(69);
    expect(r.cents).toBeCloseTo(10, 6);
    expect(freqToNote(27.5).midi).toBe(21);
  });
});

describe('Intervalle', () => {
  it('parst Tokens', () => {
    expect(parseInterval('b7').semitones).toBe(10);
    expect(parseInterval('#11').semitones).toBe(18);
    expect(parseInterval('bb7').semitones).toBe(9);
    expect(parseInterval('13').pc).toBe(9);
  });
  it('benennt Intervalle', () => {
    expect(intervalNameDe(7)).toBe('reine Quinte');
    expect(intervalNameDe(12)).toBe('Oktave');
    expect(intervalNameDe(16)).toBe('große Terz + Oktave');
  });
});

const best = (notes: number[], system: 'de' | 'en' = 'en', key?: Key) => {
  const c = detectChords(notes, key)[0];
  return c ? chordSymbol(c, system) : null;
};

describe('Akkorderkennung', () => {
  it('Dreiklänge', () => {
    expect(best([60, 64, 67])).toBe('C');
    expect(best([57, 60, 64])).toBe('Am');
    expect(best([59, 62, 65])).toBe('B°');
    expect(best([60, 64, 68])).toBe('C+');
    expect(best([60, 62, 67])).toBe('Csus2');
    expect(best([60, 65, 67])).toBe('Csus4');
  });
  it('Umkehrungen', () => {
    expect(best([64, 67, 72])).toBe('C/E');
    expect(best([55, 60, 64])).toBe('C/G');
    const c = detectChords([64, 67, 72])[0];
    expect(inversionName(c)).toContain('1. Umkehrung');
  });
  it('Vierklänge', () => {
    expect(best([60, 64, 67, 70])).toBe('C7');
    expect(best([60, 64, 67, 71])).toBe('Cmaj7');
    expect(best([62, 65, 69, 72])).toBe('Dm7');
    expect(best([60, 63, 66, 70])).toBe('Cm7♭5');
    expect(best([60, 63, 66, 69])).toBe('C°7');
    expect(best([60, 64, 67, 69])).toBe('C6');
    expect(best([57, 60, 64, 67])).toBe('Am7');
    expect(best([60, 64, 70])).toBe('C7'); // ohne Quinte
  });
  it('Alternativen werden angeboten', () => {
    const all = detectChords([60, 64, 67, 69]).map((c) => chordSymbol(c, 'en'));
    expect(all).toContain('Am7/C');
  });
  it('erweiterte und alterierte Akkorde', () => {
    expect(best([60, 64, 67, 70, 74])).toBe('C9');
    expect(best([60, 64, 67, 71, 74])).toBe('Cmaj9');
    expect(best([48, 64, 70, 75])).toBe('C7♯9');
    expect(best([48, 64, 70, 73])).toBe('C7♭9');
    expect(best([48, 64, 70, 74, 81])).toBe('C13');
    expect(best([60, 64, 67, 74])).toBe('Cadd9');
  });
  it('Slash-Akkord über fremdem Bass', () => {
    // D–C–E–G: D9sus4 ist gleichwertig zu C/D, beides muss angeboten werden
    const all = detectChords([50, 60, 64, 67]).map((c) => chordSymbol(c, 'en'));
    expect(all.slice(0, 4)).toContain('C/D');
    expect(all[0]).toBe('D9sus4');
    expect(best([50, 59, 64, 67])).toBe('Em7/D'); // Septime im Bass
    expect(best([50, 65, 69, 72])).toBe('Dm7'); // nicht F/D
  });
  it('wählt sinnvolle Schreibweise', () => {
    expect(best([61, 65, 68])).toBe('D♭');
    expect(best([61, 65, 68], 'de')).toBe('Des');
    expect(best([56, 59, 63])).toBe('G♯m');
    expect(best([63, 67, 70, 74], 'de')).toBe('Esmaj7');
    expect(best([59, 62, 66, 69], 'de')).toBe('Hm7');
    expect(best([58, 62, 65], 'de')).toBe('B');
  });
  it('Tonart beeinflusst Schreibweise', () => {
    const fisDur: Key = { tonic: n('F', 1), mode: 'major' };
    expect(best([66, 70, 73], 'en', fisDur)).toBe('F♯');
    const gesDur: Key = { tonic: n('G', -1), mode: 'major' };
    expect(best([66, 70, 73], 'en', gesDur)).toBe('G♭');
  });
  it('buchstabiert gespielte Noten passend zum Akkord', () => {
    const c = detectChords([63, 67, 70])[0];
    const names = spellNotesForChord([63, 67, 70], c).map((p) => pitchName(p, 'en'));
    expect(names).toEqual(['E♭4', 'G4', 'B♭4']);
  });
  it('braucht mindestens drei Tonklassen', () => {
    expect(detectChords([60, 64])).toEqual([]);
    expect(detectChords([60, 72, 84])).toEqual([]);
  });
});
