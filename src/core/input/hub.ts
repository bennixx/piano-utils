/**
 * NoteHub: one stream of note events from all input sources (Mikrofon, Touch, MIDI).
 * Features only listen here and don't care where notes come from.
 */

export type InputSource = 'mic' | 'touch' | 'midi';

export interface NoteEvent {
  type: 'on' | 'off';
  midi: number;
  source: InputSource;
  velocity: number;
  time: number;
}

export type NoteListener = (e: NoteEvent, active: ReadonlySet<number>) => void;

export class NoteHub {
  /** midi → sources currently holding it */
  private held = new Map<number, Set<InputSource>>();
  private listeners = new Set<NoteListener>();
  private activeCache: Set<number> = new Set();

  get active(): ReadonlySet<number> {
    return this.activeCache;
  }

  noteOn(midi: number, source: InputSource, velocity = 0.8): void {
    let s = this.held.get(midi);
    if (!s) this.held.set(midi, (s = new Set()));
    if (s.has(source)) return;
    s.add(source);
    this.emit({ type: 'on', midi, source, velocity, time: performance.now() });
  }

  noteOff(midi: number, source: InputSource): void {
    const s = this.held.get(midi);
    if (!s?.has(source)) return;
    s.delete(source);
    if (s.size === 0) this.held.delete(midi);
    this.emit({ type: 'off', midi, source, velocity: 0, time: performance.now() });
  }

  /** Keys currently held by one source, ascending. */
  heldBy(source: InputSource): number[] {
    return [...this.held].filter(([, s]) => s.has(source)).map(([m]) => m).sort((a, b) => a - b);
  }

  /** Release every note of one source (e.g. when the microphone is switched off). */
  releaseAll(source?: InputSource): void {
    for (const [midi, s] of [...this.held]) {
      for (const src of [...s]) if (!source || src === source) this.noteOff(midi, src);
    }
  }

  subscribe(l: NoteListener): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }

  private emit(e: NoteEvent) {
    this.activeCache = new Set(this.held.keys());
    for (const l of this.listeners) l(e, this.activeCache);
  }
}

export const noteHub = new NoteHub();
