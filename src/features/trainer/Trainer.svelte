<script lang="ts">
  /**
   * Notentrainer: a task is shown (notes, keys, names or symbol) and played on the piano
   * (microphone), a MIDI keyboard or the screen keyboard.
   */
  import Keyboard, { type Highlight } from '../../ui/Keyboard.svelte';
  import MicButton from '../../ui/MicButton.svelte';
  import { input, midiSupported, toggleMidi } from '../../lib/input.svelte';
  import { settings } from '../../lib/settings.svelte';
  import {
    attachTrainer,
    checkSelection,
    clearSelection,
    nextTask,
    reveal,
    syncTask,
    toggleKey,
    trainer,
    trainerSettings as ts,
  } from '../../lib/trainer.svelte';
  import { keyboardRange, LEVELS } from '../../core/trainer/tasks';
  import { mod } from '../../core/theory/notes';
  import TaskView from './TaskView.svelte';
  import TrainerSettings from './TrainerSettings.svelte';
  import { feedbackLines, keyName } from './text';

  // inputs (microphone analysis, MIDI) only while the trainer is open
  $effect(() => attachTrainer());
  // a new task when the settings change what is asked
  $effect(() => syncTask());

  const range = $derived(keyboardRange(ts));
  const task = $derived(trainer.task);

  /** does a played key belong to the task (by the chosen evaluation)? */
  function fits(m: number): boolean {
    if (!task) return false;
    return ts.mode === 'exact' ? task.tones.some((t) => t.midi === m) : task.tones.some((t) => mod(t.midi, 12) === mod(m, 12));
  }

  const highlights = $derived.by(() => {
    const h: Record<number, Highlight> = {};
    if (!task) return h;
    const { phase, source } = trainer;
    if (ts.display === 'keys' || phase === 'revealed') for (const t of task.tones) h[t.midi] = 'target';
    if (phase === 'ok') {
      for (const m of source === 'mic' ? task.tones.map((t) => t.midi) : trainer.played) h[m] = 'correct';
    } else if (trainer.result && (phase === 'wrong' || phase === 'revealed')) {
      if (source === 'mic') for (const m of trainer.result.extra) h[m] = 'wrong';
      else {
        for (const m of trainer.played) h[m] = fits(m) ? 'correct' : 'wrong';
        if (trainer.result.wrongBass && trainer.played.length) h[Math.min(...trainer.played)] = 'wrong';
      }
    }
    if (phase === 'ask' || phase === 'revealed') {
      for (const m of trainer.played) if (source !== 'mic') h[m] = 'active';
      for (const m of trainer.selection) h[m] = 'active';
    }
    if (phase === 'wrong') for (const m of trainer.selection) if (!trainer.played.includes(m)) h[m] = 'active';
    return h;
  });

  const lines = $derived(task && trainer.result ? feedbackLines(task, trainer.result, ts.mode, settings.naming) : []);
  const pendingLines = $derived(task && trainer.pending ? feedbackLines(task, trainer.pending, ts.mode, settings.naming) : []);
  const heardNames = $derived(trainer.heard.map((m) => keyName(m, ts.mode, settings.naming)));
  const micOn = $derived(input.mic === 'on');

  function onpress(m: number) {
    if (trainer.phase === 'wrong' && trainer.source === 'touch') {
      // a new try: start from the keys of the last one
      trainer.phase = 'ask';
      trainer.result = null;
    }
    toggleKey(m);
  }
</script>

