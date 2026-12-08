/**
 * State of the Notentrainer: settings, the current task and its checking over microphone, MIDI
 * and the screen keyboard.
 */
import { untrack } from 'svelte';
import { audioEngine } from '../core/audio/engine';
import type { PolyMessage } from '../core/audio/messages';
import { noteHub } from '../core/input/hub';
import { MicChecker, type MicStatus } from '../core/trainer/mic-check';
import {
  checkKeys,
  DEFAULT_GEN,
  generateTask,
  KeyAttempt,
  type CheckMode,
  type CheckOptions,
  type CheckResult,
  type GenOptions,
  type Task,
} from '../core/trainer/tasks';
import { PIANO_HIGHEST, PIANO_LOWEST } from '../core/theory/notes';
import { settings } from './settings.svelte';

/** how the task is shown */
export type Display = 'staff' | 'keys' | 'names' | 'symbol';

export interface TrainerSettings extends GenOptions {
  display: Display;
  mode: CheckMode;
  allowNoFifth: boolean;
  /** next task shortly after a right answer */
  autoNext: boolean;
}

const STORAGE_KEY = 'piano-utils.trainer.v1';
const DEFAULTS: TrainerSettings = { ...DEFAULT_GEN, display: 'staff', mode: 'classes', allowNoFifth: true, autoNext: true };

function load(): TrainerSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return { ...DEFAULTS, ...JSON.parse(raw) };
  } catch {
    /* ignore broken storage */
  }
  return { ...DEFAULTS };
}

export const trainerSettings = $state<TrainerSettings>(load());

$effect.root(() => {
  $effect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(trainerSettings));
  });
});

/**
 * ask: waiting for an answer · ok: solved · wrong: last attempt was wrong (try again) ·
 * revealed: the solution is shown (playing it still works, but doesn't count)
 */
export type Phase = 'ask' | 'ok' | 'wrong' | 'revealed';
export type Source = 'mic' | 'midi' | 'touch';

export const trainer = $state({
  task: null as Task | null,
  phase: 'ask' as Phase,
  /** judgement of the last wrong attempt */
  result: null as CheckResult | null,
  /** where the last answer came from, and its keys (touch and MIDI) */
  source: null as Source | null,
  played: [] as number[],
  /** keys selected on the screen keyboard */
  selection: [] as number[],
  /** keys the microphone hears right now */
  heard: [] as number[],
  micStatus: 'waiting' as MicStatus,
  /** MIDI: notes still missing after an incomplete attempt */
  pending: null as CheckResult | null,
  score: { right: 0, wrong: 0, streak: 0, best: 0 },
  /** this task already counted as wrong */
  counted: false,
});

const KEYS = Array.from({ length: PIANO_HIGHEST - PIANO_LOWEST + 1 }, (_, i) => PIANO_LOWEST + i);
const mic = new MicChecker(KEYS);
const midi = new KeyAttempt();
let nextTimer: ReturnType<typeof setTimeout> | null = null;

export function checkOptions(): CheckOptions {
  return { mode: trainerSettings.mode, allowNoFifth: trainerSettings.allowNoFifth };
}

let taskSig = '';

/** settings that change what is asked or how it is judged */
function signature(): string {
  const { display: _d, autoNext: _a, ...rest } = trainerSettings;
  return JSON.stringify(rest);
}

/** New task when the settings changed (call from an effect: it reads all settings). */
export function syncTask(): void {
  const sig = signature();
  untrack(() => {
    if (sig !== taskSig || !trainer.task) nextTask();
  });
}

export function nextTask(): void {
  taskSig = signature();
  if (nextTimer) clearTimeout(nextTimer);
  nextTimer = null;
  const task = generateTask({ ...trainerSettings }, Math.random, trainer.task?.id);
  trainer.task = task;
  trainer.phase = 'ask';
  trainer.result = null;
  trainer.source = null;
  trainer.played = [];
  trainer.selection = [];
  trainer.pending = null;
  trainer.counted = false;
  midi.reset();
  if (task) mic.start(task, checkOptions());
  trainer.micStatus = mic.status;
}

