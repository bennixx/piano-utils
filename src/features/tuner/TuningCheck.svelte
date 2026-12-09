<script lang="ts">
  import Keyboard from '../../ui/Keyboard.svelte';
  import MicButton from '../../ui/MicButton.svelte';
  import TuningMap from '../../ui/TuningMap.svelte';
  import TuningSummary from './TuningSummary.svelte';
  import { SEQUENCES, type SequenceId } from '../../core/tuning/session';
  import { STRETCH_LABELS } from '../../core/tuning/reference';
  import { computeStats, deviations, formatCents } from '../../core/tuning/stats';
  import { midiNameBoth, PIANO_HIGHEST, PIANO_LOWEST } from '../../core/theory/notes';
  import { input } from '../../lib/input.svelte';
  import { settings } from '../../lib/settings.svelte';
  import { check, discardCheck, resumeDraft, saveCheck, sessionAction, startCheck, tuningStore } from '../../lib/tuning.svelte';

  let sequence = $state<SequenceId>('all');
  let relative = $state(false);
  let name = $state('');
  const draft = $derived.by(() => {
    void check.version;
    return check.session ? null : tuningStore.loadDraft();
  });

  // listen only while this page is visible
  $effect(() => {
    check.listening = true;
    return () => (check.listening = false);
  });

  const keyName = (m: number) => `${midiNameBoth(m, settings.naming)}${Math.floor(m / 12) - 1}`;

  const view = $derived.by(() => {
    void check.version;
    const s = check.session;
    if (!s) return null;
    const devs = deviations(s.results.values(), settings.stretch);
    const stats = computeStats(devs);
    const offset = relative && stats ? stats.mean : 0;
    return {
      target: s.target,
      plan: s.plan,
      measured: s.measuredCount,
      values: new Map(devs.map((d) => [d.midi, d.dev - offset])),
      stats,
      last: check.lastMeasured !== null ? s.results.get(check.lastMeasured) : undefined,
      lastDev: check.lastMeasured !== null ? devs.find((d) => d.midi === check.lastMeasured)?.dev : undefined,
    };
  });

  const kbRange = $derived.by(() => {
    const t = view?.target ?? 60;
    let from = 12 * Math.floor(t / 12) - (t % 12 < 6 ? 12 : 0);
    from = Math.max(PIANO_LOWEST, from);
    let to = from + 24;
    if (to > PIANO_HIGHEST) {
      to = PIANO_HIGHEST;
      from = to - 24;
    }
    return { from, to };
  });

  function start() {
    startCheck(sequence);
  }

  function save() {
    saveCheck(name.trim() || `Messung vom ${new Date().toLocaleDateString('de-DE')}`);
    name = '';
  }
</script>

