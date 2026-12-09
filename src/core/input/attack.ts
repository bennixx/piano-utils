/**
 * Attacks (new key strokes) in the level of the analysis frames: the level rises by a factor over
 * the quietest of the recent frames. Only the first frame of a rise counts, because the level of a
 * stroke climbs over several frames.
 */
import { ONSET_RMS } from '../audio/levels';

export class AttackDetector {
  private levels: number[] = [];
  private rising = false;

  /**
   * @param rise factor over the quietest recent frame
   * @param recentFrames how many frames make up "recent"
   */
  constructor(
    public rise = 2,
    public recentFrames = 6,
  ) {}

  /** Feed the level of the next frame; true on the first frame of an attack. */
  push(rms: number): boolean {
    const recent = this.levels.length ? Math.min(...this.levels) : 0;
    this.levels.push(rms);
    if (this.levels.length > this.recentFrames) this.levels.shift();
    const rising = rms >= ONSET_RMS && rms >= this.rise * recent;
    const attack = rising && !this.rising;
    this.rising = rising;
    return attack;
  }

  reset(): void {
    this.levels = [];
    this.rising = false;
  }
}
