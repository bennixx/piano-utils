/**
 * Practice statistics of the Notentrainer: per task (note, interval, chord) and per session.
 *
 * Spaced repetition: every task has a success score (moving average of right and wrong answers).
 * Weak and new tasks get a higher weight; the next task is drawn among a few random candidates in
 * proportion to their weights, so weak ones come back more often without enumerating every task.
 */
import { CHORD_TYPE_BY_ID, chordSymbol } from '../theory/chords';
import { intervalNameDe, parseInterval } from '../theory/intervals';
import { noteName, pitchName, transposeSpelled, withOctave, type Letter, type NamingSystem, type SpelledNote } from '../theory/notes';
import type { CheckMode, Level, Rng, Task } from './tasks';

export interface ItemStat {
  /** answers counted (skipped tasks don't count) */
  n: number;
  right: number;
  /** moving success score 0–1 (recent answers count most) */
  score: number;
  /** moving average reaction time of right answers in ms (0 = none yet) */
  ms: number;
  /** last answer, ms since 1970 */
  last: number;
}

export type ItemStats = Record<string, ItemStat>;

/** a right answer slower than this counts as a little weak */
export const SLOW_MS = 5000;

export function recordAnswer(stats: ItemStats, id: string, right: boolean, ms: number | null, now = Date.now()): ItemStat {
  const s = stats[id] ?? { n: 0, right: 0, score: 0.5, ms: 0, last: 0 };
  s.n++;
  if (right) {
    s.right++;
    s.score += 0.35 * (1 - s.score);
    if (ms !== null) s.ms = s.ms ? 0.7 * s.ms + 0.3 * ms : ms;
  } else s.score -= 0.6 * s.score;
  s.last = now;
  stats[id] = s;
  return s;
}

/** Selection weight: new tasks moderately, weak ones strongly, well-known ones rarely. */
export function weight(s: ItemStat | undefined): number {
  if (!s) return 2;
  const weak = 1 - s.score;
  return 0.4 + 6 * weak * weak + (s.ms > SLOW_MS ? 0.6 : 0);
}

/**
 * Pick the next task: `candidates` random tasks, chosen in proportion to their weights. `recent`
 * holds the ids of the last tasks, newest first: the newest is never repeated directly (unless
 * there is nothing else), the others are held back.
 */
export function pickTask(make: () => Task | null, stats: ItemStats, recent: readonly string[], rng: Rng, candidates = 6): Task | null {
  const pool: { task: Task; w: number }[] = [];
  for (let i = 0; i < candidates * 3 && pool.length < candidates; i++) {
    const task = make();
    if (!task) break;
    if (pool.some((p) => p.task.id === task.id)) continue;
    const w = task.id === recent[0] ? 0 : weight(stats[task.id]) * (recent.includes(task.id) ? 0.1 : 1);
    pool.push({ task, w });
  }
  if (!pool.length) return null;
  const total = pool.reduce((sum, p) => sum + p.w, 0);
  if (total <= 0) return pool[0].task;
  let r = rng() * total;
  for (const p of pool) {
    r -= p.w;
    if (p.w > 0 && r <= 0) return p.task;
  }
  return pool.filter((p) => p.w > 0).at(-1)!.task;
}

// ---------------------------------------------------------------------------
// Names for task ids (statistics are shown without the tasks themselves)

function parseNote(s: string): SpelledNote | null {
  const m = /^([A-G])(-?\d)$/.exec(s);
  return m ? { letter: m[1] as Letter, acc: Number(m[2]) } : null;
}

export const INVERSION_SHORT = ['', '1. Umk.', '2. Umk.', '3. Umk.'];

/** Readable name of a task id, e.g. "Fis4", "kleine Terz von E", "Cmaj7 · 1. Umk.", "C/D". */
export function describeTask(id: string, naming: NamingSystem): string {
  const [kind, a, b, c] = id.split(':');
  if (kind === 'n') {
    const note = parseNote(b);
    return note ? pitchName(withOctave(note, Number(a)), naming) : id;
  }
  if (kind === 'i') {
    const note = parseNote(b);
    return note ? `${intervalNameDe(Number(a))} von ${noteName(note, naming)}` : id;
  }
  if (kind === 'c') {
    const type = CHORD_TYPE_BY_ID.get(a);
    const root = parseNote(b);
    if (!type || !root) return id;
    const inv = Number(c);
    return chordSymbol({ root, type, bass: null }, naming) + (inv > 0 ? ` · ${INVERSION_SHORT[inv]}` : '');
  }
  if (kind === 's') {
    const root = parseNote(b);
    const type = CHORD_TYPE_BY_ID.get('maj')!;
    if (!root) return id;
    const bass = slashBass(root, a);
    return chordSymbol({ root, type, bass }, naming);
  }
  return id;
}

function slashBass(root: SpelledNote, token: string): SpelledNote {
  const i = parseInterval(token);
  return transposeSpelled(root, i.steps, i.semitones);
}

