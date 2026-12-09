/**
 * State of the Notentrainer: settings, practice sessions, the current task and its checking over
 * microphone, MIDI and the screen keyboard, and the statistics.
 */
import { audioEngine } from '../core/audio/engine';
import type { PolyMessage } from '../core/audio/messages';
import { noteHub } from '../core/input/hub';
import { MicChecker, type MicStatus } from '../core/trainer/mic-check';
import {
  pickTask,
  recordAnswer,
  summariseSession,
  TrainerStore,
  type Flow,
  type ItemStats,
  type SessionRecord,
  type TaskRecord,
} from '../core/trainer/stats';
import {
  checkKeys,
  DEFAULT_GEN,
  generateTask,
  KeyAttempt,
  makeTask,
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
  /** optional chord tones (fifth, ninth …) may be left out */
  allowNoFifth: boolean;
  /** next task shortly after a right answer */
  autoNext: boolean;
  /** how a session runs and ends */
  flow: Exclude<Flow, 'repeat'>;
  /** tasks of a 'count' session */
  count: number;
  /** length of a 'time' session in minutes */
  minutes: number;
  /** show the solution after this many seconds (0 = never) */
  solveSeconds: number;
  /** weak tasks come back more often */
  spaced: boolean;
}

const STORAGE_KEY = 'piano-utils.trainer.v1';
const DEFAULTS: TrainerSettings = {
  ...DEFAULT_GEN,
  display: 'staff',
  mode: 'classes',
  allowNoFifth: true,
  autoNext: true,
  flow: 'count',
  count: 20,
  minutes: 2,
  solveSeconds: 0,
  spaced: true,
};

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
  /** reaction time of a right first answer */
  ms: null as number | null,
});

export type View = 'setup' | 'run' | 'summary';

export const session = $state({
  view: 'setup' as View,
  flow: 'count' as Flow,
  /** tasks of a 'count' or 'repeat' session */
  total: 0,
  records: [] as TaskRecord[],
  /** Date.now() at the start */
  startedAt: 0,
  /** 'time' sessions: ms left */
  timeLeft: 0,
  /** solution timer: share of the time left (1 → 0) */
  solveLeft: 1,
  /** the session ends with the next step ('streak' after a mistake) */
  ending: false,
  summary: null as SessionRecord | null,
  /** tasks answered wrongly in this session (to repeat them) */
  mistakes: [] as Task[],
});

const store = new TrainerStore(localStorage);
let stats: ItemStats = store.stats();

export const records = $state({
  sessions: store.sessions(),
  /** changes whenever the statistics change */
  statsVersion: 0,
});

/** Statistics per task (read `records.statsVersion` for reactivity: this returns the same object). */
export function itemStats(): ItemStats {
  void records.statsVersion;
  return stats;
}

export function clearRecords(): void {
  store.clear();
  stats = {};
  records.sessions = [];
  records.statsVersion++;
}

const KEYS = Array.from({ length: PIANO_HIGHEST - PIANO_LOWEST + 1 }, (_, i) => PIANO_LOWEST + i);
const mic = new MicChecker(KEYS);
const midi = new KeyAttempt();
let nextTimer: ReturnType<typeof setTimeout> | null = null;

export function checkOptions(): CheckOptions {
  return { mode: trainerSettings.mode, allowNoFifth: trainerSettings.allowNoFifth };
}

let queue: Task[] = [];
let recent: string[] = [];
let shownAt = 0;
let closed = true;
let ticker: ReturnType<typeof setInterval> | null = null;

function clearNext(): void {
  if (nextTimer) clearTimeout(nextTimer);
  nextTimer = null;
}

function newTask(): Task | null {
  if (session.flow === 'repeat') return queue[session.records.length] ?? null;
  const o: GenOptions = { ...trainerSettings };
  if (trainerSettings.spaced) return pickTask(() => makeTask(o), stats, recent, Math.random);
  return generateTask(o, Math.random, trainer.task?.id);
}

function showTask(task: Task | null): void {
  clearNext();
  trainer.task = task;
  trainer.phase = 'ask';
  trainer.result = null;
  trainer.source = null;
  trainer.played = [];
  trainer.selection = [];
  trainer.pending = null;
  trainer.counted = false;
  trainer.ms = null;
  midi.reset();
  if (task) {
    mic.start(task, checkOptions());
    recent = [task.id, ...recent].slice(0, 3);
  }
  trainer.micStatus = mic.status;
  shownAt = performance.now();
  session.solveLeft = 1;
  closed = !task;
}

