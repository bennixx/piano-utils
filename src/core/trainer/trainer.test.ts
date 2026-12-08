import { describe, expect, it } from 'vitest';
import { inharmonicity, partialProfile, PolyDetector } from '../dsp/poly';
import { partialFreq } from '../dsp/spectrum';
import { CHORD_TYPE_BY_ID, chordMidiNotes } from '../theory/chords';
import { isBlackKey, midiToFreq, mod, spelledToMidi } from '../theory/notes';
import { stretchCents } from '../tuning/reference';
import { checkActivations, MicChecker } from './mic-check';
import {
  checkKeys,
  DEFAULT_GEN,
  generateTask,
  KeyAttempt,
  keyboardRange,
  REGISTERS,
  SEVENTH_TYPES,
  TRIAD_TYPES,
  voicing,
  type CheckOptions,
  type GenOptions,
  type Task,
} from './tasks';

/** deterministic random numbers */
function seeded(seed = 1): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

function many(o: Partial<GenOptions>, n = 300): Task[] {
  const rng = seeded(7);
  const out: Task[] = [];
  for (let i = 0; i < n; i++) {
    const t = generateTask({ ...DEFAULT_GEN, ...o }, rng);
    expect(t).not.toBeNull();
    out.push(t!);
  }
  return out;
}

const spelledRight = (t: Task) => t.tones.every((x) => spelledToMidi(x.note) === x.midi);

describe('Aufgaben', () => {
  it('Einzelnoten bleiben im Bereich und ohne Vorzeichen auf weißen Tasten', () => {
    for (const register of ['treble', 'bass', 'grand'] as const) {
      const tasks = many({ level: 1, register, accidentals: false });
      const { from, to } = REGISTERS[register];
      for (const t of tasks) {
        expect(t.tones).toHaveLength(1);
        expect(t.tones[0].midi).toBeGreaterThanOrEqual(from);
        expect(t.tones[0].midi).toBeLessThanOrEqual(to);
        expect(isBlackKey(t.tones[0].midi)).toBe(false);
        expect(spelledRight(t)).toBe(true);
      }
    }
  });
  it('mit Vorzeichen kommen schwarze Tasten in beiden Schreibweisen vor', () => {
    const tasks = many({ level: 1, accidentals: true }, 400);
    const black = tasks.filter((t) => isBlackKey(t.tones[0].midi));
    expect(black.length).toBeGreaterThan(50);
    expect(black.some((t) => t.root.acc === 1)).toBe(true);
    expect(black.some((t) => t.root.acc === -1)).toBe(true);
    expect(tasks.every(spelledRight)).toBe(true);
  });
  it('Intervalle haben die gewählte Größe und sind richtig geschrieben', () => {
    const tasks = many({ level: 2, intervals: [3, 6, 12], accidentals: true });
    for (const t of tasks) {
      expect([3, 6, 12]).toContain(t.semitones);
      expect(t.tones[1].midi - t.tones[0].midi).toBe(t.semitones);
      expect(spelledRight(t)).toBe(true);
      expect(t.tones.every((x) => Math.abs(x.note.acc) <= 1)).toBe(true);
      // a third is always written as a third (e.g. Gis–H, not As–H)
      if (t.semitones === 3) expect(t.tones[1].token).toBe('b3');
    }
    const naturals = many({ level: 2, intervals: [6], accidentals: false }, 50);
    expect(naturals.every((t) => t.tones.every((x) => x.note.acc === 0))).toBe(true);
  });
  it('Dreiklänge und Vierklänge: richtige Töne, Umkehrung im Bass, im Bereich der Klaviatur', () => {
    for (const [level, types] of [
      [3, TRIAD_TYPES],
      [4, SEVENTH_TYPES],
    ] as const) {
      for (const register of ['treble', 'bass', 'grand'] as const) {
        const o = { level, chordTypes: [...types], inversions: true, accidentals: true, register };
        const range = keyboardRange(o);
        const tasks = many(o, 200);
        for (const t of tasks) {
          const type = t.type!;
          const rootMidi = t.tones.find((x) => x.token === '1')!.midi;
          const want = chordMidiNotes(rootMidi, type).map((m) => mod(m, 12)).sort();
          expect(t.tones.map((x) => mod(x.midi, 12)).sort()).toEqual(want);
          expect(spelledRight(t)).toBe(true);
          // close position, ascending
          for (let i = 1; i < t.tones.length; i++) {
            expect(t.tones[i].midi - t.tones[i - 1].midi).toBeGreaterThan(0);
            expect(t.tones[i].midi - t.tones[i - 1].midi).toBeLessThan(12);
          }
          expect(t.tones[0].midi).toBeGreaterThanOrEqual(REGISTERS[register].chordBass[0]);
          expect(t.tones[0].midi).toBeLessThanOrEqual(REGISTERS[register].chordBass[1]);
          expect(t.tones[t.tones.length - 1].midi).toBeLessThanOrEqual(range.to);
        }
        expect(new Set(tasks.map((t) => t.inversion)).size).toBe(level === 3 ? 3 : 4);
      }
    }
  });
  it('Umkehrungen in enger Lage', () => {
    expect(voicing(['1', '3', '5'], 1)).toEqual([
      { token: '3', offset: 0 },
      { token: '5', offset: 3 },
      { token: '1', offset: 8 },
    ]);
    expect(voicing(['1', '3', '5', 'b7'], 3).map((v) => v.offset)).toEqual([0, 2, 6, 9]);
  });
  it('Quinte der Septakkorde ist als weglassbar markiert', () => {
    const t = many({ level: 4, chordTypes: ['7'] }, 5)[0];
    expect(t.tones.filter((x) => x.optional).map((x) => x.token)).toEqual(['5']);
  });
  it('wiederholt die vorige Aufgabe nicht', () => {
    const rng = seeded(3);
    const o: GenOptions = { ...DEFAULT_GEN, level: 3, chordTypes: ['maj'], inversions: false, accidentals: false };
    let prev = generateTask(o, rng)!;
    for (let i = 0; i < 50; i++) {
      const t = generateTask(o, rng, prev.id)!;
      expect(t.id).not.toBe(prev.id);
      prev = t;
    }
  });
});

