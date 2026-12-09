<script lang="ts">
  import TuningMap from '../../ui/TuningMap.svelte';
  import TuningSummary from './TuningSummary.svelte';
  import { computeStats, deviations, formatCents } from '../../core/tuning/stats';
  import type { SavedCheck } from '../../core/tuning/storage';
  import { settings } from '../../lib/settings.svelte';
  import { tuningStore } from '../../lib/tuning.svelte';

  let checks = $state<SavedCheck[]>(tuningStore.list());
  let openId = $state<string | null>(null);
  let compareId = $state<string>('');

  const fmtDate = (iso: string) =>
    new Date(iso).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

  const summaries = $derived(
    checks.map((c) => ({ check: c, stats: computeStats(deviations(c.results, settings.stretch)) })),
  );

  const open = $derived(summaries.find((s) => s.check.id === openId) ?? null);

  const mapValues = $derived.by(() => {
    if (!open) return new Map<number, number>();
    const cur = new Map(deviations(open.check.results, settings.stretch).map((d) => [d.midi, d.dev]));
    const other = checks.find((c) => c.id === compareId);
    if (!other) return cur;
    // difference: how much each key has moved since the other measurement
    const prev = new Map(deviations(other.results, settings.stretch).map((d) => [d.midi, d.dev]));
    const diff = new Map<number, number>();
    for (const [m, v] of cur) if (prev.has(m)) diff.set(m, v - prev.get(m)!);
    return diff;
  });

  function remove(c: SavedCheck) {
    if (!confirm(`„${c.name}“ löschen? Das lässt sich nicht rückgängig machen.`)) return;
    tuningStore.remove(c.id);
    checks = tuningStore.list();
    if (openId === c.id) openId = null;
  }
</script>

{#if checks.length === 0}
  <section class="card">
    <h2>Verlauf</h2>
    <p class="muted">Noch keine gespeicherten Messungen. Mach einen Stimmungs-Check und speichere ihn am Ende.</p>
  </section>
{:else if open}
  <section class="card">
    <div class="row">
      <button onclick={() => ((openId = null), (compareId = ''))}>◀ Liste</button>
      <div>
        <div class="title">{open.check.name}</div>
        <div class="muted small">{fmtDate(open.check.date)} · A4 = {open.check.a4} Hz</div>
      </div>
    </div>
  </section>
  {#if open.stats}
    <section class="card"><TuningSummary stats={open.stats} a4={open.check.a4} /></section>
  {/if}
  <section class="card">
    <div class="row">
      <h2>{compareId ? 'Veränderung' : 'Stimmungskarte'}</h2>
      <span class="spacer"></span>
      <label class="small">
        Vergleichen mit
        <select bind:value={compareId}>
          <option value="">–</option>
          {#each checks.filter((c) => c.id !== open.check.id) as c (c.id)}
            <option value={c.id}>{c.name} ({fmtDate(c.date)})</option>
          {/each}
        </select>
      </label>
    </div>
    <TuningMap values={mapValues} />
    {#if compareId}
      <p class="muted small">Balken = wie weit sich jede Taste seit der anderen Messung verschoben hat (in Cent).</p>
    {/if}
  </section>
  <button class="danger" onclick={() => remove(open.check)}>Messung löschen</button>
{:else}
  <section class="card list">
    <h2>Gespeicherte Messungen</h2>
    {#each summaries as { check: c, stats } (c.id)}
      <button class="item" onclick={() => (openId = c.id)}>
        <span class="title">{c.name}</span>
        <span class="muted small">{fmtDate(c.date)} · {c.results.length} Tasten</span>
        {#if stats}
          <span class="small g{stats.grade.level}">{stats.grade.label} · ± {stats.spread.toFixed(1)} ct · Lage {formatCents(stats.mean)}</span>
        {/if}
      </button>
    {/each}
  </section>
{/if}

<style>
  .list {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }
  .item {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 0.15rem;
    text-align: left;
    padding: 0.7rem 0.9rem;
  }
  .title {
    font-weight: 600;
  }
  .small {
    font-size: 0.82rem;
  }
  .spacer {
    flex: 1;
  }
  .g0, .g1 { color: var(--ok-text); }
  .g2 { color: var(--amber-text); }
  .g3 { color: var(--orange-text); }
  .g4 { color: var(--bad-text); }
  .danger {
    align-self: flex-start;
    color: var(--bad-text);
  }
  select {
    max-width: 14rem;
  }
</style>
