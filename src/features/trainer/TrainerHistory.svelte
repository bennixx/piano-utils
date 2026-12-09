<script lang="ts">
  /** Past sessions and the statistics per task of the chosen level. */
  import Keyboard from '../../ui/Keyboard.svelte';
  import { CHORD_TYPE_BY_ID, chordSymbol } from '../../core/theory/chords';
  import { describeTask, groupStats, levelOf, weakest } from '../../core/trainer/stats';
  import { INTERVAL_SHORT, LEVELS, REGISTERS } from '../../core/trainer/tasks';
  import { parseInterval } from '../../core/theory/intervals';
  import { transposeSpelled } from '../../core/theory/notes';
  import { settings } from '../../lib/settings.svelte';
  import { clearRecords, itemStats, records, trainerSettings as ts } from '../../lib/trainer.svelte';
  import { FLOW_NAMES, seconds } from './text';

  let tab = $state<'history' | 'stats'>('history');
  let showAll = $state(false);

  const sessions = $derived(showAll ? records.sessions : records.sessions.slice(0, 8));

  function when(iso: string): string {
    const d = new Date(iso);
    return d.toLocaleString('de-DE', { weekday: 'short', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });
  }

  /** red (0) → yellow → green (1) */
  const heat = (score: number) => `hsl(${Math.round(score * 120)} 55% 42%)`;
  const pct = (right: number, n: number) => (n ? Math.round((100 * right) / n) : 0);

  const stats = $derived(itemStats());
  const levelItems = $derived(Object.entries(stats).filter(([id]) => levelOf(id) === ts.level));
  const totals = $derived(levelItems.reduce((t, [, s]) => ({ n: t.n + s.n, right: t.right + s.right }), { n: 0, right: 0 }));
  const groups = $derived(groupStats(stats, ts.level).sort((a, b) => a.score - b.score));
  const weak = $derived(weakest(stats, ts.level));

  // single notes: success per key as colours on the keyboard
  const noteColors = $derived.by(() => {
    const acc: Record<number, { score: number; n: number }> = {};
    for (const [id, s] of levelItems) {
      const midi = Number(id.split(':')[1]);
      const e = (acc[midi] ??= { score: 0, n: 0 });
      e.score += s.score * s.n;
      e.n += s.n;
    }
    return Object.fromEntries(Object.entries(acc).map(([m, e]) => [Number(m), heat(e.score / e.n)]));
  });

  const C = { letter: 'C', acc: 0 } as const;
  function groupLabel(g: string): string {
    const [kind, a] = g.split(':');
    if (kind === 'i') return INTERVAL_SHORT[Number(a)];
    if (kind === 's') {
      const i = parseInterval(a);
      return chordSymbol({ root: C, type: CHORD_TYPE_BY_ID.get('maj')!, bass: transposeSpelled(C, i.steps, i.semitones) }, settings.naming);
    }
    const type = CHORD_TYPE_BY_ID.get(a);
    return type ? chordSymbol({ root: C, type, bass: null }, settings.naming) : g;
  }

  function reset() {
    if (confirm('Verlauf und Statistik des Trainers löschen?')) clearRecords();
  }
</script>