/** C major, first inversion: E4 G4 C5 */
function cMajor6(): Task {
  const rng = seeded(1);
  for (;;) {
    const t = generateTask({ ...DEFAULT_GEN, level: 3, chordTypes: ['maj'], inversions: true, register: 'treble' }, rng)!;
    if (t.root.letter === 'C' && t.root.acc === 0 && t.inversion === 1) return t;
  }
}

describe('Bewertung', () => {
  const task = cMajor6();
  const classes: CheckOptions = { mode: 'classes', allowNoFifth: false };
  const inversion: CheckOptions = { mode: 'inversion', allowNoFifth: false };
  const exact: CheckOptions = { mode: 'exact', allowNoFifth: false };
  it('Aufgabe ist E4 G4 C5', () => {
    expect(task.tones.map((t) => t.midi)).toEqual([64, 67, 72]);
  });
  it('Tonklassen: Oktave und Lage sind egal', () => {
    expect(checkKeys(task, [48, 52, 55], classes).ok).toBe(true);
    expect(checkKeys(task, [52, 60, 67, 72], classes).ok).toBe(true);
  });
  it('meldet fehlende und falsche Töne', () => {
    const r = checkKeys(task, [64, 68, 72], classes);
    expect(r.ok).toBe(false);
    expect(r.missing.map((t) => t.token)).toEqual(['5']);
    expect(r.extra).toEqual([68]);
  });
  it('Umkehrung: der tiefste Ton muss stimmen', () => {
    expect(checkKeys(task, [52, 60, 67], inversion).ok).toBe(true);
    const r = checkKeys(task, [60, 64, 67], inversion);
    expect(r.ok).toBe(false);
    expect(r.wrongBass).toBe(true);
  });
  it('Exakt: genau die Tasten', () => {
    expect(checkKeys(task, [64, 67, 72], exact).ok).toBe(true);
    const r = checkKeys(task, [52, 67, 72], exact);
    expect(r.ok).toBe(false);
    expect(r.missing.map((t) => t.midi)).toEqual([64]);
    expect(r.extra).toEqual([52]);
  });
  it('Quinte darf fehlen', () => {
    const g7 = many({ level: 4, chordTypes: ['7'], inversions: false }, 1)[0];
    const noFifth = g7.tones.filter((t) => t.token !== '5').map((t) => t.midi);
    expect(checkKeys(g7, noFifth, exact).ok).toBe(false);
    expect(checkKeys(g7, noFifth, { mode: 'exact', allowNoFifth: true }).ok).toBe(true);
    expect(checkKeys(g7, g7.tones.map((t) => t.midi), { mode: 'exact', allowNoFifth: true }).ok).toBe(true);
  });
  it('MIDI: gelöst sobald die gehaltenen Tasten passen, sonst beim Loslassen bewertet', () => {
    const a = new KeyAttempt();
    expect(a.update([64], task, classes)).toBe('playing');
    expect(a.update([64, 67], task, classes)).toBe('playing');
    expect(a.update([64, 67, 72], task, classes)).toBe('ok');
    const b = new KeyAttempt();
    b.update([64], task, classes);
    b.update([64, 66], task, classes);
    expect(b.update([], task, classes)).toBe('wrong');
    expect(b.result!.extra).toEqual([66]);
    // arpeggio, one key after the other
    const c = new KeyAttempt();
    for (const m of [64, 67, 72]) {
      c.update([m], task, inversion);
      c.update([], task, inversion);
    }
    expect(c.status).toBe('ok');
  });
});

