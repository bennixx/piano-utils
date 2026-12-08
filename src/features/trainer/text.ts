/** German texts for tasks and feedback of the Notentrainer. */
import type { CheckMode, CheckResult, Task, TaskTone } from '../../core/trainer/tasks';
import { chordSymbol } from '../../core/theory/chords';
import { intervalNameDe } from '../../core/theory/intervals';
import { midiNameBoth, mod, noteName, pitchName, type NamingSystem } from '../../core/theory/notes';

export const INVERSIONS = ['Grundstellung', '1. Umkehrung', '2. Umkehrung', '3. Umkehrung'];

export function toneName(t: TaskTone, octave: boolean, naming: NamingSystem): string {
  return octave ? pitchName(t.note, naming) : noteName(t.note, naming);
}

/** e.g. "E4 – G4 – C5" (with octaves only when the exact keys count) */
export function namesText(task: Task, mode: CheckMode, naming: NamingSystem): string {
  return task.tones.map((t) => toneName(t, mode === 'exact', naming)).join(' – ');
}

export function promptText(task: Task): string {
  return task.kind === 'note' ? 'Spiele diese Note' : task.kind === 'interval' ? 'Spiele dieses Intervall' : 'Spiele diesen Akkord';
}

function intervalName(task: Task): string {
  const token = task.tones[1]?.token;
  if (token === '#4') return 'übermäßige Quarte';
  if (token === 'b5') return 'verminderte Quinte';
  return intervalNameDe(task.semitones ?? 0);
}

/** The task as a symbol: chord symbol, or interval name above its lower note. */
export function symbolText(task: Task, mode: CheckMode, naming: NamingSystem): { main: string; sub: string } {
  if (task.kind === 'chord' && task.type) {
    const withBass = mode !== 'classes' && task.inversion > 0;
    const main = chordSymbol({ root: task.root, type: task.type, bass: withBass ? task.tones[0].note : null }, naming);
    const parts = [task.type.name];
    if (mode !== 'classes') parts.push(INVERSIONS[task.inversion]);
    if (mode === 'exact') parts.push(`tiefster Ton ${toneName(task.tones[0], true, naming)}`);
    return { main, sub: parts.join(' · ') };
  }
  if (task.kind === 'interval') {
    return { main: intervalName(task), sub: `aufwärts von ${toneName(task.tones[0], mode === 'exact', naming)}` };
  }
  return { main: toneName(task.tones[0], mode === 'exact', naming), sub: '' };
}

/** Name of a played key that doesn't belong (both spellings for black keys). */
export function keyName(midi: number, mode: CheckMode, naming: NamingSystem): string {
  return midiNameBoth(midi, naming) + (mode === 'exact' ? String(Math.floor(midi / 12) - 1) : '');
}

/** What went wrong, as short lines. */
export function feedbackLines(task: Task, r: CheckResult, mode: CheckMode, naming: NamingSystem): string[] {
  const lines: string[] = [];
  if (r.missing.length) lines.push(`Es fehlt: ${r.missing.map((t) => toneName(t, mode === 'exact', naming)).join(', ')}`);
  if (r.extra.length) {
    const names = [...new Set(r.extra.map((m) => (mode === 'exact' ? m : mod(m, 12))))].map((m) => keyName(m, mode, naming));
    lines.push(`Gehört nicht dazu: ${names.join(', ')}`);
  }
  if (r.wrongBass) lines.push(`Falscher tiefster Ton – gefragt ist ${toneName(task.tones[0], false, naming)} im Bass`);
  return lines;
}
