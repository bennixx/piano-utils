import { describe, expect, it } from 'vitest';
import type { PitchMessage } from '../audio/messages';
import { midiToFreq } from '../theory/notes';
import { LiveTuner, median } from './live';
import { deviationFromReference, stretchCents, targetFreq } from './reference';
import { CheckSession, SEQUENCES } from './session';
import { computeStats, deviations, formatCents, gradeFor } from './stats';
import { TuningStore } from './storage';

const pm = (freq: number, clarity = 0.97, rms = 0.05): PitchMessage => ({ type: 'pitch', freq, clarity, rms, time: 0 });
const detuned = (midi: number, cents: number, a4 = 440) => midiToFreq(midi, a4) * Math.pow(2, cents / 1200);

describe('Spreizkurve', () => {
  it('ist in der Mitte neutral und an den Rändern gespreizt', () => {
    expect(stretchCents(69, 'normal')).toBe(0);
    expect(stretchCents(21, 'normal')).toBeLessThan(-20);
    expect(stretchCents(108, 'normal')).toBeGreaterThan(20);
    expect(stretchCents(21, 'none')).toBe(0);
    expect(stretchCents(108, 'strong')).toBeGreaterThan(stretchCents(108, 'normal'));
  });
  it('ist monoton steigend', () => {
    for (let m = 22; m <= 108; m++) expect(stretchCents(m, 'normal')).toBeGreaterThanOrEqual(stretchCents(m - 1, 'normal'));
  });
  it('Zielfrequenz und Abweichung passen zusammen', () => {
    const f = targetFreq(100, 440, 'normal');
    const centsFromET = 1200 * Math.log2(f / midiToFreq(100));
    expect(deviationFromReference(100, centsFromET, 'normal')).toBeCloseTo(0, 6);
  });
});

describe('LiveTuner', () => {
  it('glättet und zeigt Abweichung', () => {
    const t = new LiveTuner();
    let r = null;
    for (const c of [8, 12, 10, 9, 11, 10, 10]) r = t.push(pm(detuned(57, c)), 440);
    expect(r!.midi).toBe(57);
    expect(r!.cents).toBeCloseTo(10, 0);
    expect(r!.spread).toBeLessThan(3);
  });
  it('springt nicht bei Grenzwerten hin und her', () => {
    const t = new LiveTuner();
    for (let i = 0; i < 5; i++) t.push(pm(detuned(60, 45)), 440);
    const r = t.push(pm(detuned(60, 52)), 440); // knapp über der Grenze
    expect(r!.midi).toBe(60);
  });
  it('median', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
  });
});

describe('CheckSession', () => {
  const run = (s: CheckSession, freq: number, frames: number) => {
    const events = [];
    for (let i = 0; i < frames; i++) {
      const e = s.push(pm(freq), 440);
      if (e) events.push(e);
    }
    return events;
  };

  it('misst eine Taste und geht weiter', () => {
    const s = new CheckSession([57, 58, 59]);
    expect(s.target).toBe(57);
    const events = run(s, detuned(57, -7.5), 30);
    const measured = events.find((e) => e.type === 'measured');
    expect(measured).toBeDefined();
    expect(s.results.get(57)!.cents).toBeCloseTo(-7.5, 1);
    expect(s.target).toBe(58);
  });

  it('meldet falsche Töne', () => {
    const s = new CheckSession([57]);
    const events = run(s, detuned(60, 0), 10);
    expect(events.some((e) => e.type === 'wrong' && e.heardMidi === 60)).toBe(true);
    expect(s.results.size).toBe(0);
  });

  it('verzeiht Oktavfehler im Bass', () => {
    const s = new CheckSession([28]);
    run(s, detuned(40, 5), 30);
    expect(s.results.get(28)!.cents).toBeCloseTo(5, 1);
  });

  it('überspringen, zurück und gezielt messen', () => {
    const s = new CheckSession([21, 22, 23]);
    s.skip();
    expect(s.target).toBe(22);
    s.previous();
    expect(s.target).toBe(21);
    s.focus(60);
    run(s, detuned(60, 3), 30);
    expect(s.results.has(60)).toBe(true);
  });

  it('übernimmt vorhandene Messungen', () => {
    const s = new CheckSession([21, 22], [{ midi: 21, cents: 1, spread: 0, samples: 12 }]);
    expect(s.target).toBe(22);
    expect(s.measuredCount).toBe(1);
  });

  it('Sequenzen', () => {
    expect(SEQUENCES.all.keys()).toHaveLength(88);
    expect(SEQUENCES.white.keys()).toHaveLength(52);
    expect(SEQUENCES.quick.keys()).toHaveLength(30);
  });
});

describe('Auswertung', () => {
  it('trennt Gesamtlage und Unreinheit', () => {
    const results = [60, 62, 64, 65, 67].map((midi, i) => ({ midi, cents: -20 + (i % 2 ? 2 : -2) }));
    const stats = computeStats(deviations(results, 'none'))!;
    expect(stats.mean).toBeCloseTo(-20.4, 1);
    expect(stats.spread).toBeLessThan(3);
    expect(stats.grade.label).toBe('sehr gut gestimmt');
  });
  it('listet nur deutliche Ausreißer', () => {
    const results = Array.from({ length: 11 }, (_, i) => ({ midi: 60 + i, cents: i === 2 ? 15 : 0 }));
    const stats = computeStats(deviations(results, 'none'))!;
    expect(stats.worst.map((w) => w.midi)).toEqual([62]);
  });
  it('formatiert Cent', () => {
    expect(formatCents(-0.03)).toBe('0.0 ct');
    expect(formatCents(2.25)).toBe('+2.3 ct');
    expect(formatCents(-7)).toBe('−7.0 ct');
  });
  it('Bewertungsstufen', () => {
    expect(gradeFor(2).level).toBe(0);
    expect(gradeFor(12).level).toBe(3);
    expect(gradeFor(30).level).toBe(4);
  });
});

describe('Speicher', () => {
  const mem = () => {
    const data = new Map<string, string>();
    return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) };
  };
  it('speichert, listet und löscht', () => {
    const store = new TuningStore(mem());
    const a = store.save({ date: '2026-01-01T10:00:00Z', name: 'A', a4: 440, sequence: 'all', results: [] });
    store.save({ date: '2026-02-01T10:00:00Z', name: 'B', a4: 440, sequence: 'all', results: [] });
    expect(store.list().map((c) => c.name)).toEqual(['B', 'A']);
    store.rename(a.id, 'Vorher');
    expect(store.list()[1].name).toBe('Vorher');
    store.remove(a.id);
    expect(store.list()).toHaveLength(1);
  });
  it('Entwurf', () => {
    const store = new TuningStore(mem());
    store.saveDraft({ a4: 440, sequence: 'quick', results: [{ midi: 21, cents: 1, spread: 0, samples: 1 }] });
    expect(store.loadDraft()!.results).toHaveLength(1);
    store.clearDraft();
    expect(store.loadDraft()).toBeNull();
  });
});
