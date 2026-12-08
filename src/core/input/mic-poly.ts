/**
 * Turns the polyphonic analysis into note on/off events. A key starts when it was heard in two of
 * the last three frames (single-frame glitches don't flash up) and ends after it was missing for
 * a few frames in a row.
 */
import type { PolyMessage } from '../audio/messages';
import type { NoteHub } from './hub';

export interface PolyTrackerOptions {
  /** share of the strongest key needed to count as heard */
  minStrength: number;
  /** frames (out of `window`) a key must be heard in before it starts */
  need: number;
  window: number;
  /** frames a sounding key may be missing before it ends */
  releaseFrames: number;
}

export class PolyNoteTracker {
  private recent: Set<number>[] = [];
  /** sounding keys → frames missing in a row */
  private sounding = new Map<number, number>();
  opts: PolyTrackerOptions = { minStrength: 0.25, need: 2, window: 3, releaseFrames: 4 };

  constructor(private hub: NoteHub) {}

  push(p: PolyMessage): void {
    const heard = new Set(p.notes.filter((n) => n.strength >= this.opts.minStrength).map((n) => n.midi));
    this.recent.push(heard);
    if (this.recent.length > this.opts.window) this.recent.shift();

    for (const [m, missing] of this.sounding) {
      if (heard.has(m)) this.sounding.set(m, 0);
      else if (missing + 1 >= this.opts.releaseFrames) {
        this.sounding.delete(m);
        this.hub.noteOff(m, 'mic');
      } else this.sounding.set(m, missing + 1);
    }
    for (const m of heard) {
      if (this.sounding.has(m)) continue;
      const count = this.recent.filter((s) => s.has(m)).length;
      if (count >= this.opts.need) {
        this.sounding.set(m, 0);
        this.hub.noteOn(m, 'mic');
      }
    }
  }

  releaseAll(): void {
    for (const m of this.sounding.keys()) this.hub.noteOff(m, 'mic');
    this.sounding.clear();
    this.recent = [];
  }
}
