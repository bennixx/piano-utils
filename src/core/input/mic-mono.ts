/**
 * Turns the continuous pitch stream into note on/off events (one note at a time).
 * A note starts after it was stable for a few frames and ends when the tone fades or changes.
 */
import type { PitchMessage } from '../audio/messages';
import { freqToMidi } from '../theory/notes';
import type { NoteHub } from './hub';

export interface MonoTrackerOptions {
  minClarity: number;
  minRms: number;
  /** consecutive frames a pitch must be stable before note-on */
  stableFrames: number;
  /** frames of silence/unclear signal before note-off */
  releaseFrames: number;
}

export class MonoNoteTracker {
  private candidate = -1;
  private count = 0;
  private current = -1;
  private quiet = 0;
  opts: MonoTrackerOptions = { minClarity: 0.88, minRms: 0.004, stableFrames: 3, releaseFrames: 6 };

  constructor(
    private hub: NoteHub,
    private getA4: () => number,
  ) {}

  push(p: PitchMessage): void {
    const ok = p.freq > 0 && p.clarity >= this.opts.minClarity && p.rms >= this.opts.minRms;
    if (!ok) {
      this.count = 0;
      this.candidate = -1;
      if (this.current >= 0 && ++this.quiet >= this.opts.releaseFrames) this.release();
      return;
    }
    this.quiet = 0;
    const midi = Math.round(freqToMidi(p.freq, this.getA4()));
    if (midi === this.candidate) this.count++;
    else {
      this.candidate = midi;
      this.count = 1;
    }
    if (this.count >= this.opts.stableFrames && midi !== this.current) {
      this.release();
      this.current = midi;
      this.hub.noteOn(midi, 'mic', Math.min(1, p.rms * 10));
    }
  }

  release(): void {
    if (this.current >= 0) this.hub.noteOff(this.current, 'mic');
    this.current = -1;
  }
}
