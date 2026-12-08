import { describe, expect, it } from 'vitest';
import { parseNote } from '../theory/notes';
import { buildExport, sortRecordings } from './export';
import { PROTOCOL } from './protocol';
import type { StoredRecording } from './store';
import { decodeWav, encodeWav, levelInfo } from './wav';
import { buildZip, crc32, readZip } from './zip';

const concat = (parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
};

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
  it('bewertet den Pegel nach Abstand zum Rauschen', () => {
    // 0.3 s quiet background, then a tone – like a real recording with pre-roll
    const take = (amp: number, noise = 1e-4) =>
      Float32Array.from({ length: 48000 }, (_, i) => (i > 14400 ? amp * Math.sin(i / 7) : 0) + noise * Math.sin(i * 1.3));
    expect(levelInfo(new Float32Array(48000)).verdict).toBe('silent');
    expect(levelInfo(take(0)).verdict).toBe('silent');
    // an Android phone on the music stand: peak around −30 dBFS, far above the noise → fine
    const phone = levelInfo(take(0.03));
    expect(phone.verdict).toBe('ok');
    expect(phone.snr).toBeGreaterThan(40);
    expect(levelInfo(take(0.002)).verdict).toBe('quiet');
    expect(levelInfo(take(0.03, 0.003)).verdict).toBe('quiet'); // loud background
    expect(levelInfo(take(1.2)).verdict).toBe('clipped');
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
