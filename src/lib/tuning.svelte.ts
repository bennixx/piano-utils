/**
 * State of the Stimmungs-Check, kept outside the components so it survives page changes.
 */
import { audioEngine } from '../core/audio/engine';
import { CheckSession, SEQUENCES, type SequenceId, type SessionEvent } from '../core/tuning/session';
import { TuningStore } from '../core/tuning/storage';
import { settings } from './settings.svelte';

export const tuningStore = new TuningStore(localStorage);

export const check = $state({
  session: null as CheckSession | null,
  sequence: 'all' as SequenceId,
  a4: 440,
  /** bumped on every change of the session (the session itself is not reactive) */
  version: 0,
  /** progress of the key being measured, 0–1 */
  progress: 0,
  /** wrongly heard key, if any */
  wrong: null as number | null,
  lastMeasured: null as number | null,
  /** the check page is visible and listening */
  listening: false,
  /** show the evaluation */
  evaluating: false,
});

export const ui = $state({ tunerTab: 'live' as 'live' | 'check' | 'history' });

function touch() {
  check.version++;
}

export function startCheck(sequence: SequenceId) {
  check.sequence = sequence;
  check.a4 = settings.a4;
  check.session = new CheckSession(SEQUENCES[sequence].keys());
  check.progress = 0;
  check.wrong = null;
  check.lastMeasured = null;
  check.evaluating = false;
  tuningStore.clearDraft();
  touch();
}

export function resumeDraft(): boolean {
  const d = tuningStore.loadDraft();
  if (!d) return false;
  const seq = (d.sequence in SEQUENCES ? d.sequence : 'all') as SequenceId;
  check.sequence = seq;
  check.a4 = d.a4;
  check.session = new CheckSession(SEQUENCES[seq].keys(), d.results);
  check.evaluating = check.session.done;
  touch();
  return true;
}

export function discardCheck() {
  check.session = null;
  check.evaluating = false;
  tuningStore.clearDraft();
  touch();
}

export function saveCheck(name: string) {
  const s = check.session;
  if (!s) return;
  tuningStore.save({
    date: new Date().toISOString(),
    name,
    a4: check.a4,
    sequence: check.sequence,
    results: [...s.results.values()],
  });
  discardCheck();
}

export function sessionAction(fn: (s: CheckSession) => void) {
  if (!check.session) return;
  fn(check.session);
  check.progress = 0;
  check.wrong = null;
  touch();
}

function handle(e: SessionEvent) {
  if (e.type === 'progress') {
    check.progress = e.fraction;
    check.wrong = null;
  } else if (e.type === 'wrong') {
    check.wrong = e.heardMidi;
    check.progress = 0;
  } else {
    check.progress = 0;
    check.wrong = null;
    check.lastMeasured = e.measurement.midi;
    const s = check.session!;
    tuningStore.saveDraft({ a4: check.a4, sequence: check.sequence, results: [...s.results.values()] });
    if (s.done) check.evaluating = true;
    touch();
  }
}

audioEngine.onTune((t) => {
  const s = check.session;
  const active = !!s && check.listening && !check.evaluating && !s.done;
  // the analysis measures the awaited key whenever it sounds clearly
  audioEngine.setTuneTarget(active ? s!.target : null);
  if (!active) return;
  const e = s!.push(t, check.a4);
  if (e) handle(e);
});
