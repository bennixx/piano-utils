<script lang="ts">
  /** Result of a finished session, with its mistakes and how to go on. */
  import { describeTask } from '../../core/trainer/stats';
  import { LEVELS } from '../../core/trainer/tasks';
  import { settings } from '../../lib/settings.svelte';
  import { backToSetup, session, startSession } from '../../lib/trainer.svelte';
  import { clock, seconds } from './text';

  const s = $derived(session.summary!);
  const answered = $derived(s.right + s.wrong);
  const share = $derived(answered ? Math.round((100 * s.right) / answered) : 0);
  const title = $derived(
    s.flow === 'streak' ? (s.stopped ? 'Serie abgebrochen' : 'Serie beendet') : s.flow === 'time' && !s.stopped ? 'Zeit abgelaufen' : 'Session beendet',
  );
  const headline = $derived(s.flow === 'streak' ? `Serie: ${s.bestStreak}` : `${s.right} von ${s.tasks} richtig`);
</script>

<div class="page">
  <section class="card">
    <h2>{title}</h2>
    <div class="headline">{headline}</div>
    <div class="muted">{s.flow === 'repeat' ? 'Fehler wiederholen' : LEVELS[s.level].name}{answered ? ` · ${share} % richtig` : ''}</div>
    <div class="bar"><div style:width="{s.tasks ? (100 * s.right) / s.tasks : 0}%"></div></div>

    <dl>
      <div><dt>Richtig</dt><dd class="ok">{s.right}</dd></div>
      <div><dt>Falsch</dt><dd class="bad">{s.wrong}</dd></div>
      <div><dt>Übersprungen</dt><dd>{s.skipped}</dd></div>
      <div><dt>Ø Antwortzeit</dt><dd>{seconds(s.avgMs)}</dd></div>
      <div><dt>Beste Serie</dt><dd>{s.bestStreak}</dd></div>
      <div><dt>Dauer</dt><dd>{clock(s.durationMs)}</dd></div>
    </dl>

    {#if session.mistakes.length}
      <h3>Fehler</h3>
      <div class="mistakes">
        {#each session.mistakes as t (t.id)}<span class="chip">{describeTask(t.id, settings.naming)}</span>{/each}
      </div>
    {/if}

    <div class="actions">
      {#if session.mistakes.length}
        <button class="primary" onclick={() => startSession($state.snapshot(session.mistakes))}>Fehler wiederholen ({session.mistakes.length})</button>
      {/if}
      <button class:primary={!session.mistakes.length} onclick={() => startSession()}>Neue Session</button>
      <button onclick={backToSetup}>Einstellungen</button>
    </div>
  </section>
</div>

<style>
  .page {
    display: flex;
    flex-direction: column;
    gap: 0.9rem;
  }
  .headline {
    font-size: 2.2rem;
    font-weight: 700;
    line-height: 1.15;
  }
  .bar {
    height: 6px;
    border-radius: 3px;
    background: color-mix(in srgb, #c43c2c 45%, var(--surface-2));
    overflow: hidden;
    margin: 0.75rem 0 1rem;
  }
  .bar > div {
    height: 100%;
    background: #2f9a43;
  }
  dl {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(7.5rem, 1fr));
    gap: 0.6rem;
    margin: 0;
  }
  dl div {
    background: var(--surface-2);
    border-radius: 10px;
    padding: 0.5rem 0.7rem;
  }
  dt {
    font-size: 0.8rem;
    color: var(--muted);
  }
  dd {
    margin: 0.15rem 0 0;
    font-size: 1.25rem;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  .ok {
    color: var(--ok-text);
  }
  .bad {
    color: var(--bad-text);
  }
  h3 {
    font-size: 0.85rem;
    color: var(--muted);
    font-weight: 600;
    margin: 1.1rem 0 0.5rem;
  }
  .mistakes {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
  }
  .chip {
    background: var(--surface-2);
    border-radius: 999px;
    padding: 0.2rem 0.65rem;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    margin-top: 1.2rem;
  }
  .primary {
    background: var(--accent);
    color: var(--on-accent);
    border-color: var(--accent-text);
    font-weight: 600;
  }
</style>
