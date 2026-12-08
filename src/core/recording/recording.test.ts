import { describe, expect, it } from 'vitest';
import { parseNote } from '../theory/notes';
import { buildExport, sortRecordings } from './export';
import { PROTOCOL } from './protocol';
import type { StoredRecording } from './store';
import { decodeWav, encodeWav, levelInfo } from './wav';
import { buildZip, crc32 } from './zip';

const concat = (parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
};

/** Read file names and contents back from a stored (uncompressed) ZIP via its central directory. */
function readZip(bytes: Uint8Array): Map<string, Uint8Array> {
  const v = new DataView(bytes.buffer);
  const end = bytes.length - 22;
  expect(v.getUint32(end, true)).toBe(0x06054b50);
  const count = v.getUint16(end + 10, true);
  let p = v.getUint32(end + 16, true);
  const files = new Map<string, Uint8Array>();
  for (let i = 0; i < count; i++) {
    expect(v.getUint32(p, true)).toBe(0x02014b50);
    const size = v.getUint32(p + 20, true);
    const nameLen = v.getUint16(p + 28, true);
    const crc = v.getUint32(p + 16, true);
    const local = v.getUint32(p + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + nameLen));
    const localNameLen = v.getUint16(local + 26, true);
    const data = bytes.subarray(local + 30 + localNameLen, local + 30 + localNameLen + size);
    expect(crc32(data)).toBe(crc);
    files.set(name, data);
    p += 46 + nameLen;
  }
  return files;
}

describe('WAV', () => {
  it('kodiert und dekodiert', () => {
    const s = Float32Array.from({ length: 480 }, (_, i) => Math.sin(i / 10) * 0.5);
    const bytes = encodeWav(s, 48000);
    expect(new TextDecoder().decode(bytes.subarray(0, 4))).toBe('RIFF');
    expect(bytes.length).toBe(44 + 960);
    const back = decodeWav(bytes);
    expect(back.sampleRate).toBe(48000);
    for (let i = 0; i < s.length; i++) expect(back.samples[i]).toBeCloseTo(s[i], 3);
  });
  it('bewertet den Pegel', () => {
    expect(levelInfo(new Float32Array(100)).verdict).toBe('silent');
    expect(levelInfo(Float32Array.from({ length: 100 }, () => 0.02)).verdict).toBe('quiet');
    expect(levelInfo(Float32Array.from({ length: 100 }, (_, i) => (i % 2 ? 0.4 : -0.4))).verdict).toBe('ok');
    expect(levelInfo(Float32Array.from({ length: 100 }, () => 1)).verdict).toBe('clipped');
  });
});

describe('ZIP', () => {
  it('CRC32 Prüfwert', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  });
  it('baut ein lesbares Archiv', () => {
    const a = new TextEncoder().encode('hallo');
    const b = new Uint8Array([1, 2, 3, 4]);
    const files = readZip(concat(buildZip([{ name: 'a.txt', data: a }, { name: 'ordner/ü.bin', data: b }])));
    expect([...files.keys()]).toEqual(['a.txt', 'ordner/ü.bin']);
    expect(new TextDecoder().decode(files.get('a.txt'))).toBe('hallo');
    expect([...files.get('ordner/ü.bin')!]).toEqual([1, 2, 3, 4]);
  });
});

describe('Protokoll und Export', () => {
  it('Notennamen parsen', () => {
    expect(parseNote('C4')).toBe(60);
    expect(parseNote('A0')).toBe(21);
    expect(parseNote('F#3')).toBe(54);
    expect(parseNote('Bb2')).toBe(46);
    expect(parseNote('C8')).toBe(108);
    expect(() => parseNote('H4')).toThrow();
  });
  it('Protokoll ist gültig', () => {
    const ids = PROTOCOL.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const p of PROTOCOL) for (const n of p.notes) expect(n >= 21 && n <= 108).toBe(true);
    expect(PROTOCOL.find((p) => p.id === 'vk-cmaj7')!.notes).toEqual([60, 64, 67, 71]);
  });
  it('exportiert ZIP mit Manifest in Protokoll-Reihenfolge', () => {
    const rec = (key: string, notes: number[]): StoredRecording => ({
      key,
      title: key,
      notes,
      pedal: false,
      instruction: '',
      sampleRate: 48000,
      wav: encodeWav(new Float32Array(10), 48000),
      peak: 0.5,
      date: '2026-12-08T10:00:00Z',
    });
    const recs = [rec('eigene-1', [60]), rec('vk-cmaj7', [60, 64, 67, 71]), rec('stille', [])];
    expect(sortRecordings(recs).map((r) => r.key)).toEqual(['stille', 'vk-cmaj7', 'eigene-1']);
    const { parts } = buildExport(recs, { appVersion: '0.2.0', a4: 440 });
    const files = readZip(concat(parts));
    const manifest = JSON.parse(new TextDecoder().decode(files.get('manifest.json')));
    expect(manifest.items.map((i: { file: string }) => i.file)).toEqual([
      'aufnahmen/01-stille.wav',
      'aufnahmen/02-vk-cmaj7.wav',
      'aufnahmen/03-eigene-1.wav',
    ]);
    expect(manifest.items[1].noteNames).toEqual(['C4', 'E4', 'G4', 'B4']);
    expect(files.has('aufnahmen/02-vk-cmaj7.wav')).toBe(true);
  });
});
