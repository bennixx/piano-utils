<script lang="ts">
  /**
   * Labor: Testbank für die Grundbausteine (Eingabe, Tonhöhe, Klaviatur, Notensystem, Akkorderkennung).
   * Wird zur Grundlage des Akkord-Erkenners (Phase 5).
   */
  import Keyboard, { type Highlight } from '../../ui/Keyboard.svelte';
  import Staff from '../../ui/Staff.svelte';
  import MicButton from '../../ui/MicButton.svelte';
  import { input, press, release, setMicMode } from '../../lib/input.svelte';
  import { settings } from '../../lib/settings.svelte';
  import { noteHub } from '../../core/input/hub';
  import { chordSymbol, detectChords, inversionName, spellNotesForChord } from '../../core/theory/chords';
  import { intervalNameDe } from '../../core/theory/intervals';
  import { freqToNote, midiNameBoth, noteName, pitchName } from '../../core/theory/notes';

  let width = $state(0);
  let startOctave = $state(3);
  let latch = $state(false);
  const octaves = $derived(width > 1000 ? 4 : width > 640 ? 3 : 2);
  const from = $derived(12 * (startOctave + 1));
  const to = $derived(Math.min(108, from + 12 * octaves));

  const candidates = $derived(detectChords(input.active));
  const best = $derived(candidates[0] ?? null);
  const spelled = $derived(spellNotesForChord(input.active, best));
  const highlights = $derived(Object.fromEntries(input.active.map((m) => [m, 'active' as Highlight])));

  // polyphonic recognition only while this page is open (it costs CPU)
  let polyWanted = $state(false);
  $effect(() => {
    setMicMode(polyWanted ? 'poly' : 'mono', settings.a4);
  });
  $effect(() => () => setMicMode('mono'));
  const polyNotes = $derived((input.poly?.notes ?? []).filter((n) => n.strength >= 0.25));

  const live = $derived.by(() => {
    const p = input.pitch;
    if (!p || p.freq <= 0 || p.clarity < 0.85) return null;
    const { midi, cents } = freqToNote(p.freq, settings.a4);
    return { midi, cents, freq: p.freq, clarity: p.clarity };
  });

  function onpress(m: number) {
    if (latch && input.active.includes(m)) release(m);
    else press(m);
  }
  function onrelease(m: number) {
    if (!latch) release(m);
  }
  function clear() {
    noteHub.releaseAll('touch');
  }
</script>

