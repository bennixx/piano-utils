/**
 * Checking a task over the microphone.
 *
 * The polyphonic detector delivers activations per key about every 43 ms. Checking them against the
 * expected notes is more reliable than free recognition (see dsp/verify.ts). On top:
 *  - only sound after a new attack counts, so the chord of the previous task, still ringing, is
 *    not judged against the new one,
 *  - a task is solved when most of the latest frames fit,
 *  - "wrong" is reported only after the sound had some time to settle.
 */
import { ONSET_RMS, SIGNAL_RMS } from '../audio/levels';
import { DEFAULT_VERIFY, verifyChord, type VerifyMode, type VerifyOptions } from '../dsp/verify';
import { mod } from '../theory/notes';
import type { CheckOptions, CheckResult, Task, TaskTone } from './tasks';

/**
 * Which key is the lowest note? The detector often moves part of a bass note's energy to the octave
 * above, so a key counts when it reaches `floor` of the strongest key and `classRel` of the
 * strongest key of its own pitch class.
 */
export interface BassOptions {
  floor: number;
  classRel: number;
}

export const DEFAULT_BASS: BassOptions = { floor: 0.05, classRel: 0.8 };

/**
 * Evaluate one frame of activations. 'classes' and 'inversion' compare pitch classes; 'inversion'
 * also needs the lowest sounding chord tone to be the expected bass note.
 */
export function checkActivations(
  task: Task,
  activations: ArrayLike<number>,
  keys: readonly number[],
  o: CheckOptions,
  verify: Record<VerifyMode, VerifyOptions> = DEFAULT_VERIFY,
  bass: BassOptions = DEFAULT_BASS,
): CheckResult {
  const mode: VerifyMode = o.mode === 'exact' ? 'keys' : 'classes';
  const vo = verify[mode];
  const skip = (t: TaskTone) => o.allowNoFifth && t.optional;
  const required = task.tones.filter((t) => !skip(t));
  const r = verifyChord(activations, keys, required.map((t) => t.midi), mode, vo);
  // a left-out tone that was played anyway is no error
  const allowed = new Set(task.tones.map((t) => (mode === 'keys' ? t.midi : mod(t.midi, 12))));
  const extraIds = r.extra.filter((x) => !allowed.has(x));
  const missing = r.missing.map((x) => required.find((t) => (mode === 'keys' ? t.midi : mod(t.midi, 12)) === x)!).filter(Boolean);
  const extra = mode === 'keys' ? extraIds : extraIds.map((pc) => strongestOfClass(activations, keys, pc));

  let wrongBass = false;
  if (o.mode === 'inversion' && !missing.length) {
    const max = maxOf(activations);
    const classMax = new Array<number>(12).fill(0);
    keys.forEach((m, i) => (classMax[mod(m, 12)] = Math.max(classMax[mod(m, 12)], activations[i])));
    const want = new Set(task.tones.map((t) => mod(t.midi, 12)));
    const lowest = keys.findIndex((m, i) => {
      const pc = mod(m, 12);
      return want.has(pc) && activations[i] >= bass.floor * max && activations[i] >= bass.classRel * classMax[pc];
    });
    wrongBass = lowest >= 0 && mod(keys[lowest], 12) !== mod(task.tones[0].midi, 12);
  }
  return { ok: !missing.length && !extra.length && !wrongBass, missing, extra, wrongBass };
}

function maxOf(xs: ArrayLike<number>): number {
  let m = 0;
  for (let i = 0; i < xs.length; i++) m = Math.max(m, xs[i]);
  return m;
}

function strongestOfClass(activations: ArrayLike<number>, keys: readonly number[], pc: number): number {
  let best = -1;
  keys.forEach((m, i) => {
    if (mod(m, 12) === pc && (best < 0 || activations[i] > activations[best])) best = i;
  });
  return keys[best];
}

export interface MicFrame {
  activations: ArrayLike<number>;
  rms: number;
}

export type MicStatus = 'waiting' | 'listening' | 'ok' | 'wrong';

export interface MicCheckOptions {
  /** an attack: the level rises by this factor over the quietest of the recent frames */
  rise: number;
  /** frames that make up "recent" for the attack detection */
  riseFrames: number;
  /** solved when `need` of the last `window` frames after the attack fit */
  need: number;
  window: number;
  /** frames after the attack before a wrong result is reported (about 43 ms each) */
  wrongAfter: number;
  /** later frames can't solve the task any more: the decaying sound gets ambiguous */
  maxFrames: number;
  bassFloor: number;
  bassClassRel: number;
}

