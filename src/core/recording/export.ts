/**
 * Export all test recordings as one ZIP: WAV files plus manifest.json with the labels.
 */
import { noteName, spellMidi } from '../theory/notes';
import { PROTOCOL } from './protocol';
import type { StoredRecording } from './store';
import { buildZip, type ZipEntry } from './zip';

export interface ExportMeta {
  appVersion: string;
  a4: number;
}

export function sortRecordings(recs: StoredRecording[]): StoredRecording[] {
  const order = new Map(PROTOCOL.map((p, i) => [p.id, i]));
  return [...recs].sort((a, b) => {
    const oa = order.get(a.key) ?? 1e6;
    const ob = order.get(b.key) ?? 1e6;
    return oa !== ob ? oa - ob : a.date.localeCompare(b.date);
  });
}

export function buildExport(recs: StoredRecording[], meta: ExportMeta): { parts: Uint8Array[]; manifest: object } {
  const sorted = sortRecordings(recs);
  const entries: ZipEntry[] = [];
  const items = sorted.map((r, i) => {
    const file = `aufnahmen/${String(i + 1).padStart(2, '0')}-${r.key}.wav`;
    entries.push({ name: file, data: r.wav, date: new Date(r.date) });
    return {
      file,
      key: r.key,
      title: r.title,
      notes: r.notes,
      noteNames: r.notes.map((m) => {
        const p = spellMidi(m);
        return noteName(p, 'en', true) + p.octave;
      }),
      pedal: r.pedal,
      instruction: r.instruction,
      sampleRate: r.sampleRate,
      peak: Number(r.peak.toFixed(4)),
      date: r.date,
    };
  });
  const manifest = {
    app: 'piano-utils',
    version: meta.appVersion,
    created: new Date().toISOString(),
    a4: meta.a4,
    format: 'WAV, 16 bit PCM, mono',
    items,
  };
  entries.unshift({ name: 'manifest.json', data: new TextEncoder().encode(JSON.stringify(manifest, null, 2)) });
  return { parts: buildZip(entries), manifest };
}