function solved(source: Source, played: number[]): void {
  if (trainer.phase === 'ok') return;
  const s = trainer.score;
  if (!trainer.counted && trainer.phase !== 'revealed') {
    s.right++;
    s.streak++;
    s.best = Math.max(s.best, s.streak);
  }
  trainer.phase = 'ok';
  trainer.source = source;
  trainer.played = played;
  trainer.result = null;
  trainer.pending = null;
  if (trainerSettings.autoNext) nextTimer = setTimeout(nextTask, 1200);
}

function countWrong(): void {
  if (trainer.counted) return;
  trainer.counted = true;
  trainer.score.wrong++;
  trainer.score.streak = 0;
}

function failed(source: Source, r: CheckResult, played: number[]): void {
  if (trainer.phase === 'ok') return;
  countWrong();
  if (trainer.phase !== 'revealed') trainer.phase = 'wrong';
  trainer.source = source;
  trainer.result = r;
  trainer.played = played;
  trainer.pending = null;
}

/** Show the solution (counts as not solved). */
export function reveal(): void {
  if (!trainer.task || trainer.phase === 'ok') return;
  countWrong();
  trainer.phase = 'revealed';
}

// --- screen keyboard: select keys, then check

export function toggleKey(m: number): void {
  if (trainer.phase === 'ok') return;
  const sel = trainer.selection;
  trainer.selection = sel.includes(m) ? sel.filter((x) => x !== m) : [...sel, m].sort((a, b) => a - b);
}

export function clearSelection(): void {
  trainer.selection = [];
}

export function checkSelection(): void {
  const task = trainer.task;
  if (!task || !trainer.selection.length || trainer.phase === 'ok') return;
  const played = [...trainer.selection];
  const r = checkKeys(task, played, checkOptions());
  if (r.ok) solved('touch', played);
  else failed('touch', r, played);
}

// --- microphone and MIDI, while the trainer page is open

function onPoly(p: PolyMessage): void {
  trainer.heard = p.notes.filter((n) => n.strength >= 0.25).map((n) => n.midi).sort((a, b) => a - b);
  if (!trainer.task || trainer.phase === 'ok') return;
  const before = mic.status;
  const status = mic.push({ activations: p.activations, rms: p.rms });
  if (status !== trainer.micStatus) trainer.micStatus = status;
  if (status === 'ok') solved('mic', trainer.heard);
  else if (status === 'wrong' && mic.result && (before !== 'wrong' || changed(trainer.result, mic.result))) failed('mic', mic.result, trainer.heard);
}

function changed(a: CheckResult | null, b: CheckResult): boolean {
  const sig = (r: CheckResult | null) => (r ? `${r.missing.map((t) => t.midi)}|${r.extra}|${r.wrongBass}` : '');
  return sig(a) !== sig(b);
}

function onMidi(): void {
  const task = trainer.task;
  if (!task || trainer.phase === 'ok') return;
  const held = noteHub.heldBy('midi');
  const status = midi.update(held, task, checkOptions());
  if (status === 'ok') solved('midi', midi.judged);
  else if (status === 'wrong' && midi.result) {
    failed('midi', midi.result, midi.judged);
    midi.reset();
  } else if (status === 'playing') {
    // after a release with notes still missing, say which
    trainer.pending = held.length ? null : midi.result;
    trainer.played = held.length ? held : midi.judged;
  }
}

/** Connect the inputs while the trainer is shown; returns the cleanup. */
export function attachTrainer(): () => void {
  const releasePoly = audioEngine.usePoly(settings.a4);
  const offPoly = audioEngine.onPoly(onPoly);
  const offHub = noteHub.subscribe((e) => {
    if (e.source === 'midi') onMidi();
  });
  return () => {
    releasePoly();
    offPoly();
    offHub();
    if (nextTimer) clearTimeout(nextTimer);
    nextTimer = null;
    trainer.heard = [];
  };
}
