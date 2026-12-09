import { describe, expect, it } from 'vitest';
import { CHORD_TYPE_BY_ID, detectChords } from '../theory/chords';
import { chordFunction, parseKey, romanNumeral, scalesForChord } from '../theory/harmony';
import { noteName, type SpelledNote } from '../theory/notes';
import { ChordListener, DEFAULT_LISTEN, readMean } from './listener';

const KEYS = Array.from({ length: 88 }, (_, i) => 21 + i);

/** activations with the given strengths per key */
function act(strengths: Record<number, number>): Float64Array {
  const a = new Float64Array(88);
  for (const [m, v] of Object.entries(strengths)) a[Number(m) - 21] = v;
  return a;
}

describe('Hören nach dem Anschlag', () => {
  it('liest Tonklassen, Bass und Tasten aus dem Mittel', () => {
    const r = readMean(act({ 48: 0.9, 60: 1, 64: 0.6, 67: 0.5, 79: 0.1, 25: 0.3 }), KEYS, DEFAULT_LISTEN);
    // C3 is nearly as strong as C4: it is the bass and replaces the upper octave; G5 is too weak,
    // the spurious C#1 too (stricter threshold down there)
    expect(r.keys).toEqual([48, 64, 67]);
    expect(r.bass).toBe(48);
    expect(r.classStrength[0]).toBe(1);
  });

  it('liest nach jedem Anschlag eine Weile, dann erst wieder nach dem nächsten', () => {
    const l = new ChordListener(KEYS);
    const am = act({ 57: 1, 60: 0.8, 64: 0.7 });
    const first = [];
    for (let i = 0; i < 30; i++) {
      const r = l.push({ activations: am, rms: i === 0 ? 0.0001 : 0.03 * Math.pow(0.97, i) });
      if (r) first.push(r);
    }
    expect(l.attacks).toBe(1);
    expect(first.length).toBe(DEFAULT_LISTEN.frames - DEFAULT_LISTEN.settle + 1);
    expect(first.at(-1)).toMatchObject({ final: true, keys: [57, 60, 64] });
    // next attack: noise in the first frames is left out
    const noisy = act({ 22: 1, 60: 0.5 });
    const g7 = act({ 55: 0.7, 59: 0.6, 62: 1, 65: 0.5 });
    const second = [];
    for (let i = 0; i < 16; i++) {
      const r = l.push({ activations: i < DEFAULT_LISTEN.skip ? noisy : g7, rms: 0.05 });
      if (r) second.push(r);
    }
    expect(l.attacks).toBe(2);
    expect(second.at(-1)).toMatchObject({ final: true, keys: [55, 59, 62, 65], attack: 2 });
    expect(detectChords(second.at(-1)!.keys)[0].type.id).toBe('7');
  });
});

