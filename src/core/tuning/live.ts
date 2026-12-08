/**
 * Smoothing for the live tuner display: median over the last frames, a note lock with hysteresis
 * (so the display doesn't flicker between neighbours) and a stability measure.
 */
import { SIGNAL_RMS } from '../audio/levels';
import { freqToMidi, midiToFreq } from '../theory/notes';

/** one measurement of the sounding tone (from the partial analysis, or the plain pitch detector) */
export interface PitchReading {
  freq: number;
  /** how trustworthy the reading is (0–1) */
  clarity: number;
  rms: number;
  /** inharmonicity of the string, when the partials were measured */
  B?: number;
}

export interface LiveReading {
  midi: number;
  /** deviation from equal temperament in cents */
  cents: number;
  freq: number;
  /** spread of the recent readings in cents (small = steady tone) */
  spread: number;
}

export function median(values: number[]): number {
  if (values.length === 0) return NaN;
  const s = [...values].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

export class LiveTuner {
  private recent: number[] = []; // fractional midi
  private lockedMidi = -1;
  private switchCount = 0;
  private silent = 0;
  /** share of the key in the detector's activation (readings from the partial analysis) */
  minClarity = 0.1;
  minRms = SIGNAL_RMS;
  /** readings arrive about every 43 ms */
  window = 5;

  push(p: PitchReading, a4: number): LiveReading | null {
    const ok = p.freq > 0 && p.clarity >= this.minClarity && p.rms >= this.minRms;
    if (!ok) {
      if (++this.silent > 8) this.reset();
      return null;
    }
    this.silent = 0;
    const m = freqToMidi(p.freq, a4);
    // a jump of more than half a tone starts a fresh window
    if (this.recent.length && Math.abs(m - median(this.recent)) > 0.5) this.recent = [];
    this.recent.push(m);
    if (this.recent.length > this.window) this.recent.shift();

    const med = median(this.recent);
    const nearest = Math.round(med);
    if (this.lockedMidi < 0) this.lockedMidi = nearest;
    else if (nearest !== this.lockedMidi) {
      // only switch when clearly beyond the boundary or for several frames
      if (Math.abs(med - this.lockedMidi) > 0.65 || ++this.switchCount >= 3) {
        this.lockedMidi = nearest;
        this.switchCount = 0;
      }
    } else this.switchCount = 0;

    const cents = (med - this.lockedMidi) * 100;
    const devs = this.recent.map((x) => Math.abs(x - med) * 100);
    return {
      midi: this.lockedMidi,
      cents,
      freq: midiToFreq(med, a4),
      spread: this.recent.length >= 3 ? median(devs) * 1.4826 : 99,
    };
  }

  reset() {
    this.recent = [];
    this.lockedMidi = -1;
    this.switchCount = 0;
  }
}