/** Group key of a task id for summaries: chord type, interval size or note name. */
export function groupOf(id: string): string {
  const [kind, a] = id.split(':');
  if (kind === 'c') return `c:${a}`;
  if (kind === 's') return `s:${a}`;
  if (kind === 'i') return `i:${a}`;
  return id;
}

export function levelOf(id: string): Level | null {
  const [kind, a] = id.split(':');
  if (kind === 'n') return 1;
  if (kind === 'i') return 2;
  if (kind === 's') return 6;
  if (kind === 'c') return (CHORD_TYPE_BY_ID.get(a)?.level as Level | undefined) ?? null;
  return null;
}

export interface GroupStat {
  group: string;
  n: number;
  right: number;
  /** mean success score of its tasks */
  score: number;
}

/** Statistics per chord type / interval size for one level. */
export function groupStats(stats: ItemStats, level: Level): GroupStat[] {
  const groups = new Map<string, GroupStat & { items: number }>();
  for (const [id, s] of Object.entries(stats)) {
    if (levelOf(id) !== level) continue;
    const g = groupOf(id);
    const e = groups.get(g) ?? { group: g, n: 0, right: 0, score: 0, items: 0 };
    e.n += s.n;
    e.right += s.right;
    e.score += s.score;
    e.items++;
    groups.set(g, e);
  }
  return [...groups.values()].map(({ items, ...g }) => ({ ...g, score: g.score / items }));
}

/** The weakest tasks of a level that were answered at least `minAnswers` times. */
export function weakest(stats: ItemStats, level: Level, count = 8, minAnswers = 2): { id: string; stat: ItemStat }[] {
  return Object.entries(stats)
    .filter(([id, s]) => levelOf(id) === level && s.n >= minAnswers && s.score < 0.75)
    .sort((a, b) => a[1].score - b[1].score)
    .slice(0, count)
    .map(([id, stat]) => ({ id, stat }));
}

// ---------------------------------------------------------------------------
// Sessions

/** count: a number of tasks · time: as many as possible in the time · streak: until the first mistake · free: until stopped */
export type Flow = 'count' | 'time' | 'streak' | 'free' | 'repeat';

export interface TaskRecord {
  id: string;
  outcome: 'right' | 'wrong' | 'skipped';
  /** reaction time of a right answer */
  ms: number | null;
}

export interface SessionRecord {
  id: string;
  /** ISO date of the start */
  date: string;
  durationMs: number;
  level: Level;
  flow: Flow;
  check: CheckMode;
  tasks: number;
  right: number;
  wrong: number;
  skipped: number;
  /** mean reaction time of right answers */
  avgMs: number | null;
  bestStreak: number;
  /** ids of tasks answered wrongly */
  mistakes: string[];
  /** stopped before its end (count and time sessions) */
  stopped: boolean;
}

export function summariseSession(
  records: readonly TaskRecord[],
  info: Pick<SessionRecord, 'date' | 'durationMs' | 'level' | 'flow' | 'check' | 'stopped'>,
): SessionRecord {
  let streak = 0;
  let best = 0;
  const times: number[] = [];
  for (const r of records) {
    if (r.outcome === 'right') {
      streak++;
      best = Math.max(best, streak);
      if (r.ms !== null) times.push(r.ms);
    } else if (r.outcome === 'wrong') streak = 0;
  }
  const count = (o: TaskRecord['outcome']) => records.filter((r) => r.outcome === o).length;
  return {
    id: `${Date.parse(info.date).toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    ...info,
    tasks: records.length,
    right: count('right'),
    wrong: count('wrong'),
    skipped: count('skipped'),
    avgMs: times.length ? Math.round(times.reduce((a, b) => a + b, 0) / times.length) : null,
    bestStreak: best,
    mistakes: [...new Set(records.filter((r) => r.outcome === 'wrong').map((r) => r.id))],
  };
}

// ---------------------------------------------------------------------------
// Storage (localStorage: even thousands of tasks are only some 100 kB)

const STATS_KEY = 'piano-utils.trainer.stats.v1';
const SESSIONS_KEY = 'piano-utils.trainer.sessions.v1';
const MAX_SESSIONS = 200;

export class TrainerStore {
  constructor(private storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>) {}

  private read<T>(key: string, fallback: T): T {
    try {
      const raw = this.storage.getItem(key);
      return raw ? (JSON.parse(raw) as T) : fallback;
    } catch {
      return fallback;
    }
  }

  stats(): ItemStats {
    return this.read<ItemStats>(STATS_KEY, {});
  }

  saveStats(stats: ItemStats): void {
    this.storage.setItem(STATS_KEY, JSON.stringify(stats));
  }

  /** newest first */
  sessions(): SessionRecord[] {
    return this.read<SessionRecord[]>(SESSIONS_KEY, []).sort((a, b) => b.date.localeCompare(a.date));
  }

  addSession(s: SessionRecord): SessionRecord[] {
    const list = [s, ...this.sessions()].slice(0, MAX_SESSIONS);
    this.storage.setItem(SESSIONS_KEY, JSON.stringify(list));
    return list;
  }

  clear(): void {
    this.storage.removeItem(STATS_KEY);
    this.storage.removeItem(SESSIONS_KEY);
  }
}
