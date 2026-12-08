/**
 * Reactive bridge between the framework-free core (audio, input) and the Svelte UI.
 */
import { audioEngine, type MicState } from '../core/audio/engine';
import type { PitchMessage } from '../core/audio/messages';
import { noteHub, type InputSource } from '../core/input/hub';
import { MidiInput } from '../core/input/midi';
import { MonoNoteTracker } from '../core/input/mic-mono';
import { settings } from './settings.svelte';

export const input = $state({
  /** sounding notes from all sources, ascending */
  active: [] as number[],
  pitch: null as PitchMessage | null,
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

audioEngine.onPitch((p) => {
  input.pitch = p;
  tracker.push(p);
});

audioEngine.onState((s, err) => {
  input.mic = s;
  input.micError = err ?? '';
  if (s !== 'on') {
    tracker.release();
    input.pitch = null;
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