<section class="card">
  <div class="tabs" role="tablist">
    <button role="tab" aria-selected={tab === 'history'} class:sel={tab === 'history'} onclick={() => (tab = 'history')}>Verlauf</button>
    <button role="tab" aria-selected={tab === 'stats'} class:sel={tab === 'stats'} onclick={() => (tab = 'stats')}>Statistik</button>
  </div>

  {#if tab === 'history'}
    {#if !records.sessions.length}
      <p class="muted">Noch keine Sessions.</p>
    {:else}
      <ul class="sessions">
        {#each sessions as s (s.id)}
          {@const answered = s.right + s.wrong}
          <li>
            <div class="row">
              <span class="muted small">{when(s.date)}</span>
              <span class="spacer"></span>
              <span class="small">{s.flow === 'repeat' ? FLOW_NAMES.repeat : LEVELS[s.level].name}</span>
            </div>
            <div class="row">
              <b>{s.right}/{s.tasks}</b>
              <span class="muted small">
                {pct(s.right, answered)} % · Ø {seconds(s.avgMs)}
                {#if s.flow === 'streak'}· Serie {s.bestStreak}{/if}
                {#if s.flow === 'time'}· {Math.round(s.durationMs / 60000)} min{/if}
                {#if s.stopped}· abgebrochen{/if}
              </span>
            </div>
            <div class="mini"><div style:width="{pct(s.right, s.tasks)}%"></div></div>
          </li>
        {/each}
      </ul>
      {#if records.sessions.length > 8}
        <button class="link" onclick={() => (showAll = !showAll)}>{showAll ? 'weniger' : `alle ${records.sessions.length} anzeigen`}</button>
      {/if}
    {/if}
  {:else}
    <p class="muted small">{LEVELS[ts.level].name}: {totals.n ? `${totals.n} Antworten, ${pct(totals.right, totals.n)} % richtig` : 'noch keine Antworten'}</p>

    {#if ts.level === 1 && totals.n}
      <Keyboard from={REGISTERS.grand.from} to={REGISTERS.grand.to} colors={noteColors} interactive={false} labels="c" height="5rem" />
      <p class="muted small legend"><span class="dot" style:background={heat(0)}></span> schwach <span class="dot" style:background={heat(0.5)}></span> <span class="dot" style:background={heat(1)}></span> sicher</p>
    {:else if groups.length}
      <div class="groups">
        {#each groups as g (g.group)}
          <span class="group" style:border-color={heat(g.score)} title="{g.n} Antworten">
            <b>{groupLabel(g.group)}</b>
            <span style:color={heat(g.score)}>{pct(g.right, g.n)} %</span>
          </span>
        {/each}
      </div>
    {/if}

    {#if weak.length}
      <h3>Am schwächsten</h3>
      <ul class="weak">
        {#each weak as w (w.id)}
          <li>
            <span>{describeTask(w.id, settings.naming)}</span>
            <span class="muted small">{w.stat.right}/{w.stat.n} richtig</span>
          </li>
        {/each}
      </ul>
    {/if}

    {#if records.sessions.length || Object.keys(stats).length}
      <button class="reset" onclick={reset}>Verlauf und Statistik löschen</button>
    {/if}
  {/if}
</section>

<style>
  .tabs {
    display: flex;
    background: var(--surface-2);
    border-radius: 10px;
    padding: 3px;
    gap: 2px;
    margin-bottom: 0.75rem;
  }
  .tabs button {
    flex: 1;
    border: none;
    background: transparent;
    min-height: 2.2rem;
    color: var(--muted);
  }
  .tabs button.sel {
    background: var(--surface);
    color: var(--text);
  }
  .sessions,
  .weak {
    list-style: none;
    padding: 0;
    margin: 0;
  }
  .sessions li {
    padding: 0.5rem 0;
    border-bottom: 1px solid var(--border);
  }
  .sessions li:last-child {
    border-bottom: none;
  }
  .row {
    gap: 0.5rem;
  }
  .spacer {
    flex: 1;
  }
  .small {
    font-size: 0.85rem;
  }
  .mini {
    height: 3px;
    background: color-mix(in srgb, #c43c2c 45%, var(--surface-2));
    border-radius: 2px;
    margin-top: 0.35rem;
    overflow: hidden;
  }
  .mini > div {
    height: 100%;
    background: #2f9a43;
  }
  .link {
    background: none;
    border: none;
    color: var(--accent-text);
    padding: 0.4rem 0;
    min-height: 0;
  }
  .groups {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
  }
  .group {
    display: inline-flex;
    gap: 0.4rem;
    align-items: baseline;
    border: 1px solid;
    border-radius: 999px;
    padding: 0.2rem 0.65rem;
    font-size: 0.9rem;
  }
  h3 {
    font-size: 0.85rem;
    color: var(--muted);
    font-weight: 600;
    margin: 1rem 0 0.4rem;
  }
  .weak li {
    display: flex;
    justify-content: space-between;
    padding: 0.3rem 0;
    border-bottom: 1px solid var(--border);
  }
  .legend {
    display: flex;
    align-items: center;
    gap: 0.35rem;
    margin-top: 0.4rem;
  }
  .dot {
    display: inline-block;
    width: 0.8rem;
    height: 0.8rem;
    border-radius: 3px;
  }
  .reset {
    margin-top: 1rem;
    font-size: 0.85rem;
    color: var(--muted);
  }
</style>
