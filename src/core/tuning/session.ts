/**
 * Stimmungs-Check: guides through a list of keys and measures each one.
 *
 * Per key: wait for a clear tone near the expected pitch, skip the attack (its pitch is a little
 * sharp), collect readings until they agree, store the median deviation from equal temperament.
 */
import type { PitchMessage } from '../audio/messages';
import { SIGNAL_RMS } from '../audio/levels';
import { freqToMidi, PIANO_HIGHEST, PIANO_LOWEST, isBlackKey } from '../theory/notes';
import { median } from './live';

export interface KeyMeasurement {
  midi: number;
  /** deviation from equal temperament (at the A4 used) in cents */
  cents: number;
  /** spread of the readings in cents */
  spread: number;
  samples: number;
}

export type SequenceId = 'all' | 'white' | 'quick';

export const SEQUENCES: Record<SequenceId, { label: string; keys: () => number[] }> = {
  all: { label: 'Alle 88 Tasten', keys: () => range(PIANO_LOWEST, PIANO_HIGHEST) },
  white: { label: 'Nur weiße Tasten (52)', keys: () => range(PIANO_LOWEST, PIANO_HIGHEST).filter((m) => !isBlackKey(m)) },
  quick: {
    label: 'Schnellcheck: jede kleine Terz (30)',
    keys: () => range(PIANO_LOWEST, PIANO_HIGHEST).filter((m) => (m - PIANO_LOWEST) % 3 === 0),
  },
};

function range(a: number, b: number): number[] {
  return Array.from({ length: b - a + 1 }, (_, i) => a + i);
}

export interface SessionOptions {
  minClarity: number;
  minRms: number;
  /** readings skipped at the start of a tone */
  settleFrames: number;
  /** readings needed for a result */
  needFrames: number;
  /** give up waiting for agreement after this many readings and take the median */
  maxFrames: number;
  /** readings agree when their spread is below this (cents) */
  tolerance: number;
}

export type SessionEvent =
  | { type: 'progress'; fraction: number }
  | { type: 'measured'; measurement: KeyMeasurement }
  | { type: 'wrong'; heardMidi: number };

export class CheckSession {
  readonly plan: number[];
  readonly results = new Map<number, KeyMeasurement>();
  /** key being measured, null when every key is done */
  target: number | null;
  opts: SessionOptions = { minClarity: 0.9, minRms: SIGNAL_RMS, settleFrames: 5, needFrames: 12, maxFrames: 60, tolerance: 3 };

  private samples: number[] = [];
  private settle = 0;
  private gap = 0;
  private wrong = 0;
  private lastMeasured = -1;

  constructor(plan: number[], existing?: Iterable<KeyMeasurement>) {
    this.plan = plan;
    if (existing) for (const m of existing) this.results.set(m.midi, m);
    this.target = this.nextOpen(-1);
  }

  get measuredCount(): number {
    return this.plan.filter((m) => this.results.has(m)).length;
  }

  get done(): boolean {
    return this.target === null;
  }

  /** Measure a specific key next (also keys outside the plan, e.g. to re-measure). */
  focus(midi: number) {
    this.target = midi;
    this.resetTone();
  }

  skip() {
    if (this.target === null) return;
    this.target = this.nextOpen(this.target);
    this.resetTone();
  }

  previous() {
    const from = this.target ?? this.plan[this.plan.length - 1] + 1;
    const before = this.plan.filter((m) => m < from);
    if (before.length) this.focus(before[before.length - 1]);
  }

  push(p: PitchMessage, a4: number): SessionEvent | null {
    const target = this.target;
    if (target === null) return null;
    const ok = p.freq > 0 && p.clarity >= this.opts.minClarity && p.rms >= this.opts.minRms;
    if (!ok) {
      if (++this.gap > 8) this.resetTone();
      return null;
    }
    this.gap = 0;
    let d = freqToMidi(p.freq, a4) - target;
    // tolerate octave errors of the detector (weak fundamental in the bass)
    if (Math.abs(d - 12) < 0.6) d -= 12;
    else if (Math.abs(d + 12) < 0.6) d += 12;

    if (Math.abs(d) > 0.6) {
      this.samples = [];
      this.settle = 0;
      const heard = Math.round(target + d);
      // the previous key may still be ringing; don't complain about that one
      if (heard !== this.lastMeasured && ++this.wrong >= 6) return { type: 'wrong', heardMidi: heard };
      return null;
    }
    this.wrong = 0;
    // treble tones fade within a fraction of a second: settle and measure faster there
    const treble = target >= 84;
    const settleFrames = treble ? Math.min(3, this.opts.settleFrames) : this.opts.settleFrames;
    const needFrames = treble ? Math.min(8, this.opts.needFrames) : this.opts.needFrames;
    if (++this.settle <= settleFrames) return { type: 'progress', fraction: 0 };

    this.samples.push(d * 100);
    const { maxFrames, tolerance } = this.opts;
    if (this.samples.length < needFrames) return { type: 'progress', fraction: this.samples.length / needFrames };

    const recent = this.samples.slice(-needFrames);
    const med = median(recent);
    const spread = median(recent.map((c) => Math.abs(c - med))) * 1.4826;
    if (spread > tolerance && this.samples.length < maxFrames) return { type: 'progress', fraction: 0.95 };

    const measurement: KeyMeasurement = { midi: target, cents: med, spread, samples: recent.length };
    this.results.set(target, measurement);
    this.lastMeasured = target;
    this.target = this.nextOpen(target);
    this.resetTone();
    return { type: 'measured', measurement };
  }

  private resetTone() {
    this.samples = [];
    this.settle = 0;
    this.gap = 0;
    this.wrong = 0;
  }

  /** next unmeasured key of the plan after `after`, wrapping around once */
  private nextOpen(after: number): number | null {
    const open = this.plan.filter((m) => !this.results.has(m));
    return open.find((m) => m > after) ?? open[0] ?? null;
  }
}