{#if !view}
  <section class="card">
    <h2>Stimmungs-Check</h2>
    <p>
      Spiel die Tasten nacheinander an. Die App wartet auf jede Taste, misst sie und springt zur nächsten. Am Ende
      siehst du eine Stimmungskarte über die ganze Klaviatur.
    </p>
    <div class="options">
      {#each Object.entries(SEQUENCES) as [id, s] (id)}
        <label><input type="radio" name="seq" value={id} bind:group={sequence} /> {s.label}</label>
      {/each}
    </div>
    <p class="muted small">Bezug: {STRETCH_LABELS[settings.stretch]} · A4 = {settings.a4} Hz (änderbar unter „Live“ und in den Optionen)</p>
    <div class="row">
      <button class="primary" onclick={start}>Check starten</button>
      {#if draft && draft.results.length}
        <button onclick={resumeDraft}>Unterbrochenen Check fortsetzen ({draft.results.length} Tasten)</button>
      {/if}
    </div>
    <p class="muted small">
      Tipp: Taste kräftig anschlagen und klingen lassen, bis sie grün abgehakt ist. Pedal nicht treten. Möglichst
      ruhiger Raum, Gerät nah am Klavier.
    </p>
  </section>
{:else if check.evaluating && view.stats}
  <section class="card">
    <h2>Ergebnis</h2>
    <TuningSummary stats={view.stats} a4={check.a4} planned={view.plan.length} />
  </section>
  <section class="card">
    <div class="row">
      <h2>Stimmungskarte</h2>
      <span class="spacer"></span>
      <label class="small"><input type="checkbox" bind:checked={relative} /> relativ zur Gesamtlage</label>
    </div>
    <TuningMap values={view.values} planned={view.plan} />
    <p class="muted small">Grün: unter 5 ct · Orange: 5–15 ct · Rot: über 15 ct Abweichung vom Bezug ({STRETCH_LABELS[settings.stretch]}).</p>
  </section>
  <section class="card">
    <div class="row">
      <input class="name" type="text" placeholder="Name, z. B. „vor dem Stimmen“" bind:value={name} />
      <button class="primary" onclick={save}>Speichern</button>
    </div>
    <div class="row actions">
      {#if view.measured < view.plan.length}
        <button onclick={() => (check.evaluating = false)}>Weiter messen</button>
      {/if}
      <button onclick={() => confirm('Messung verwerfen?') && discardCheck()}>Verwerfen</button>
    </div>
  </section>
{:else}
  <section class="card">
    <MicButton />
  </section>

  <section class="card current">
    {#if view.target !== null}
      <div class="muted">Spiele</div>
      <div class="target">{keyName(view.target)}</div>
      <div class="bar"><div style:width="{check.progress * 100}%"></div></div>
      <div class="status">
        {#if input.mic !== 'on'}
          <span class="muted">Mikrofon ist aus.</span>
        {:else if check.wrong !== null}
          <span class="warn">Gehört: {keyName(check.wrong)} – erwartet {keyName(view.target)}</span>
        {:else if check.progress > 0}
          <span class="muted">Messe …</span>
        {:else}
          <span class="muted">Warte auf den Ton …</span>
        {/if}
      </div>
      <Keyboard from={kbRange.from} to={kbRange.to} highlights={{ [view.target]: 'target' }} labels="c" interactive={false} height="5rem" />
    {:else}
      <div class="target small-t">Alle Tasten gemessen</div>
    {/if}
    {#if view.last && view.lastDev !== undefined}
      <p class="last">
        ✓ {keyName(view.last.midi)}: <b>{formatCents(view.lastDev)}</b>
        <span class="muted">(± {view.last.spread.toFixed(1)})</span>
      </p>
    {/if}
    <div class="row actions">
      <button onclick={() => sessionAction((s) => s.previous())}>◀ Zurück</button>
      <button onclick={() => sessionAction((s) => s.skip())} disabled={view.target === null}>Überspringen ▶</button>
      <span class="spacer"></span>
      <span class="muted">{view.measured} / {view.plan.length}</span>
      <button class="primary" onclick={() => (check.evaluating = true)} disabled={!view.stats}>Auswerten</button>
    </div>
  </section>

  <section class="card">
    <div class="row">
      <h2>Stimmungskarte</h2>
      <span class="spacer"></span>
      <span class="muted small">Taste antippen = neu messen</span>
    </div>
    <TuningMap values={view.values} planned={view.plan} target={view.target} onselect={(m) => sessionAction((s) => s.focus(m))} />
  </section>
{/if}

<style>
  .options {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    margin: 0.75rem 0;
  }
  .options label {
    display: flex;
    gap: 0.5rem;
    align-items: center;
  }
  .small {
    font-size: 0.82rem;
  }
  .primary {
    background: var(--accent);
    color: var(--on-accent);
    border-color: var(--accent-text);
    font-weight: 600;
  }
  .spacer {
    flex: 1;
  }
  .current {
    text-align: center;
  }
  .target {
    font-size: 3.4rem;
    font-weight: 700;
    line-height: 1.1;
  }
  .small-t {
    font-size: 1.6rem;
  }
  .bar {
    height: 6px;
    background: var(--surface-2);
    border-radius: 3px;
    margin: 0.5rem auto;
    max-width: 22rem;
    overflow: hidden;
  }
  .bar div {
    height: 100%;
    background: var(--ok-text);
    transition: width 80ms linear;
  }
  .status {
    min-height: 1.5rem;
    margin-bottom: 0.6rem;
  }
  .warn {
    color: var(--warn-text);
  }
  .last {
    margin: 0.7rem 0 0;
  }
  .actions {
    margin-top: 0.8rem;
  }
  .name {
    flex: 1;
    min-width: 12rem;
    background: var(--surface-2);
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 0.55rem 0.7rem;
  }
</style>
