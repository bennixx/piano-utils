import { describe, expect, it } from 'vitest';
import { keyScale, mod, pitchClass, spelledToMidi } from '../theory/notes';
import {
  describeTask,
  groupStats,
  pickTask,
  recordAnswer,
  summariseSession,
  TrainerStore,
  weakest,
  weight,
  type ItemStats,
  type TaskRecord,
} from './stats';
import {
  ALTERED_TYPES,
  DEFAULT_GEN,
  diatonicChord,
  EXTENDED_TYPES,
  keyboardRange,
  keyFromName,
  makeTask,
  REGISTERS,
  type GenOptions,
  type Task,
} from './tasks';

function seeded(seed = 1): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

function many(o: Partial<GenOptions>, n = 200, seed = 5): Task[] {
  const rng = seeded(seed);
  return Array.from({ length: n }, () => {
    const t = makeTask({ ...DEFAULT_GEN, ...o }, rng);
    expect(t).not.toBeNull();
    return t!;
  });
}

describe('Stufen 5 und 6', () => {
  it('erweiterte Akkorde: Grundstellung, richtig geschrieben, auf der Klaviatur', () => {
    for (const register of ['treble', 'bass', 'grand'] as const) {
      const o = { level: 5 as const, chordTypes: EXTENDED_TYPES, register, accidentals: true };
      const range = keyboardRange({ ...DEFAULT_GEN, ...o });
      for (const t of many(o)) {
        expect(t.inversion).toBe(0);
        expect(t.tones[0].token).toBe('1');
        expect(t.tones.every((x) => spelledToMidi(x.note) === x.midi)).toBe(true);
        expect(t.tones.at(-1)!.midi).toBeLessThanOrEqual(range.to);
        expect(t.tones[0].midi).toBeGreaterThanOrEqual(range.from);
      }
    }
  });
  it('Slash-Akkorde: Dur-Dreiklang über fremdem Basston', () => {
    const tasks = many({ level: 6, chordTypes: ['slash2'] }, 50);
    for (const t of tasks) {
      expect(t.slash).toBe(true);
      const [bass, ...triad] = t.tones;
      expect(mod(bass.midi - triad[0].midi, 12)).toBe(2);
      expect(triad.map((x) => mod(x.midi - triad[0].midi, 12))).toEqual([0, 4, 7]);
      expect(bass.midi).toBeLessThan(triad[0].midi);
      // F/G: the bass is written as G, not as F𝄪
      expect(Math.abs(bass.note.acc)).toBeLessThanOrEqual(1);
    }
  });
  it('alterierte Akkorde mit allen Tönen', () => {
    const tasks = many({ level: 6, chordTypes: ALTERED_TYPES.filter((id) => !id.startsWith('slash')) }, 100);
    expect(tasks.every((t) => t.tones.length >= 4)).toBe(true);
    expect(tasks.some((t) => t.tones.some((x) => x.optional))).toBe(true);
  });
});