// ---------------------------------------------------------------------------
// Microphone

const SR = 48000;

function chord(keys: number[], length: number, gain = 0.05): Float64Array {
  const out = new Float64Array(length);
  keys.forEach((midi, j) => {
    const f0 = midiToFreq(midi) * Math.pow(2, stretchCents(midi, 'normal') / 1200);
    const B = inharmonicity(midi);
    const prof = partialProfile(midi, 30, 1);
    for (let n = 1; n <= 30; n++) {
      const f = partialFreq(f0, n, B);
      if (f > 9000) break;
      const a = gain * Math.pow(10, prof[n - 1] / 20);
      for (let i = 0; i < length; i++) out[i] += a * Math.sin((2 * Math.PI * f * i) / SR + n * 1.7 + j);
    }
  });
  return out;
}

describe('Prüfung über das Mikrofon', () => {
  const det = new PolyDetector(SR);
  const task = cMajor6();
  const o: CheckOptions = { mode: 'inversion', allowNoFifth: false };
  const act = (keys: number[]) => det.detect(chord(keys, 8192)).activations;

  it('bewertet einen Rahmen mit Umkehrung', () => {
    expect(checkActivations(task, act([64, 67, 72]), det.keys, o).ok).toBe(true);
    const r = checkActivations(task, act([60, 64, 67]), det.keys, o);
    expect(r.ok).toBe(false);
    expect(r.wrongBass).toBe(true);
    const m = checkActivations(task, act([64, 72]), det.keys, o);
    expect(m.missing.map((t) => t.token)).toEqual(['5']);
  });

  it('wartet auf einen Anschlag und löst dann', () => {
    const right = act([64, 67, 72]);
    const checker = new MicChecker(det.keys);
    // the same chord is still ringing from before: no attack, no solution
    for (let i = 0; i < 6; i++) checker.push({ activations: right, rms: 0.01 });
    checker.start(task, o);
    for (let i = 0; i < 20; i++) checker.push({ activations: right, rms: 0.01 * Math.pow(0.97, i) });
    expect(checker.status).toBe('waiting');
    // played again
    expect(checker.push({ activations: right, rms: 0.05 })).toBe('listening');
    checker.push({ activations: right, rms: 0.05 });
    expect(checker.push({ activations: right, rms: 0.05 })).toBe('ok');
  });

  it('meldet nach einer Weile, was falsch war', () => {
    const wrong = act([64, 68, 72]);
    const checker = new MicChecker(det.keys);
    checker.start(task, { mode: 'classes', allowNoFifth: false });
    checker.push({ activations: wrong, rms: 0.0001 });
    let status = checker.push({ activations: wrong, rms: 0.05 });
    for (let i = 0; i < 15; i++) status = checker.push({ activations: wrong, rms: 0.05 });
    expect(status).toBe('wrong');
    expect(checker.result!.missing.map((t) => t.token)).toEqual(['5']);
    expect(checker.result!.extra.map((m) => m % 12)).toEqual([8]);
  });

  it('kennt die Akkordtypen der Stufen', () => {
    for (const id of [...TRIAD_TYPES, ...SEVENTH_TYPES]) expect(CHORD_TYPE_BY_ID.get(id)).toBeDefined();
  });
});
