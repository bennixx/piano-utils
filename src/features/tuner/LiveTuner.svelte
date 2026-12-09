<script lang="ts">
  import CentsGauge from '../../ui/CentsGauge.svelte';
  import MicButton from '../../ui/MicButton.svelte';
  import { audioEngine } from '../../core/audio/engine';
  import { LiveTuner, type LiveReading } from '../../core/tuning/live';
  import { stretchCents, targetFreq } from '../../core/tuning/reference';
  import { formatCents } from '../../core/tuning/stats';
  import { midiNameBoth } from '../../core/theory/notes';
  import { input } from '../../lib/input.svelte';
  import { settings } from '../../lib/settings.svelte';

  const HISTORY = 80; // ~3.5 s (a reading every ~43 ms)

  const tuner = new LiveTuner();
  let reading = $state<LiveReading | null>(null);
  let partials = $state(0);
  let fresh = $state(false);
  let history = $state<number[]>([]);
  let staleTimer: ReturnType<typeof setTimeout> | undefined;

  $effect(() => {
    const off = audioEngine.onTune((t) => {
      const r = tuner.push(t, settings.a4);
      let next = NaN;
      if (r) {
        reading = r;
        partials = t.partials;
        fresh = true;
        next = r.cents - stretchCents(r.midi, settings.stretch);
        clearTimeout(staleTimer);
        staleTimer = setTimeout(() => (fresh = false), 400);
      }
      history = [...history.slice(-(HISTORY - 1)), next];
    });
    return () => {
      off();
      clearTimeout(staleTimer);
    };
  });

  const dev = $derived(reading ? reading.cents - stretchCents(reading.midi, settings.stretch) : null);
  const target = $derived(reading ? targetFreq(reading.midi, settings.a4, settings.stretch) : null);
  const steady = $derived(!!reading && reading.spread < 2.5);

  const spark = $derived.by(() => {
    const pts: string[] = [];
    let seg: string[] = [];
    history.forEach((c, i) => {
      if (Number.isNaN(c)) {
        if (seg.length) pts.push(seg.join(' '));
        seg = [];
      } else {
        const y = 30 - (Math.max(-30, Math.min(30, c)) / 30) * 28;
        seg.push(`${(i / (HISTORY - 1)) * 300},${y.toFixed(1)}`);
      }
    });
    if (seg.length) pts.push(seg.join(' '));
    return pts;
  });

  function playReference() {
    const midi = reading?.midi ?? 69;
    audioEngine.playTone(targetFreq(midi, settings.a4, settings.stretch), 2);
  }
</script>

<section class="card">
  <MicButton />
</section>

<section class="card tuner" class:stale={!fresh}>
  {#if input.mic !== 'on'}
    <p class="muted center">Starte das Mikrofon und spiel eine Taste.</p>
  {/if}
  <div class="readout">
    <div class="note">
      {#if reading}
        {midiNameBoth(reading.midi, settings.naming)}<sub>{Math.floor(reading.midi / 12) - 1}</sub>
      {:else}
        –
      {/if}
    </div>
    <div class="cents">{dev === null ? '' : formatCents(dev)}</div>
  </div>
  <CentsGauge cents={fresh ? dev : null} {steady} />
  <div class="details muted">
    {#if reading && target}
      <span>gemessen {reading.freq.toFixed(2)} Hz</span>
      <span title="Gemessen wird über die Teiltöne der Saite, nicht über die Periodizität">{partials} Teiltöne</span>
      <span>Ziel {target.toFixed(2)} Hz</span>
      <span class:good={steady}>{steady ? 'Ton stabil' : 'Ton unruhig'}</span>
    {/if}
  </div>
  <svg viewBox="0 0 300 60" class="spark" preserveAspectRatio="none" aria-hidden="true">
    <rect x="0" y={30 - (5 / 30) * 28} width="300" height={(10 / 30) * 28} class="okband" />
    <line x1="0" x2="300" y1="30" y2="30" class="zero" />
    {#each spark as pts, i (i)}
      <polyline points={pts} />
    {/each}
  </svg>
</section>

<section class="card">
  <div class="row">
    <label class="ref">
      Bezug
      <select bind:value={settings.stretch}>
        <option value="none">Gleichstufig</option>
        <option value="light">Leichte Spreizung</option>
        <option value="normal">Typische Spreizung</option>
        <option value="strong">Starke Spreizung</option>
      </select>
    </label>
    <span class="muted">A4 = {settings.a4} Hz</span>
    <span class="spacer"></span>
    <button onclick={playReference}>▶ Referenzton {reading ? midiNameBoth(reading.midi, settings.naming).split('/')[0] : 'A'}</button>
  </div>
  <p class="muted hint">
    Klaviere werden absichtlich gespreizt gestimmt: der Bass etwas tiefer, der Diskant etwas höher. Mit „Typische
    Spreizung“ zeigt die Nadel bei einem frisch gestimmten Klavier über die ganze Tastatur ungefähr 0.
  </p>
</section>

<style>
  .tuner {
    text-align: center;
  }
  .readout {
    display: flex;
    justify-content: center;
    align-items: baseline;
    gap: 1rem;
  }
  .note {
    font-size: 3.2rem;
    font-weight: 700;
    line-height: 1;
  }
  .note sub {
    font-size: 1.2rem;
    font-weight: 500;
  }
  .cents {
    font-size: 1.5rem;
    font-variant-numeric: tabular-nums;
    min-width: 6ch;
  }
  .stale .note,
  .stale .cents {
    opacity: 0.45;
  }
  .details {
    display: flex;
    justify-content: center;
    gap: 1rem;
    flex-wrap: wrap;
    font-size: 0.85rem;
    min-height: 1.2rem;
  }
  .good {
    color: var(--ok-text);
  }
  .spark {
    width: 100%;
    height: 60px;
    margin-top: 0.5rem;
  }
  .spark polyline {
    fill: none;
    stroke: var(--accent);
    stroke-width: 1.5;
    vector-effect: non-scaling-stroke;
  }
  .okband {
    fill: rgba(95, 179, 107, 0.15);
  }
  .zero {
    stroke: var(--border);
    vector-effect: non-scaling-stroke;
  }
  .center {
    margin: 0 0 0.5rem;
  }
  .ref {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
  }
  .spacer {
    flex: 1;
  }
  .hint {
    font-size: 0.82rem;
    margin: 0.6rem 0 0;
  }
</style>
