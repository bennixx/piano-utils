/**
 * Free recognition of played notes over the microphone, for the chord recognizer.
 *
 * Unlike the trainer, nothing is expected here, so a single frame is not enough: after each attack
 * the detector's activations of the next frames are averaged (the attack itself is left out, and
 * the decaying sound later gets ambiguous). From the mean:
 *  - a pitch class sounds when its strongest key reaches a share of the strongest key overall,
 *  - per class the strongest key is taken (doubled octaves can't be told apart reliably),
 *  - the bass is the lowest key of a sounding class that is nearly as strong as its class; the
 *    detector often moves bass energy an octave up, so that key replaces the stronger upper octave.
 */
import { SIGNAL_RMS } from '../audio/levels';
import { AttackDetector } from '../input/attack';
import { mod } from '../theory/notes';

export interface ListenFrame {
  activations: ArrayLike<number>;
  rms: number;
}

export interface ListenOptions {
  /** attack: the level rises by this factor over the quietest of `riseFrames` recent frames */
  rise: number;
  riseFrames: number;
  /** frames right after the attack that are left out */
  skip: number;
  /** frames after the attack that are read (about 43 ms each) */
  frames: number;
  /** the first reading comes after this many frames */
  settle: number;
  /** a pitch class sounds from this share of the strongest key (mean over the frames) */
  classRel: number;
  /** keys below `lowKey` need `lowRel` instead (the attack leaves spurious energy down there) */
  lowKey: number;
  lowRel: number;
  /** bass: lowest key with at least this share of the strongest key … */
  bassFloor: number;
  /** … and this share of the strongest key of its class */
  bassClassRel: number;
}

/**
 * Tuned on recordings of an upright (tools/eval-chords.ts, 36 recordings up to four notes): pitch
 * classes right in 97 %, bass in 94 %, chord name in 95 % (root and type: 100 %), a chord after
 * another one in 100 %. First reading after ~0.25 s, final after ~0.5 s.
 */
export const DEFAULT_LISTEN: ListenOptions = {
  rise: 2,
  riseFrames: 6,
  skip: 3,
  frames: 12,
  settle: 6,
  classRel: 0.27,
  lowKey: 28,
  lowRel: 0.5,
  bassFloor: 0.05,
  bassClassRel: 0.8,
};

export interface Reading {
  /** recognised keys, ascending (one per pitch class) */
  keys: number[];
  /** lowest recognised key */
  bass: number | null;
  /** strength of every pitch class: share of the strongest key (0–1) */
  classStrength: number[];
  /** the reading window is complete: this reading stays until the next attack */
  final: boolean;
  /** number of the attack this reading belongs to */
  attack: number;
}

export class ChordListener {
  readonly opts: ListenOptions;
  attacks = 0;
  private onsets: AttackDetector;
  private sum: Float64Array | null = null;
  /** frames since the attack */
  private count = 0;
  /** frames that went into the sum */
  private used = 0;

  constructor(
    readonly keys: readonly number[],
    opts: Partial<ListenOptions> = {},
  ) {
    this.opts = { ...DEFAULT_LISTEN, ...opts };
    this.onsets = new AttackDetector(this.opts.rise, this.opts.riseFrames);
  }

  /** Feed the next analysis frame; returns a reading when there is a new one. */
  push(f: ListenFrame): Reading | null {
    if (this.onsets.push(f.rms)) {
      this.attacks++;
      this.count = 0;
      this.used = 0;
      this.sum = new Float64Array(this.keys.length);
    }
    if (!this.sum || this.count >= this.opts.frames) return null;
    this.count++;
    const final = this.count >= this.opts.frames;
    if (this.count > this.opts.skip && f.rms >= SIGNAL_RMS) {
      let max = 0;
      for (let i = 0; i < this.keys.length; i++) max = Math.max(max, f.activations[i]);
      if (max > 0) {
        for (let i = 0; i < this.keys.length; i++) this.sum[i] += f.activations[i] / max;
        this.used++;
      }
    }
    if (this.count < this.opts.settle || !this.used) return null;
    return readMean(this.sum, this.keys, this.opts, final, this.attacks);
  }

  reset(): void {
    this.onsets.reset();
    this.sum = null;
    this.count = 0;
    this.used = 0;
  }
}

/** Keys, bass and class strengths from summed activations. */
export function readMean(sum: ArrayLike<number>, keys: readonly number[], o: ListenOptions, final = true, attack = 0): Reading {
  let max = 0;
  for (let i = 0; i < keys.length; i++) max = Math.max(max, sum[i]);
  const classStrength = new Array<number>(12).fill(0);
  const strongest = new Array<number>(12).fill(-1);
  if (max <= 0) return { keys: [], bass: null, classStrength, final, attack };
  for (let i = 0; i < keys.length; i++) {
    const pc = mod(keys[i], 12);
    const v = sum[i] / max;
    if (keys[i] < o.lowKey && v < o.lowRel) continue;
    if (v > classStrength[pc]) {
      classStrength[pc] = v;
      strongest[pc] = keys[i];
    }
  }
  const sounding = (pc: number) => classStrength[pc] >= o.classRel;
  let bass: number | null = null;
  for (let i = 0; i < keys.length; i++) {
    const pc = mod(keys[i], 12);
    const v = sum[i] / max;
    if (keys[i] < o.lowKey && v < o.lowRel) continue;
    if (sounding(pc) && v >= o.bassFloor && v >= o.bassClassRel * classStrength[pc]) {
      bass = keys[i];
      break;
    }
  }
  const chosen = new Set<number>();
  for (let pc = 0; pc < 12; pc++) if (sounding(pc)) chosen.add(bass !== null && mod(bass, 12) === pc ? bass : strongest[pc]);
  const sorted = [...chosen].sort((a, b) => a - b);
  return { keys: sorted, bass: sorted[0] ?? null, classStrength, final, attack };
}