<div class="page">
  <section class="card">
    <div class="row head">
      <h2>{LEVELS[ts.level].name}</h2>
      <span class="spacer"></span>
      <span class="score" title="richtig · falsch · Serie">
        <span class="ok">✓ {trainer.score.right}</span>
        <span class="bad">✗ {trainer.score.wrong}</span>
        <span class="muted">Serie {trainer.score.streak}{trainer.score.best > trainer.score.streak ? ` (beste ${trainer.score.best})` : ''}</span>
      </span>
    </div>

    {#if task}
      <TaskView {task} display={ts.display} mode={ts.mode} register={ts.register} naming={settings.naming} revealed={trainer.phase === 'revealed'} />
    {:else}
      <p class="muted">Keine Aufgabe möglich – wähle in den Einstellungen mindestens {ts.level === 2 ? 'ein Intervall' : 'einen Akkord'}.</p>
    {/if}

    <div class="feedback {trainer.phase}" aria-live="polite">
      {#if trainer.phase === 'ok'}
        <b>Richtig!</b>
        {#if trainer.counted}<span class="muted">(zählt nicht mehr)</span>{/if}
      {:else if trainer.phase === 'wrong'}
        {#if lines.length}
          {#each lines as l (l)}<div>{l}</div>{/each}
        {:else}
          <div>Nicht sicher erkannt – spiel es noch einmal.</div>
        {/if}
      {:else if trainer.phase === 'revealed'}
        <span class="muted">Spiel die Lösung nach oder gehe weiter.</span>
        {#each lines as l (l)}<div class="muted">{l}</div>{/each}
      {:else if pendingLines.length}
        {#each pendingLines as l (l)}<div class="muted">{l.replace('Es fehlt:', 'Es fehlt noch:')}</div>{/each}
      {:else if micOn}
        <span class="muted">{trainer.micStatus === 'listening' ? 'Ich höre zu …' : 'Spiel am Klavier …'}</span>
      {:else}
        <span class="muted">Mikrofon starten, MIDI verbinden oder Tasten antippen und prüfen.</span>
      {/if}
    </div>

    <div class="row actions">
      <button class="primary" onclick={checkSelection} disabled={!trainer.selection.length || trainer.phase === 'ok'}>Prüfen</button>
      <button onclick={reveal} disabled={!task || trainer.phase === 'ok' || trainer.phase === 'revealed'}>Lösung</button>
      <span class="spacer"></span>
      <button onclick={nextTask}>{trainer.phase === 'ok' || trainer.phase === 'revealed' ? 'Weiter' : 'Überspringen'}</button>
    </div>
  </section>

  <section class="kbd">
    <Keyboard from={range.from} to={range.to} {highlights} labels={settings.keyLabels} naming={settings.naming} height="8.5rem" {onpress} />
    <div class="row below">
      <span class="muted small">Antippen wählt Tasten aus.</span>
      <span class="spacer"></span>
      <button onclick={clearSelection} disabled={!trainer.selection.length}>Leeren</button>
    </div>
  </section>

  <section class="card">
    <h2>Eingabe</h2>
    <MicButton />
    {#if micOn}
      <div class="heard">
        <span class="muted small">Gehört:</span>
        {#each heardNames as n, i (i)}<span class="chip">{n}</span>{:else}<span class="muted small">–</span>{/each}
      </div>
    {/if}
    {#if midiSupported}
      <div class="row midi">
        <button onclick={toggleMidi} class:on={input.midiOn}>{input.midiOn ? 'MIDI trennen' : 'MIDI verbinden'}</button>
        {#if input.midiOn}<span class="muted small">{input.midiDevices.length ? input.midiDevices.join(', ') : 'kein Gerät gefunden'}</span>{/if}
        {#if input.midiError}<span class="err small">{input.midiError}</span>{/if}
      </div>
    {/if}
  </section>

  <TrainerSettings />
</div>

<style>
  .page {
    display: flex;
    flex-direction: column;
    gap: 0.9rem;
  }
  .head {
    margin-bottom: 0.6rem;
  }
  .spacer {
    flex: 1;
  }
  .score {
    display: inline-flex;
    gap: 0.7rem;
    font-variant-numeric: tabular-nums;
    font-size: 0.95rem;
  }
  .score .ok {
    color: #7fd18b;
  }
  .score .bad {
    color: #f08a7e;
  }
  .feedback {
    min-height: 2.6rem;
    margin: 0.75rem 0 0.25rem;
    padding: 0.5rem 0.75rem;
    border-radius: 10px;
    background: var(--surface-2);
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 0.15rem;
  }
  .feedback.ok {
    background: color-mix(in srgb, #2f9a43 35%, var(--surface-2));
    font-size: 1.15rem;
    flex-direction: row;
    align-items: center;
    justify-content: flex-start;
    gap: 0.5rem;
  }
  .feedback.wrong {
    background: color-mix(in srgb, #c43c2c 30%, var(--surface-2));
  }
  .actions {
    margin-top: 0.6rem;
    flex-wrap: nowrap;
    gap: 0.45rem;
  }
  .actions button {
    padding: 0.5rem 0.75rem;
  }
  button.primary:not(:disabled) {
    background: var(--accent);
    color: #1a1a1a;
    border-color: var(--accent);
  }
  .below {
    margin-top: 0.4rem;
  }
  .small {
    font-size: 0.85rem;
  }
  .heard {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.4rem;
    margin-top: 0.7rem;
    min-height: 1.9rem;
  }
  .chip {
    background: var(--surface-2);
    border-radius: 999px;
    padding: 0.15rem 0.6rem;
  }
  .midi {
    margin-top: 0.7rem;
  }
  button.on {
    background: var(--accent);
    color: #1a1a1a;
  }
  .err {
    color: #f08a7e;
  }
</style>