describe('Tonarten', () => {
  const G = keyFromName('G')!;
  it('Einzelnoten nur aus der Tonleiter, in ihrer Schreibweise', () => {
    const scale = keyScale(G);
    for (const t of many({ level: 1, key: 'G', accidentals: false })) {
      const n = t.tones[0].note;
      expect(scale.some((s) => s.letter === n.letter && s.acc === n.acc)).toBe(true);
      expect(t.key).toEqual(G);
    }
    // F sharp occurs, F never
    const names = new Set(many({ level: 1, key: 'G' }).map((t) => `${t.root.letter}${t.root.acc}`));
    expect(names.has('F1')).toBe(true);
    expect(names.has('F0')).toBe(false);
  });
  it('Intervalle bleiben in der Tonart', () => {
    const scale = keyScale(keyFromName('Eb')!);
    for (const t of many({ level: 2, key: 'Eb', intervals: [3, 4, 6] })) {
      for (const x of t.tones) expect(scale.some((s) => s.letter === x.note.letter && s.acc === x.note.acc)).toBe(true);
    }
  });
  it('leitereigene Akkorde mit Stufe', () => {
    const C = keyFromName('C')!;
    expect([0, 1, 2, 3, 4, 5, 6].map((d) => diatonicChord(C, d, 3)!.type.id)).toEqual(['maj', 'min', 'min', 'maj', 'maj', 'min', 'dim']);
    expect([0, 1, 2, 3, 4, 5, 6].map((d) => diatonicChord(C, d, 4)!.type.id)).toEqual(['maj7', 'm7', 'm7', 'maj7', '7', 'm7', 'm7b5']);
    const tasks = many({ level: 4, key: 'Bb', chordTypes: ['7', 'm7', 'maj7', 'm7b5'] });
    const scale = keyScale(keyFromName('Bb')!);
    for (const t of tasks) {
      expect(t.degree).toBeDefined();
      expect(pitchClass(t.root)).toBe(pitchClass(scale[t.degree!]));
      for (const x of t.tones) expect(scale.some((s) => s.letter === x.note.letter && s.acc === x.note.acc)).toBe(true);
    }
    // only dominant sevenths chosen: always the fifth degree
    expect(new Set(many({ level: 4, key: 'Bb', chordTypes: ['7'] }, 30).map((t) => t.degree))).toEqual(new Set([4]));
  });
  it('ohne passenden Akkord gibt es keine Aufgabe', () => {
    expect(makeTask({ ...DEFAULT_GEN, level: 3, key: 'C', chordTypes: ['aug'] })).toBeNull();
  });
  it('Tonarten gelten nicht für Stufe 5', () => {
    expect(many({ level: 5, key: 'G', chordTypes: ['9'] }, 5).every((t) => !t.key)).toBe(true);
  });
});

describe('Statistik und Wiederholung', () => {
  it('Fehler senken die Sicherheit stark, richtige heben sie langsam', () => {
    const stats: ItemStats = {};
    recordAnswer(stats, 'a', false, null, 1);
    expect(stats.a.score).toBeLessThan(0.25);
    for (let i = 0; i < 6; i++) recordAnswer(stats, 'a', true, 1500, 2);
    expect(stats.a.score).toBeGreaterThan(0.9);
    expect(stats.a.n).toBe(7);
    expect(stats.a.right).toBe(6);
    expect(stats.a.ms).toBe(1500);
  });
  it('schwache Aufgaben wiegen mehr als neue, neue mehr als sichere', () => {
    const stats: ItemStats = {};
    recordAnswer(stats, 'weak', false, null);
    for (let i = 0; i < 5; i++) recordAnswer(stats, 'known', true, 1000);
    expect(weight(stats.weak)).toBeGreaterThan(weight(undefined));
    expect(weight(undefined)).toBeGreaterThan(weight(stats.known));
  });
  it('wählt schwache Aufgaben öfter', () => {
    const stats: ItemStats = {};
    recordAnswer(stats, 'n:60:C0', false, null);
    recordAnswer(stats, 'n:60:C0', false, null);
    for (const id of ['n:62:D0', 'n:64:E0', 'n:65:F0']) for (let i = 0; i < 5; i++) recordAnswer(stats, id, true, 900);
    const o: GenOptions = { ...DEFAULT_GEN, level: 1, register: 'treble' };
    const rng = seeded(9);
    // only four notes available
    const make = () => {
      const t = makeTask(o, rng)!;
      return ['n:60:C0', 'n:62:D0', 'n:64:E0', 'n:65:F0'].includes(t.id) ? t : null;
    };
    const fromFour = () => {
      for (;;) {
        const t = make();
        if (t) return t;
      }
    };
    let weak = 0;
    for (let i = 0; i < 400; i++) if (pickTask(fromFour, stats, [], rng)!.id === 'n:60:C0') weak++;
    // uniform would be a quarter
    expect(weak / 400).toBeGreaterThan(0.5);
    // but not right after itself
    let again = 0;
    for (let i = 0; i < 200; i++) if (pickTask(fromFour, stats, ['n:60:C0'], rng)!.id === 'n:60:C0') again++;
    expect(again / 200).toBeLessThan(0.15);
  });
  it('Namen für Aufgaben-Kennungen', () => {
    expect(describeTask('n:61:C1', 'de')).toBe('Cis4');
    expect(describeTask('n:61:D-1', 'en')).toBe('D♭4');
    expect(describeTask('i:3:E0', 'de')).toBe('kleine Terz von E');
    expect(describeTask('c:maj7:E-1:1', 'de')).toBe('Esmaj7 · 1. Umk.');
    expect(describeTask('s:2:F0', 'de')).toBe('F/G');
    expect(describeTask('s:b7:C0', 'en')).toBe('C/B♭');
  });
  it('fasst Akkordtypen zusammen und findet die schwächsten Aufgaben', () => {
    const stats: ItemStats = {};
    recordAnswer(stats, 'c:7:C0:0', false, null);
    recordAnswer(stats, 'c:7:C0:0', false, null);
    recordAnswer(stats, 'c:7:D0:0', true, 1000);
    recordAnswer(stats, 'c:m7:D0:0', true, 1000);
    recordAnswer(stats, 'n:60:C0', false, null);
    const groups = groupStats(stats, 4);
    expect(groups.map((g) => g.group).sort()).toEqual(['c:7', 'c:m7']);
    expect(groups.find((g) => g.group === 'c:7')!.n).toBe(3);
    expect(weakest(stats, 4).map((w) => w.id)).toEqual(['c:7:C0:0']);
  });
});

