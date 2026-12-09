<script lang="ts">
  import { settings } from '../../lib/settings.svelte';
  import { input, midiSupported, toggleMidi } from '../../lib/input.svelte';
  import { audioEngine } from '../../core/audio/engine';
  import { midiToFreq } from '../../core/theory/notes';
  import { STRETCH_LABELS } from '../../core/tuning/reference';

  function setA4(v: number) {
    if (Number.isFinite(v)) settings.a4 = Math.min(466, Math.max(415, Math.round(v * 10) / 10));
  }
</script>

<div class="page">
  <section class="card">
    <h2>Notennamen</h2>
    <div class="seg">
      <button class:sel={settings.naming === 'de'} onclick={() => (settings.naming = 'de')}>Deutsch (H, B, Cis)</button>
      <button class:sel={settings.naming === 'en'} onclick={() => (settings.naming = 'en')}>International (B, B♭, C♯)</button>
    </div>
  </section>

  <section class="card">
    <h2>Kammerton A4</h2>
    <div class="row">
      <button onclick={() => setA4(settings.a4 - 1)} aria-label="tiefer">−</button>
      <input type="number" min="415" max="466" step="0.5" value={settings.a4} onchange={(e) => setA4(Number(e.currentTarget.value))} />
      <span>Hz</span>
      <button onclick={() => setA4(settings.a4 + 1)} aria-label="höher">+</button>
      <button onclick={() => audioEngine.playTone(midiToFreq(69, settings.a4), 2)}>A anhören</button>
    </div>
    <div class="row presets">
      {#each [440, 442, 443] as f (f)}
        <button class:sel={settings.a4 === f} onclick={() => (settings.a4 = f)}>{f}</button>
      {/each}
    </div>
  </section>

  <section class="card">
    <h2>Stimmgerät: Bezug</h2>
    <div class="col">
      {#each Object.entries(STRETCH_LABELS) as [id, label] (id)}
        <label><input type="radio" name="stretch" value={id} bind:group={settings.stretch} /> {label}</label>
      {/each}
    </div>
    <p class="muted small-l">Klaviere werden gespreizt gestimmt (Bass tiefer, Diskant höher). Der Bezug legt fest, wogegen gemessen wird.</p>
  </section>

  <section class="card">
    <h2>Tastenbeschriftung</h2>
    <div class="seg">
      <button class:sel={settings.keyLabels === 'none'} onclick={() => (settings.keyLabels = 'none')}>Keine</button>
      <button class:sel={settings.keyLabels === 'c'} onclick={() => (settings.keyLabels = 'c')}>Nur C</button>
      <button class:sel={settings.keyLabels === 'all'} onclick={() => (settings.keyLabels = 'all')}>Alle</button>
    </div>
  </section>

  <section class="card">
    <h2>MIDI</h2>
    {#if midiSupported}
      <p class="muted">Für Digitalpianos oder MIDI-Keyboards (USB/Bluetooth). Beim akustischen Klavier nicht nötig.</p>
      <button class:sel={input.midiOn} onclick={toggleMidi}>{input.midiOn ? 'MIDI aus' : 'MIDI verbinden'}</button>
      {#if input.midiOn}
        <p class="muted">{input.midiDevices.length ? 'Verbunden: ' + input.midiDevices.join(', ') : 'Kein Gerät gefunden.'}</p>
      {/if}
      {#if input.midiError}<p class="err">{input.midiError}</p>{/if}
    {:else}
      <p class="muted">Dieser Browser unterstützt kein Web MIDI.</p>
    {/if}
  </section>

  <p class="muted small">Piano Utils {__APP_VERSION__} · Alle Audiodaten bleiben auf dem Gerät.</p>
</div>

<style>
  .page {
    display: flex;
    flex-direction: column;
    gap: 0.9rem;
  }
  .seg {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
  }
  .sel {
    background: var(--accent);
    color: var(--on-accent);
  }
  input[type='number'] {
    width: 5.5rem;
  }
  .col {
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
  }
  .col label {
    display: flex;
    gap: 0.5rem;
    align-items: center;
  }
  .small-l {
    font-size: 0.82rem;
    margin: 0.6rem 0 0;
  }
  .presets {
    margin-top: 0.5rem;
  }
  .err {
    color: var(--bad-text);
  }
  .small {
    font-size: 0.8rem;
    text-align: center;
  }
</style>
