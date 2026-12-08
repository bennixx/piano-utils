<script lang="ts">
  import Lab from './Lab.svelte';
  import Recorder from './Recorder.svelte';

  let tab = $state<'input' | 'record'>(location.hash.includes('aufnahmen') ? 'record' : 'input');
</script>

<div class="page">
  <div class="tabs" role="tablist">
    <button role="tab" aria-selected={tab === 'input'} class:sel={tab === 'input'} onclick={() => (tab = 'input')}>Eingabe</button>
    <button role="tab" aria-selected={tab === 'record'} class:sel={tab === 'record'} onclick={() => (tab = 'record')}>Testaufnahmen</button>
  </div>
  {#if tab === 'input'}
    <Lab />
  {:else}
    <Recorder />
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
    color: var(--muted);
  }
  .tabs button.sel {
    background: var(--surface-2);
    color: var(--text);
  }
</style>
