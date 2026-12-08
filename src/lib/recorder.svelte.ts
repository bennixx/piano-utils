/**
 * Test recordings: state and actions (record, play, export), outside components so a running
 * recording survives tab changes.
 */
import { audioEngine } from '../core/audio/engine';
import { buildExport } from '../core/recording/export';
import { recordingStore, type StoredRecording } from '../core/recording/store';
import { decodeWav, encodeWav, levelInfo, type LevelInfo } from '../core/recording/wav';
import { settings } from './settings.svelte';

export interface RecordRequest {
  key: string;
  title: string;
  notes: number[];
  pedal: boolean;
  instruction: string;
  seconds: number;
}

export interface RecordingSummary {
  key: string;
  title: string;
  notes: number[];
  verdict: LevelInfo['verdict'];
  peak: number;
  bytes: number;
  date: string;
}

/** full recordings (with audio) – not reactive, can be several MB */
const cache = new Map<string, StoredRecording>();

export const recorder = $state({
  loaded: false,
  summaries: {} as Record<string, RecordingSummary>,
  /** index in the protocol */
  current: 0,
  recordingKey: null as string | null,
  startedAt: 0,
  seconds: 0,
  error: '',
  busy: false,
});

function summarize(r: StoredRecording, level?: LevelInfo): RecordingSummary {
  const { samples, sampleRate } = level ? { samples: null, sampleRate: r.sampleRate } : decodeWav(r.wav);
  const verdict = (level ?? levelInfo(samples!, sampleRate)).verdict;
  return { key: r.key, title: r.title, notes: r.notes, verdict, peak: r.peak, bytes: r.wav.length, date: r.date };
}

export async function loadRecordings() {
  try {
    const all = await recordingStore.all();
    cache.clear();
    const s: Record<string, RecordingSummary> = {};
    for (const r of all) {
      cache.set(r.key, r);
      s[r.key] = summarize(r);
    }
    recorder.summaries = s;
  } catch (e) {
    recorder.error = `Gespeicherte Aufnahmen konnten nicht geladen werden: ${(e as Error).message}`;
  }
  recorder.loaded = true;
}

export async function record(req: RecordRequest): Promise<LevelInfo | null> {
  if (recorder.recordingKey) return null;
  recorder.error = '';
  try {
    if (audioEngine.state !== 'on') await audioEngine.startMic();
    if (audioEngine.state !== 'on') throw new Error('Mikrofon konnte nicht gestartet werden.');
    recorder.recordingKey = req.key;
    recorder.startedAt = performance.now();
    recorder.seconds = req.seconds;
    const r = await audioEngine.record(req.seconds, 0.3);
    const level = levelInfo(r.samples, r.sampleRate);
    const stored: StoredRecording = {
      key: req.key,
      title: req.title,
      notes: req.notes,
      pedal: req.pedal,
      instruction: req.instruction,
      sampleRate: r.sampleRate,
      wav: encodeWav(r.samples, r.sampleRate),
      peak: level.peak,
      date: new Date().toISOString(),
    };
    await recordingStore.put(stored);
    cache.set(stored.key, stored);
    recorder.summaries[stored.key] = summarize(stored, level);
    return level;
  } catch (e) {
    recorder.error = (e as Error).message;
    return null;
  } finally {
    recorder.recordingKey = null;
  }
}

export function stopEarly() {
  audioEngine.stopRecording();
}

let player: HTMLAudioElement | null = null;

/** Play a recording, raised to a comfortable volume (the raw microphone signal is often quiet). */
export function play(key: string) {
  const r = cache.get(key);
  if (!r) return;
  player?.pause();
  const { samples, sampleRate } = decodeWav(r.wav);
  const gain = Math.min(30, 0.9 / Math.max(r.peak, 1e-4));
  for (let i = 0; i < samples.length; i++) samples[i] *= gain;
  const url = URL.createObjectURL(new Blob([encodeWav(samples, sampleRate) as BlobPart], { type: 'audio/wav' }));
  player = new Audio(url);
  player.onended = () => URL.revokeObjectURL(url);
  player.play().catch(() => {});
}

export async function removeRecording(key: string) {
  await recordingStore.remove(key);
  cache.delete(key);
  delete recorder.summaries[key];
}

export async function clearRecordings() {
  await recordingStore.clear();
  cache.clear();
  recorder.summaries = {};
}

function exportFile(): File {
  const { parts } = buildExport([...cache.values()], { appVersion: __APP_VERSION__, a4: settings.a4 });
  const date = new Date().toISOString().slice(0, 10);
  return new File(parts as BlobPart[], `piano-utils-aufnahmen-${date}.zip`, { type: 'application/zip' });
}

export const canShareFiles = (() => {
  try {
    const probe = new File([new Uint8Array(1)], 'probe.zip', { type: 'application/zip' });
    return typeof navigator !== 'undefined' && !!navigator.canShare?.({ files: [probe] });
  } catch {
    return false;
  }
})();

export async function shareExport() {
  recorder.error = '';
  recorder.busy = true;
  try {
    const file = exportFile();
    await navigator.share({ files: [file], title: 'Piano-Utils-Aufnahmen' });
  } catch (e) {
    if ((e as Error).name !== 'AbortError') recorder.error = `Teilen fehlgeschlagen: ${(e as Error).message}`;
  } finally {
    recorder.busy = false;
  }
}

export function downloadExport() {
  const file = exportFile();
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