/** Record the outcome of the current task (once). */
function closeTask(): void {
  const task = trainer.task;
  if (!task || closed) return;
  closed = true;
  const outcome = trainer.counted ? 'wrong' : trainer.phase === 'ok' ? 'right' : 'skipped';
  session.records.push({ id: task.id, outcome, ms: outcome === 'right' ? trainer.ms : null });
  if (outcome === 'skipped') return;
  recordAnswer(stats, task.id, outcome === 'right', trainer.ms);
  store.saveStats(stats);
  records.statsVersion++;
  if (outcome === 'wrong' && !session.mistakes.some((t) => t.id === task.id)) session.mistakes.push(task);
}

function sessionOver(): boolean {
  if (session.ending) return true;
  if (session.flow === 'count' || session.flow === 'repeat') return session.records.length >= session.total;
  if (session.flow === 'time') return session.timeLeft <= 0;
  return false;
}

/** Is the current task the last one of the session? (for the button label) */
export function lastStep(): boolean {
  if (session.ending) return true;
  return (session.flow === 'count' || session.flow === 'repeat') && session.records.length + 1 >= session.total;
}

/** Next task, or the end of the session. */
export function advance(): void {
  closeTask();
  if (sessionOver()) endSession(false);
  else showTask(newTask());
}

/** Start a session with the current settings, or one that repeats the given tasks. */
export function startSession(repeat?: Task[]): void {
  queue = repeat ? [...repeat] : [];
  recent = [];
  trainer.score = { right: 0, wrong: 0, streak: 0, best: 0 };
  trainer.task = null;
  Object.assign(session, {
    view: 'run',
    flow: repeat ? 'repeat' : trainerSettings.flow,
    total: repeat ? repeat.length : trainerSettings.count,
    records: [],
    startedAt: Date.now(),
    timeLeft: trainerSettings.minutes * 60_000,
    solveLeft: 1,
    ending: false,
    summary: null,
    mistakes: [],
  });
  showTask(newTask());
  if (ticker) clearInterval(ticker);
  ticker = setInterval(tick, 100);
}

/** End the session: `stopped` when ended by the player before its natural end. */
export function endSession(stopped: boolean): void {
  clearNext();
  if (ticker) clearInterval(ticker);
  ticker = null;
  // an answered task still counts, an open one doesn't
  if (trainer.phase === 'ok' || trainer.counted) closeTask();
  closed = true;
  if (!session.records.length) {
    session.view = 'setup';
    return;
  }
  const summary = summariseSession(session.records, {
    date: new Date(session.startedAt).toISOString(),
    durationMs: Date.now() - session.startedAt,
    level: trainerSettings.level,
    flow: session.flow,
    check: trainerSettings.mode,
    stopped: stopped && session.flow !== 'free',
  });
  session.summary = summary;
  records.sessions = store.addSession(summary);
  session.view = 'summary';
}

export function backToSetup(): void {
  session.view = 'setup';
}

function tick(): void {
  if (session.view !== 'run') return;
  if (session.flow === 'time') {
    session.timeLeft = Math.max(0, session.startedAt + trainerSettings.minutes * 60_000 - Date.now());
    if (session.timeLeft <= 0) {
      endSession(false);
      return;
    }
  }
  const limit = trainerSettings.solveSeconds * 1000;
  if (limit > 0 && trainer.task && (trainer.phase === 'ask' || trainer.phase === 'wrong')) {
    session.solveLeft = Math.max(0, 1 - (performance.now() - shownAt) / limit);
    if (session.solveLeft <= 0) reveal();
  }
}

function solved(source: Source, played: number[]): void {
  if (trainer.phase === 'ok') return;
  const s = trainer.score;
  if (!trainer.counted && trainer.phase !== 'revealed') {
    s.right++;
    s.streak++;
    s.best = Math.max(s.best, s.streak);
    trainer.ms = Math.round(performance.now() - shownAt);
  }
  trainer.phase = 'ok';
  trainer.source = source;
  trainer.played = played;
  trainer.result = null;
  trainer.pending = null;
  if (trainerSettings.autoNext && session.view === 'run') nextTimer = setTimeout(advance, 1200);
}

function countWrong(): void {
  if (trainer.counted) return;
  trainer.counted = true;
  trainer.score.wrong++;
  trainer.score.streak = 0;
  // a streak ends with the first mistake: show the solution, then the summary
  if (session.flow === 'streak') {
    session.ending = true;
    trainer.phase = 'revealed';
  }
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

/** Connect the inputs while a session is shown; returns the cleanup. */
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
    clearNext();
    trainer.heard = [];
  };
}
