/**
 * State of the chord recognizer: the notes to name (from the microphone, MIDI or the screen
 * keyboard), the chosen key and the transcript of chords.
 */
import { audioEngine } from '../core/audio/engine';
import type { PolyMessage } from '../core/audio/messages';
import { noteHub, type InputSource, type NoteEvent } from '../core/input/hub';
import { ChordListener } from '../core/recognizer/listener';
import { settings } from './settings.svelte';

/** live: the latest chord · collect: notes are added up until cleared (arpeggios, one hand) */
export type ListenMode = 'live' | 'collect';

export interface RecognizerSettings {
  mode: ListenMode;
  /** key for spelling and function ("" = none, "C", "Am", "F#m" …) */
  key: string;
}

export interface TranscriptEntry {
  keys: number[];
  /** chosen reading among the candidates */
  pick: number;
}

const SETTINGS_KEY = 'piano-utils.chords.v1';
const TRANSCRIPT_KEY = 'piano-utils.chords.transcript.v1';
const DEFAULTS: RecognizerSettings = { mode: 'live', key: '' };

function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (raw) return Array.isArray(fallback) ? JSON.parse(raw) : { ...fallback, ...JSON.parse(raw) };
  } catch {
    /* ignore broken storage */
  }
  return fallback;
}

export const chordSettings = $state<RecognizerSettings>(load(SETTINGS_KEY, { ...DEFAULTS }));

export const recognizer = $state({
  /** notes to name, ascending */
  keys: [] as number[],
  source: null as InputSource | null,
  /** a microphone reading that is not final yet */
  provisional: false,
  /** the microphone heard an attack and is reading */
  listening: false,
  /** chosen reading among the candidates */
  pick: 0,
  transcript: load<TranscriptEntry[]>(TRANSCRIPT_KEY, []),
});

$effect.root(() => {
  $effect(() => {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(chordSettings));
  });
  $effect(() => {
    localStorage.setItem(TRANSCRIPT_KEY, JSON.stringify(recognizer.transcript));
  });
});

const sorted = (keys: Iterable<number>) => [...new Set(keys)].sort((a, b) => a - b);

function setKeys(keys: number[], source: InputSource, provisional = false): void {
  const next = sorted(keys);
  if (next.join() !== recognizer.keys.join()) recognizer.pick = 0;
  recognizer.keys = next;
  recognizer.source = source;
  recognizer.provisional = provisional;
}

// --- microphone

let listener: ChordListener | null = null;
/** collect mode: the notes before the current attack */
let base: number[] = [];
let lastAttack = 0;

function onPoly(p: PolyMessage): void {
  if (!listener) return;
  const before = listener.attacks;
  const r = listener.push(p);
  if (listener.attacks !== before) recognizer.listening = true;
  if (!r) return;
  if (r.attack !== lastAttack) {
    lastAttack = r.attack;
    base = recognizer.keys;
  }
  if (r.final) recognizer.listening = false;
  if (!r.keys.length) return;
  setKeys(chordSettings.mode === 'collect' ? [...base, ...r.keys] : r.keys, 'mic', !r.final);
}

// --- MIDI

function onNote(e: NoteEvent): void {
  if (e.source !== 'midi' || e.type !== 'on') return;
  const held = noteHub.heldBy('midi');
  if (chordSettings.mode === 'collect') setKeys([...recognizer.keys, e.midi], 'midi');
  // a new chord starts with the first key after all were released
  else setKeys(held.length === 1 ? [e.midi] : held, 'midi');
}

/** Screen keyboard: a tap adds or removes a note. */
export function toggleKey(m: number): void {
  const has = recognizer.keys.includes(m);
  setKeys(has ? recognizer.keys.filter((k) => k !== m) : [...recognizer.keys, m], 'touch');
}

export function clearKeys(): void {
  recognizer.keys = [];
  recognizer.pick = 0;
  recognizer.provisional = false;
  recognizer.source = null;
  base = [];
}

/** Listen to the microphone (polyphonic analysis) and MIDI while the page is open. */
export function attachRecognizer(): () => void {
  listener = new ChordListener(Array.from({ length: 88 }, (_, i) => 21 + i));
  const releasePoly = audioEngine.usePoly(settings.a4);
  const offPoly = audioEngine.onPoly(onPoly);
  const offHub = noteHub.subscribe(onNote);
  return () => {
    releasePoly();
    offPoly();
    offHub();
    listener = null;
    recognizer.listening = false;
  };
}

// --- transcript

export function addToTranscript(): void {
  if (!recognizer.keys.length) return;
  recognizer.transcript = [...recognizer.transcript, { keys: [...recognizer.keys], pick: recognizer.pick }];
}

export function removeFromTranscript(i: number): void {
  recognizer.transcript = recognizer.transcript.filter((_, j) => j !== i);
}

export function clearTranscript(): void {
  recognizer.transcript = [];
}

/** Show a chord of the transcript again. */
export function recall(i: number): void {
  const e = recognizer.transcript[i];
  if (!e) return;
  recognizer.keys = [...e.keys];
  recognizer.pick = e.pick;
  recognizer.source = 'touch';
  recognizer.provisional = false;
}
