/**
 * Reactive bridge between the framework-free core (audio, input) and the Svelte UI.
 */
import { audioEngine, type MicState } from '../core/audio/engine';
import type { PitchMessage, PolyMessage } from '../core/audio/messages';
import { noteHub, type InputSource } from '../core/input/hub';
import { MidiInput } from '../core/input/midi';
import { MonoNoteTracker } from '../core/input/mic-mono';
import { PolyNoteTracker } from '../core/input/mic-poly';
import { settings } from './settings.svelte';

export const input = $state({
  /** sounding notes from all sources, ascending */
  active: [] as number[],
  pitch: null as PitchMessage | null,
  /** 'mono': one note at a time (precise) · 'poly': several keys at once (chords, still in testing) */
  micMode: 'mono' as 'mono' | 'poly',
  poly: null as PolyMessage | null,
  mic: 'off' as MicState,
  micError: '',
  midiOn: false,
  midiDevices: [] as string[],
  midiError: '',
});

noteHub.subscribe((_, active) => {
  input.active = [...active].sort((a, b) => a - b);
});

const tracker = new MonoNoteTracker(noteHub, () => settings.a4);
const polyTracker = new PolyNoteTracker(noteHub);
let releasePoly: (() => void) | null = null;
let polyA4 = 0;

audioEngine.onPitch((p) => {
  input.pitch = p;
  if (input.micMode === 'mono') tracker.push(p);
});

audioEngine.onPoly((p) => {
  input.poly = p;
  if (input.micMode === 'poly') polyTracker.push(p);
});

/** Switch how microphone notes are recognised (the polyphonic analysis runs only while needed). */
export function setMicMode(mode: 'mono' | 'poly', a4 = settings.a4): void {
  if (mode === input.micMode && (mode === 'mono' || (releasePoly && polyA4 === a4))) return;
  tracker.release();
  polyTracker.releaseAll();
  releasePoly?.();
  releasePoly = mode === 'poly' ? audioEngine.usePoly(a4) : null;
  polyA4 = a4;
  input.poly = null;
  input.micMode = mode;
}

audioEngine.onState((s, err) => {
  input.mic = s;
  input.micError = err ?? '';
  if (s !== 'on') {
    tracker.release();
    polyTracker.releaseAll();
    input.pitch = null;
    input.poly = null;
  }
});

export async function toggleMic(): Promise<void> {
  if (input.mic === 'on') audioEngine.stopMic();
  else await audioEngine.startMic();
}

const midi = new MidiInput(noteHub);
midi.onDevicesChange = (d) => (input.midiDevices = [...d]);

export const midiSupported = MidiInput.supported;

export async function toggleMidi(): Promise<void> {
  input.midiError = '';
  if (input.midiOn) {
    midi.stop();
    input.midiOn = false;
    return;
  }
  try {
    await midi.start();
    input.midiOn = true;
  } catch (e) {
    input.midiError = (e as Error).message;
  }
}

export function press(m: number, source: InputSource = 'touch') {
  noteHub.noteOn(m, source);
}

export function release(m: number, source: InputSource = 'touch') {
  noteHub.noteOff(m, source);
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') audioEngine.restoreWakeLock();
  });
}
