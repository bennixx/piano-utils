/**
 * Evaluates the free recognition of the chord recognizer (ChordListener + detectChords) on the test
 * recordings, the way the app runs it (activations every 2048 samples):
 *  - pitch classes, bass and keys of the final reading after the attack,
 *  - the chord name (best candidate) against the name of the labelled notes,
 *  - a chord played after another one (the first one damped, as when the keys are released).
 *
 * --pedal: the first chord rings on (no damping); then about 2/3 are right, the rest mixes in
 * tones of the previous chord. Tried and dropped: subtracting the sound before the attack (pedal
 * 79 %, but common tones get lost when damped: 89 %) and counting held keys only when struck again
 * (pedal 68 %, damped 95 %).
 *
 * node tools/run.mjs tools/eval-chords.ts [--verbose] [--all] [--pedal] [--opt classRel=0.25] [--sweep class|window|low|bass]
 */
import { PolyDetector } from '../src/core/dsp/poly';
import { ChordListener, DEFAULT_LISTEN, type ListenOptions, type Reading } from '../src/core/recognizer/listener';
import { chordSymbol, detectChords } from '../src/core/theory/chords';
import { mod } from '../src/core/theory/notes';
import { onsetOf } from './eval-partials';
import { midiToName } from './lib/names';
import { loadRecordings, pad, type TestRecording } from './lib/recordings';

const HOP = 2048;
const KEYS = Array.from({ length: 88 }, (_, i) => 21 + i);

interface Frame {
  activations: Float64Array;
  rms: number;
  end: number;
}

function analyse(det: PolyDetector, samples: Float32Array): Frame[] {
  const n = det.opts.frameSize;
  const out: Frame[] = [];
  for (let end = n; end <= samples.length; end += HOP) {
    const r = det.detect(samples.subarray(end - n, end));
    out.push({ activations: Float64Array.from(r.activations), rms: r.rms, end });
  }
  return out;
}

/** The final reading of the first attack after `from`, and when it came. */
function listen(frames: Frame[], opts: Partial<ListenOptions>, from = 0): { reading: Reading | null; first: number | null; firstKeys: number[] } {
  const l = new ChordListener(KEYS, opts);
  let reading: Reading | null = null;
  let first: number | null = null;
  let firstKeys: number[] = [];
  let attack = 0;
  for (const f of frames) {
    const r = l.push(f);
    if (f.end < from) {
      attack = l.attacks;
      continue;
    }
    if (r && r.attack > attack) {
      if (first === null) {
        first = f.end;
        firstKeys = r.keys;
      }
      reading = r;
      if (r.final) break;
    }
  }
  return { reading, first, firstKeys };
}

const classesOf = (keys: number[]) => [...new Set(keys.map((m) => mod(m, 12)))].sort((a, b) => a - b).join(',');
const names = (keys: number[]) => keys.map(midiToName).join(' ');
const symbol = (keys: number[], withBass = true) => {
  const c = detectChords(keys)[0];
  return c ? chordSymbol(withBass ? c : { ...c, bass: null }, 'en') : '–';
};

/** Recording a, then b `gap` s after a's attack; a is damped from b's attack on. */
function sequence(a: TestRecording, b: TestRecording, gap: number, pedal = false): { samples: Float32Array; bOn: number } {
  const sr = a.sampleRate;
  const aOn = onsetOf(a);
  const bStart = aOn + Math.round(gap * sr) - (onsetOf(b) - Math.round(0.05 * sr));
  const bOn = bStart + onsetOf(b);
  const len = Math.max(a.samples.length, bStart + b.samples.length);
  const out = new Float32Array(len);
  const tau = pedal ? Infinity : 0.08 * sr;
  for (let i = 0; i < a.samples.length; i++) out[i] = a.samples[i] * (i < bOn ? 1 : Math.exp(-(i - bOn) / tau));
  for (let i = 0; i < b.samples.length; i++) if (bStart + i >= 0) out[bStart + i] += b.samples[i];
  return { samples: out, bOn };
}