<div class="page" bind:clientWidth={width}>
  <section class="card">
    <h2>Mikrofon</h2>
    <MicButton />
    <div class="seg" role="radiogroup" aria-label="Erkennung">
      <button role="radio" aria-checked={!polyWanted} class:sel={!polyWanted} onclick={() => (polyWanted = false)}>Einzelton</button>
      <button role="radio" aria-checked={polyWanted} class:sel={polyWanted} onclick={() => (polyWanted = true)}>Mehrere Töne (Test)</button>
    </div>
    {#if input.mic === 'on' && polyWanted}
      <p class="muted small">
        Erkennt Akkorde über das Mikrofon. Noch in Erprobung: Tonnamen stimmen meist, die Oktave nicht immer –
        besonders im tiefen Bass.
      </p>
      <div class="live">
        {#if polyNotes.length}
          {#each polyNotes as n (n.midi)}
            <span class="chip strength" style:--s={n.strength}>{midiNameBoth(n.midi, settings.naming)}<sub>{Math.floor(n.midi / 12) - 1}</sub></span>
          {/each}
        {:else}
          <span class="muted">Spiel einen Akkord …</span>
        {/if}
      </div>
    {:else if input.mic === 'on'}
      <div class="live">
        {#if live}
          <span class="note">{midiNameBoth(live.midi, settings.naming)}<sub>{Math.floor(live.midi / 12) - 1}</sub></span>
          <span class="cents" class:flat={live.cents < -5} class:sharp={live.cents > 5}>
            {live.cents >= 0 ? '+' : ''}{live.cents.toFixed(1)} ct
          </span>
          <span class="muted">{live.freq.toFixed(2)} Hz · Klarheit {(live.clarity * 100).toFixed(0)} %</span>
        {:else}
          <span class="muted">Spiel einen Ton …</span>
        {/if}
      </div>
    {/if}
  </section>

  <section class="card">
    <div class="row">
      <h2>Erkannt</h2>
      <span class="muted">{input.active.length} {input.active.length === 1 ? 'Ton' : 'Töne'}</span>
    </div>
    {#if best}
      <div class="chord">{chordSymbol(best, settings.naming)}</div>
      <div class="muted">{best.type.name} · {inversionName(best)}</div>
      <div class="tones">
        {#each best.tones as t (t.token)}
          <span class="chip"><b>{t.label}</b> {noteName(t.note, settings.naming)}</span>
        {/each}
      </div>
      {#if candidates.length > 1}
        <div class="alts">
          <span class="muted">auch:</span>
          {#each candidates.slice(1, 6) as c (chordSymbol(c, 'en'))}
            <span class="chip alt">{chordSymbol(c, settings.naming)}</span>
          {/each}
        </div>
      {/if}
    {:else if input.active.length === 2}
      <div class="chord small">{intervalNameDe(input.active[1] - input.active[0])}</div>
      <div class="muted">{spelled.map((p) => pitchName(p, settings.naming)).join(' – ')}</div>
    {:else if input.active.length === 1}
      <div class="chord small">{pitchName(spelled[0], settings.naming)}</div>
    {:else if input.active.length > 2}
      <div class="chord small">kein bekannter Akkord</div>
      <div class="muted">{spelled.map((p) => pitchName(p, settings.naming)).join(' – ')}</div>
    {:else}
      <div class="muted">Tasten unten antippen, Mikrofon oder MIDI benutzen.</div>
    {/if}
  </section>

  <Staff notes={spelled} />

  <section class="kbd">
    <div class="row controls">
      <button onclick={() => (startOctave = Math.max(0, startOctave - 1))} disabled={startOctave <= 0} aria-label="Oktave tiefer">◀</button>
      <span class="muted">C{startOctave} – C{startOctave + octaves}</span>
      <button onclick={() => (startOctave = Math.min(8 - octaves, startOctave + 1))} disabled={startOctave >= 8 - octaves} aria-label="Oktave höher">▶</button>
      <span class="spacer"></span>
      <label class="toggle"><input type="checkbox" bind:checked={latch} /> Halten</label>
      <button onclick={clear}>Leeren</button>
    </div>
    <Keyboard {from} {to} {highlights} labels={settings.keyLabels} naming={settings.naming} {onpress} {onrelease} />
  </section>
</div>

<style>
  .page {
    display: flex;
    flex-direction: column;
    gap: 0.9rem;
  }
  .live {
    display: flex;
    align-items: baseline;
    gap: 1rem;
    flex-wrap: wrap;
    margin-top: 0.75rem;
  }
  .note {
    font-size: 2rem;
    font-weight: 700;
  }
  .cents {
    font-size: 1.25rem;
    font-variant-numeric: tabular-nums;
    color: var(--ok-text);
  }
  .cents.flat,
  .cents.sharp {
    color: var(--warn-text);
  }
  .chord {
    font-size: 2.6rem;
    font-weight: 700;
    line-height: 1.1;
    margin: 0.25rem 0;
  }
  .chord.small {
    font-size: 1.6rem;
  }
  .tones,
  .alts {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
    margin-top: 0.6rem;
    align-items: center;
  }
  .chip {
    background: var(--surface-2);
    border-radius: 999px;
    padding: 0.2rem 0.65rem;
    font-size: 0.9rem;
  }
  .chip b {
    color: var(--accent-text);
    font-weight: 600;
  }
  .chip.alt {
    background: transparent;
    border: 1px solid var(--border);
  }
  .seg {
    display: flex;
    background: var(--surface-2);
    border-radius: 10px;
    padding: 3px;
    margin-top: 0.75rem;
    max-width: 26rem;
  }
  .seg button {
    flex: 1;
    border: none;
    background: transparent;
    min-height: 2.1rem;
    color: var(--muted);
  }
  .seg button.sel {
    background: var(--surface);
    color: var(--text);
  }
  .small {
    font-size: 0.85rem;
    margin: 0.6rem 0 0;
  }
  .chip.strength {
    font-size: 1.15rem;
    font-weight: 600;
    background: color-mix(in srgb, var(--accent) calc(var(--s) * 45%), var(--surface-2));
  }
  .controls {
    margin-bottom: 0.5rem;
    gap: 0.5rem;
  }
  .spacer {
    flex: 1;
  }
  .toggle {
    display: inline-flex;
    gap: 0.3rem;
    align-items: center;
  }
</style>
