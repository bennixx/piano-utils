<script lang="ts">
  import { formatCents, type TuningStats } from '../../core/tuning/stats';
  import { midiNameBoth } from '../../core/theory/notes';
  import { settings } from '../../lib/settings.svelte';

  interface Props {
    stats: TuningStats;
    a4: number;
    planned?: number;
  }
  let { stats, a4, planned }: Props = $props();

  const name = (m: number) => `${midiNameBoth(m, settings.naming)}${Math.floor(m / 12) - 1}`;
</script>

<div class="summary">
  <div class="grade g{stats.grade.level}">{stats.grade.label}</div>
  <div class="muted">
    {stats.count}{planned ? ` von ${planned}` : ''} Tasten gemessen
  </div>

  <div class="facts">
    <div>
      <span class="label">Unreinheit in sich</span>
      <span class="value">± {stats.spread.toFixed(1)} ct</span>
      <span class="muted small">Streuung der Tasten untereinander – das hört man als „verstimmt“.</span>
    </div>
    <div>
      <span class="label">Gesamtlage</span>
      <span class="value">{formatCents(stats.mean)}</span>
      <span class="muted small">
        {#if Math.abs(stats.mean) < 5}
          passt zu A4 = {a4} Hz.
        {:else}
          Das ganze Klavier liegt {stats.mean < 0 ? 'tiefer' : 'höher'} als A4 = {a4} Hz. Allein stört das nicht, nur beim
          Zusammenspiel mit anderen Instrumenten.
        {/if}
      </span>
    </div>
  </div>

  <div class="regions">
    {#each stats.regions as r (r.label)}
      <div>
        <span class="muted small">{r.label}</span>
        <span>{r.mean === null ? '–' : formatCents(r.mean)}</span>
      </div>
    {/each}
  </div>

  {#if stats.worst.length}
    <div class="worst">
      <span class="muted small">Größte Ausreißer (gegenüber der Gesamtlage)</span>
      <div class="chips">
        {#each stats.worst as w (w.midi)}
          <span class="chip">{name(w.midi)} <b>{formatCents(w.dev - stats.mean, 0)}</b></span>
        {/each}
      </div>
    </div>
  {/if}
</div>

<style>
  .summary {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
  }
  .grade {
    font-size: 1.6rem;
    font-weight: 700;
  }
  .g0, .g1 { color: var(--ok-text); }
  .g2 { color: var(--amber-text); }
  .g3 { color: var(--orange-text); }
  .g4 { color: var(--bad-text); }
  .facts {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
    gap: 0.8rem;
  }
  .facts > div {
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
    background: var(--surface-2);
    border-radius: 10px;
    padding: 0.6rem 0.8rem;
  }
  .label {
    font-size: 0.8rem;
    color: var(--muted);
  }
  .value {
    font-size: 1.4rem;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  .small {
    font-size: 0.8rem;
  }
  .regions {
    display: flex;
    gap: 1.2rem;
    flex-wrap: wrap;
  }
  .regions > div {
    display: flex;
    flex-direction: column;
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
    margin-top: 0.3rem;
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
</style>
