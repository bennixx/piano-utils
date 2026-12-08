/** 16-bit PCM mono WAV encoding. */

export function encodeWav(samples: Float32Array, sampleRate: number): Uint8Array {
  const dataBytes = samples.length * 2;
  const buf = new ArrayBuffer(44 + dataBytes);
  const v = new DataView(buf);
  const ascii = (o: number, s: string) => {
    for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i));
  };
  ascii(0, 'RIFF');
  v.setUint32(4, 36 + dataBytes, true);
  ascii(8, 'WAVE');
  ascii(12, 'fmt ');
  v.setUint32(16, 16, true); // fmt chunk size
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 1, true); // mono
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * 2, true); // byte rate
  v.setUint16(32, 2, true); // block align
  v.setUint16(34, 16, true); // bits per sample
  ascii(36, 'data');
  v.setUint32(40, dataBytes, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    v.setInt16(44 + i * 2, s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7fff), true);
  }
  return new Uint8Array(buf);
}

export function decodeWav(bytes: Uint8Array): { samples: Float32Array; sampleRate: number } {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const sampleRate = v.getUint32(24, true);
  const n = v.getUint32(40, true) / 2;
  const samples = new Float32Array(n);
  for (let i = 0; i < n; i++) samples[i] = v.getInt16(44 + i * 2, true) / 0x8000;
  return { samples, sampleRate };
}

export interface LevelInfo {
  peak: number;
  rms: number;
  /** level of the loudest 50 ms (RMS, dBFS) */
  maxDb: number;
  /** distance between the loudest part and the background noise in dB */
  snr: number;
  /** level verdict for a piano recording */
  verdict: 'ok' | 'quiet' | 'clipped' | 'silent';
}

/**
 * Judge a recording. Phones deliver the raw microphone signal (no automatic gain) with a lot of
 * headroom, so a loud piano often peaks around −30 dBFS – that is fine as long as it stands well
 * above the background noise. The noise is the quietest tenth of the recording (the pre-roll).
 */
export function levelInfo(samples: Float32Array, sampleRate = 48000): LevelInfo {
  let peak = 0;
  let sum = 0;
  let clipped = 0;
  for (let i = 0; i < samples.length; i++) {
    const a = Math.abs(samples[i]);
    if (a > peak) peak = a;
    if (a >= 0.99) clipped++;
    sum += a * a;
  }
  const rms = Math.sqrt(sum / Math.max(1, samples.length));

  const win = Math.max(1, Math.round(sampleRate * 0.05));
  const levels: number[] = [];
  for (let start = 0; start + win <= samples.length; start += win) {
    let e = 0;
    for (let i = start; i < start + win; i++) e += samples[i] * samples[i];
    levels.push(Math.sqrt(e / win));
  }
  if (!levels.length) levels.push(rms);
  levels.sort((a, b) => a - b);
  const loudest = levels[levels.length - 1];
  const noise = Math.max(levels[Math.floor(levels.length * 0.1)], 1e-6);
  const maxDb = 20 * Math.log10(Math.max(loudest, 1e-9));
  const snr = 20 * Math.log10(Math.max(loudest, 1e-9) / noise);

  const verdict: LevelInfo['verdict'] =
    clipped > 10 ? 'clipped' : maxDb < -70 || snr < 12 ? 'silent' : peak < 0.004 || snr < 25 ? 'quiet' : 'ok';
  return { peak, rms, maxDb, snr, verdict };
}
