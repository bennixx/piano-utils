<script lang="ts">
  import LiveTuner from './LiveTuner.svelte';
  import TuningCheck from './TuningCheck.svelte';
  import History from './History.svelte';
  import { audioEngine } from '../../core/audio/engine';
  import { settings } from '../../lib/settings.svelte';
  import { ui } from '../../lib/tuning.svelte';

  // measure from the partials while the tuner is open (returns the release as cleanup)
  $effect(() => audioEngine.useTune(settings.a4));

  const TABS = [
    { id: 'live', label: 'Live' },
    { id: 'check', label: 'Check' },
    { id: 'history', label: 'Verlauf' },
  ] as const;
</script>

<div class="page">
  <div class="tabs" role="tablist">
    {#each TABS as t (t.id)}
      <button role="tab" aria-selected={ui.tunerTab === t.id} class:sel={ui.tunerTab === t.id} onclick={() => (ui.tunerTab = t.id)}>
        {t.label}
      </button>
    {/each}
  </div>
  {#if ui.tunerTab === 'live'}
    <LiveTuner />
  {:else if ui.tunerTab === 'check'}
    <TuningCheck />
  {:else}
    <History />
  {/if}
</div>

<style>
  .page {
    display: flex;
    flex-direction: column;
    gap: 0.9rem;
  }
  .tabs {
    display: flex;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 12px;
    padding: 3px;
  }
  .tabs button {
    flex: 1;
    border: none;
    background: transparent;
    min-height: 2.3rem;
    padding: 0.4rem 0.5rem;
    color: var(--muted);
  }
  .tabs button.sel {
    background: var(--surface-2);
    color: var(--text);
  }
</style>