export async function main(args: string[]) {
  const verbose = args.includes('--verbose');
  const base: Partial<ListenOptions> = {};
  for (let i = 0; i < args.length; i++) if (args[i] === '--opt') {
    const [k, v] = args[++i].split('=');
    (base as Record<string, number>)[k] = Number(v);
  }
  const all = loadRecordings().filter((r) => r.notes.length && !['jv-cluster', 'ped-arp', 'ped-wechsel'].includes(r.key));
  const recs = args.includes('--all') ? all : all.filter((r) => r.notes.length <= 4);
  const det = new PolyDetector(recs[0].sampleRate);
  const cache = new Map(recs.map((r) => [r, analyse(det, r.samples)]));
  const chords = recs.filter((r) => new Set(r.notes.map((m) => mod(m, 12))).size >= 3);
  const seqs = chords.map((a, i) => {
    const b = chords[(i + 1) % chords.length];
    const { samples, bOn } = sequence(a, b, 1.0, args.includes('--pedal'));
    return { a, b, bOn, frames: analyse(det, samples) };
  });

  const sweep = args[args.indexOf('--sweep') + 1];
  const grids: Record<string, Partial<ListenOptions>[]> = {
    class: [0.1, 0.15, 0.2, 0.25, 0.3, 0.4].map((classRel) => ({ classRel })),
    window: [0, 1, 2].flatMap((skip) => [6, 8, 10, 14].map((frames) => ({ skip, frames }))),
    low: [28, 33, 36].flatMap((lowKey) => [0.4, 0.5, 0.7].map((lowRel) => ({ lowKey, lowRel }))),
    bass: [0.02, 0.05, 0.1].flatMap((bassFloor) => [0.3, 0.6, 0.8, 1].map((bassClassRel) => ({ bassFloor, bassClassRel }))),
  };
  const grid = args.includes('--sweep') ? grids[sweep].map((g) => ({ ...base, ...g })) : [base];
  console.log(`${recs.length} Aufnahmen (${chords.length} Akkorde), Folgen: ${seqs.length}`);

  for (const opts of grid) {
    const o = { ...DEFAULT_LISTEN, ...opts };
    let classes = 0;
    let bass = 0;
    let keys = 0;
    let sym = 0;
    let symNoBass = 0;
    let inTop3 = 0;
    let firstOk = 0;
    const delays: number[] = [];
    for (const rec of recs) {
      const truth = [...rec.notes].sort((a, b) => a - b);
      const { reading, first, firstKeys } = listen(cache.get(rec)!, opts);
      if (classesOf(firstKeys) === classesOf(truth)) firstOk++;
      const heard = reading?.keys ?? [];
      const okClasses = classesOf(heard) === classesOf(truth);
      const okBass = heard.length > 0 && mod(heard[0], 12) === mod(truth[0], 12);
      if (okClasses) classes++;
      if (okBass) bass++;
      if (names(heard) === names(truth)) keys++;
      if (first !== null) delays.push((first - onsetOf(rec)) / rec.sampleRate);
      let chordInfo = '';
      if (chords.includes(rec)) {
        const want = symbol(truth);
        const got = symbol(heard);
        if (got === want) sym++;
        if (symbol(heard, false) === symbol(truth, false)) symNoBass++;
        if (detectChords(heard).slice(0, 3).some((c) => chordSymbol(c, 'en') === want)) inTop3++;
        chordInfo = ` ${pad(want, 9)} → ${pad(got, 9)}${got === want ? '' : ' ✗'}`;
      }
      if (verbose && (!okClasses || !okBass || chordInfo.endsWith('✗')))
        console.log(`  ${pad(rec.key, 14)} ${pad(names(truth), 18)} → ${pad(names(heard), 22)}${okClasses ? '' : ' Töne✗'}${okBass ? '' : ' Bass✗'}${chordInfo}`);
    }
    let seqOk = 0;
    for (const s of seqs) {
      const { reading } = listen(s.frames, opts, s.bOn - Math.round(0.03 * s.b.sampleRate));
      const ok = !!reading && classesOf(reading.keys) === classesOf(s.b.notes);
      if (ok) seqOk++;
      else if (verbose) console.log(`  Folge ${s.a.key} → ${s.b.key}: ${reading ? names(reading.keys) : 'nichts'} statt ${names(s.b.notes)}`);
    }
    const n = recs.length;
    const c = chords.length;
    const pct = (x: number, of: number) => `${pad(Math.round((100 * x) / of), 3)} %`;
    delays.sort((a, b) => a - b);
    console.log(
      `${pad(JSON.stringify(opts), 38, true)} | Töne ${pct(classes, n)} · Bass ${pct(bass, n)} · Tasten ${pct(keys, n)} | Akkord ${pct(sym, c)} (ohne Bass ${pct(symNoBass, c)}, unter 3 ${pct(inTop3, c)}) | Folge ${pct(seqOk, seqs.length)} | erste Anzeige ${pct(firstOk, n)} nach ${delays.length ? delays[Math.floor(delays.length / 2)].toFixed(2) : '–'} s · fertig ${((o.frames * HOP) / recs[0].sampleRate).toFixed(2)} s`,
    );
  }
}
