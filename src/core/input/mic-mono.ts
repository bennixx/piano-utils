/**
 * Turns the continuous pitch stream into note on/off events (one note at a time).
 * A note starts after it was stable for a few frames and ends when the tone fades or changes.
 */
import type { PitchMessage } from '../audio/messages';
import { ONSET_RMS, SIGNAL_RMS, toDb } from '../audio/levels';
import { freqToMidi } from '../theory/notes';
import type { NoteHub } from './hub';

export interface MonoTrackerOptions {
  minClarity: number;
  /** a sounding note continues down to this level */
  minRms: number;
  /** a new note must reach this level */
  onsetRms: number;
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
  opts: MonoTrackerOptions = { minClarity: 0.88, minRms: SIGNAL_RMS, onsetRms: ONSET_RMS, stableFrames: 3, releaseFrames: 6 };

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
    if (midi !== this.current && p.rms < this.opts.onsetRms) {
      // too weak to start a note (e.g. the fading previous note or a resonating string)
      this.candidate = -1;
      this.count = 0;
      return;
    }
    if (midi === this.candidate) this.count++;
    else {
      this.candidate = midi;
      this.count = 1;
    }
    if (this.count >= this.opts.stableFrames && midi !== this.current) {
      this.release();
      this.current = midi;
      this.hub.noteOn(midi, 'mic', Math.min(1, Math.max(0.1, (toDb(p.rms) + 60) / 40)));
    }
  }

  release(): void {
    if (this.current >= 0) this.hub.noteOff(this.current, 'mic');
    this.current = -1;
  }
}