/**
 * Measured on recordings of an upright (tools/eval-trainer.ts, chords up to four notes): correctly
 * played tasks are solved in 98 % (note names), 94 % (inversion) and 91 % (exact keys), about
 * 0.25 s after the attack; changed tasks (a note a semitone off, a note more or less, another
 * inversion) are rejected in 94–96 %.
 */
export const DEFAULT_MIC_CHECK: MicCheckOptions = {
  rise: 2,
  riseFrames: 6,
  need: 3,
  window: 4,
  wrongAfter: 12,
  maxFrames: 12,
  bassFloor: DEFAULT_BASS.floor,
  bassClassRel: DEFAULT_BASS.classRel,
};

export class MicChecker {
  readonly opts: MicCheckOptions;
  status: MicStatus = 'waiting';
  /** latest summarised result (for feedback), null before anything was heard */
  result: CheckResult | null = null;
  private task: Task | null = null;
  private check: CheckOptions = { mode: 'classes', allowNoFifth: false };
  private levels: number[] = [];
  private results: CheckResult[] = [];
  private attacked = false;
  /** the attack condition held in the previous frame (the level rises over several frames) */
  private rising = false;
  /** number of attacks seen (for tests and evaluation) */
  attacks = 0;

  constructor(
    readonly keys: readonly number[],
    opts: Partial<MicCheckOptions> = {},
    readonly verify: Record<VerifyMode, VerifyOptions> = DEFAULT_VERIFY,
  ) {
    this.opts = { ...DEFAULT_MIC_CHECK, ...opts };
  }

  /** Start checking a new task: sound before the next attack is ignored. */
  start(task: Task, check: CheckOptions): void {
    this.task = task;
    this.check = check;
    this.status = 'waiting';
    this.result = null;
    this.results = [];
    this.attacked = false;
  }

  push(f: MicFrame): MicStatus {
    const recent = this.levels.length ? Math.min(...this.levels) : 0;
    this.levels.push(f.rms);
    if (this.levels.length > this.opts.riseFrames) this.levels.shift();
    if (!this.task || this.status === 'ok') {
      this.rising = f.rms >= ONSET_RMS && f.rms >= this.opts.rise * recent;
      return this.status;
    }

    const rising = f.rms >= ONSET_RMS && f.rms >= this.opts.rise * recent;
    const attack = rising && !this.rising;
    this.rising = rising;
    if (attack) {
      this.attacks++;
      this.attacked = true;
      this.results = [];
      if (this.status !== 'wrong') this.status = 'listening';
    }
    if (!this.attacked || f.rms < SIGNAL_RMS) return this.status;

    const r = checkActivations(this.task, f.activations, this.keys, this.check, this.verify, {
      floor: this.opts.bassFloor,
      classRel: this.opts.bassClassRel,
    });
    this.results.push(r);
    const last = this.results.slice(-this.opts.window);
    if (this.results.length <= this.opts.maxFrames && last.filter((x) => x.ok).length >= this.opts.need) {
      this.status = 'ok';
      this.result = { ok: true, missing: [], extra: [], wrongBass: false };
    } else if (this.results.length >= this.opts.wrongAfter) {
      this.status = 'wrong';
      this.result = summarise(this.results.slice(-8));
    }
    return this.status;
  }
}

/** Errors that show up in most of the frames. */
function summarise(rs: CheckResult[]): CheckResult {
  const half = rs.length / 2;
  const missingCount = new Map<TaskTone, number>();
  const extraCount = new Map<number, number>();
  let wrongBass = 0;
  for (const r of rs) {
    for (const t of r.missing) missingCount.set(t, (missingCount.get(t) ?? 0) + 1);
    for (const m of r.extra) extraCount.set(m, (extraCount.get(m) ?? 0) + 1);
    if (r.wrongBass) wrongBass++;
  }
  const missing = [...missingCount].filter(([, n]) => n > half).map(([t]) => t);
  const extra = [...extraCount].filter(([, n]) => n > half).map(([m]) => m);
  return { ok: false, missing, extra, wrongBass: wrongBass > half };
}