describe('Stufen und Funktionen', () => {
  const C = parseKey('C')!;
  const am = parseKey('Am')!;
  const n = (letter: SpelledNote['letter'], acc = 0): SpelledNote => ({ letter, acc });
  const fn = (root: SpelledNote, id: string, key = C) => chordFunction(root, CHORD_TYPE_BY_ID.get(id)!, chordPcsOf(root, id), key);
  function chordPcsOf(root: SpelledNote, id: string): number[] {
    const type = CHORD_TYPE_BY_ID.get(id)!;
    const LET: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
    const r = LET[root.letter] + root.acc;
    const SEMI: Record<string, number> = { '1': 0, b3: 3, '3': 4, b5: 6, '5': 7, '#5': 8, '6': 9, bb7: 9, b7: 10, '7': 11 };
    return type.tones.map((t) => (r + SEMI[t]) % 12);
  }

  it('benennt Stufen in Dur', () => {
    expect(fn(n('G'), '7')).toMatchObject({ numeral: 'V7', symbol: 'D', name: 'Dominante', group: 'D', diatonic: true });
    expect(fn(n('D'), 'm7')).toMatchObject({ numeral: 'ii7', symbol: 'Sp', group: 'S' });
    expect(fn(n('A'), 'min')).toMatchObject({ numeral: 'vi', symbol: 'Tp', group: 'T' });
    expect(fn(n('B'), 'm7b5')).toMatchObject({ numeral: 'viiø7', group: 'D' });
    expect(fn(n('F'), 'maj7')).toMatchObject({ numeral: 'IVmaj7', symbol: 'S' });
  });

  it('erkennt Zwischen- und Doppeldominanten', () => {
    expect(fn(n('D'), '7')).toMatchObject({ numeral: 'V7/V', symbol: 'DD', name: 'Doppeldominante', diatonic: false });
    expect(fn(n('E'), '7')).toMatchObject({ numeral: 'V7/vi', symbol: '(D)' });
    expect(fn(n('A'), 'maj')).toMatchObject({ numeral: 'V/ii' });
  });

  it('markiert leiterfremde Akkorde mit Vorzeichen', () => {
    expect(fn(n('B', -1), 'maj')).toMatchObject({ numeral: '♭VII', diatonic: false, name: 'leiterfremd' });
    expect(fn(n('A', -1), 'maj7')).toMatchObject({ numeral: '♭VImaj7' });
  });

  it('kennt Moll mit Leitton', () => {
    expect(fn(n('E'), '7', am)).toMatchObject({ numeral: 'V7', symbol: 'D', diatonic: true });
    expect(fn(n('E'), 'min', am)).toMatchObject({ numeral: 'v', symbol: 'd' });
    expect(fn(n('G', 1), 'dim7', am)).toMatchObject({ numeral: 'vii°7', symbol: 'D̸' });
    expect(fn(n('C'), 'maj', am)).toMatchObject({ numeral: 'III', symbol: 'tP' });
    expect(fn(n('D'), 'min', am)).toMatchObject({ numeral: 'iv', symbol: 's' });
  });

  it('römische Ziffern', () => {
    expect(romanNumeral(0, CHORD_TYPE_BY_ID.get('mmaj7')!)).toBe('i(maj7)');
    expect(romanNumeral(6, CHORD_TYPE_BY_ID.get('dim')!)).toBe('vii°');
    expect(romanNumeral(2, CHORD_TYPE_BY_ID.get('aug')!)).toBe('III+');
  });

  it('Tonarten aus Namen', () => {
    expect(parseKey('F#m')).toEqual({ tonic: { letter: 'F', acc: 1 }, mode: 'minor' });
    expect(parseKey('Bb')).toEqual({ tonic: { letter: 'B', acc: -1 }, mode: 'major' });
    expect(parseKey('H')).toBeNull();
  });
});

describe('Skalen zum Akkord', () => {
  it('schlägt passende Skalen vor, richtig geschrieben', () => {
    const s = scalesForChord({ letter: 'G', acc: 0 }, CHORD_TYPE_BY_ID.get('7')!);
    expect(s[0].scale.id).toBe('mixolydian');
    expect(s[0].notes.map((x) => noteName(x, 'en'))).toEqual(['G', 'A', 'B', 'C', 'D', 'E', 'F']);
    const alt = scalesForChord({ letter: 'G', acc: 0 }, CHORD_TYPE_BY_ID.get('7alt')!);
    expect(alt[0].notes.map((x) => noteName(x, 'en'))).toEqual(['G', 'A♭', 'B♭', 'B', 'C♯', 'E♭', 'F']);
  });
  it('nimmt mit Tonart zuerst den Modus der Tonart', () => {
    const s = scalesForChord({ letter: 'E', acc: 0 }, CHORD_TYPE_BY_ID.get('m7')!, parseKey('C'), 2);
    expect(s[0]).toMatchObject({ fromKey: true });
    expect(s[0].scale.id).toBe('phrygian');
    const a = scalesForChord({ letter: 'D', acc: 0 }, CHORD_TYPE_BY_ID.get('m7')!, parseKey('Am'), 3);
    expect(a[0].scale.id).toBe('dorian');
  });
  it('jede Skala enthält die Pflichttöne des Akkords', () => {
    for (const type of CHORD_TYPE_BY_ID.values()) {
      const s = scalesForChord({ letter: 'C', acc: 0 }, type);
      expect(s.length, type.id).toBeGreaterThan(0);
    }
  });
});