describe('Sessions', () => {
  it('Auswertung einer Session', () => {
    const recs: TaskRecord[] = [
      { id: 'a', outcome: 'right', ms: 1000 },
      { id: 'b', outcome: 'right', ms: 3000 },
      { id: 'c', outcome: 'wrong', ms: null },
      { id: 'd', outcome: 'skipped', ms: null },
      { id: 'c', outcome: 'wrong', ms: null },
      { id: 'e', outcome: 'right', ms: 2000 },
    ];
    const s = summariseSession(recs, { date: '2026-12-09T10:00:00.000Z', durationMs: 60000, level: 3, flow: 'count', check: 'classes', stopped: false });
    expect(s).toMatchObject({ tasks: 6, right: 3, wrong: 2, skipped: 1, avgMs: 2000, bestStreak: 2, mistakes: ['c'] });
  });
  it('speichert Statistik und Sessions', () => {
    const mem = new Map<string, string>();
    const storage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) };
    const store = new TrainerStore(storage);
    const stats: ItemStats = {};
    recordAnswer(stats, 'x', true, 500);
    store.saveStats(stats);
    expect(store.stats().x.right).toBe(1);
    const mk = (date: string) => summariseSession([{ id: 'x', outcome: 'right', ms: 1 }], { date, durationMs: 1, level: 1, flow: 'free', check: 'exact', stopped: false });
    store.addSession(mk('2026-12-01T10:00:00.000Z'));
    store.addSession(mk('2026-12-02T10:00:00.000Z'));
    expect(store.sessions().map((s) => s.date.slice(0, 10))).toEqual(['2026-12-02', '2026-12-01']);
    store.clear();
    expect(store.sessions()).toEqual([]);
    expect(store.stats()).toEqual({});
  });
});

describe('Klaviatur-Ausschnitt', () => {
  it('reicht für die gewählten Akkorde und endet auf C', () => {
    const r = keyboardRange({ level: 5, register: 'treble', chordTypes: ['13'], inversions: false });
    expect(r.from).toBe(REGISTERS.treble.chordBass[0]);
    expect(r.to % 12).toBe(0);
    expect(r.to).toBeGreaterThanOrEqual(71 + 21);
    expect(keyboardRange({ level: 3, register: 'treble', chordTypes: ['maj'], inversions: true })).toEqual({ from: 60, to: 84 });
  });
});
