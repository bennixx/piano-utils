/**
 * Loads exported test recordings (ZIP from Labor → Testaufnahmen) for the evaluation tools.
 * By default the newest ZIP in testdata/ is used.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { decodeWav } from '../../src/core/recording/wav';
import { readZip } from '../../src/core/recording/zip';

export interface TestRecording {
  file: string;
  key: string;
  title: string;
  notes: number[];
  noteNames: string[];
  pedal: boolean;
  samples: Float32Array;
  sampleRate: number;
}

export function newestZip(dir = 'testdata'): string {
  const abs = resolve(dir);
  const zips = readdirSync(abs)
    .filter((f) => f.toLowerCase().endsWith('.zip'))
    .map((f) => join(abs, f))
    .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs);
  if (!zips.length) throw new Error(`Keine ZIP-Datei in ${abs}`);
  return zips[0];
}

export function loadRecordings(zipPath = newestZip()): TestRecording[] {
  const files = readZip(new Uint8Array(readFileSync(zipPath)));
  const manifest = JSON.parse(new TextDecoder().decode(files.get('manifest.json')));
  return manifest.items.map((it: Omit<TestRecording, 'samples' | 'sampleRate'>) => {
    const wav = files.get(it.file);
    if (!wav) throw new Error(`${it.file} fehlt im Archiv`);
    const { samples, sampleRate } = decodeWav(wav);
    return { ...it, samples, sampleRate };
  });
}

/**
 * Feed a recording through a frame-based analysis the way the worker does: the worklet delivers
 * 1024-sample blocks and the worker analyses the newest `frameSize` samples after each block.
 */
export function* frames(samples: Float32Array, frameSize: number, block = 1024): Generator<{ frame: Float32Array; end: number }> {
  for (let end = block; end <= samples.length; end += block) {
    const start = end - frameSize;
    const frame = new Float32Array(frameSize);
    if (start >= 0) frame.set(samples.subarray(start, end));
    else frame.set(samples.subarray(0, end), -start);
    yield { frame, end };
  }
}

export const db = (x: number) => (x > 0 ? 20 * Math.log10(x) : -200);

export function pad(s: string | number, n: number, right = false): string {
  const t = String(s);
  return right ? t.padEnd(n) : t.padStart(n);
}
