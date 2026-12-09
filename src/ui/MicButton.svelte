<script lang="ts">
  import { toDb } from '../core/audio/levels';
  import { input, toggleMic } from '../lib/input.svelte';

  const level = $derived.by(() => {
    // −80 … −10 dBFS: phones deliver the raw signal, a loud piano is often only around −35 dBFS
    return Math.max(0, Math.min(1, (toDb(input.pitch?.rms ?? 0) + 80) / 70));
  });

  const label = $derived(
    {
      off: 'Mikrofon starten',
      starting: 'Starte …',
      on: 'Mikrofon aus',
      denied: 'Mikrofon erlauben',
      error: 'Erneut versuchen',
    }[input.mic],
  );
</script>

<div class="mic">
  <button class:on={input.mic === 'on'} onclick={toggleMic} disabled={input.mic === 'starting'}>
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
      <rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor" />
      <path d="M6 11a6 6 0 0 0 12 0M12 17v4M8 21h8" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" />
    </svg>
    {label}
  </button>
  {#if input.mic === 'on'}
    <div class="meter" title="Pegel"><div style:width="{level * 100}%"></div></div>
  {/if}
</div>
{#if input.mic === 'denied'}
  <p class="err">Der Mikrofon-Zugriff wurde verweigert. Erlaube ihn in den Website-Einstellungen des Browsers.</p>
{:else if input.mic === 'error'}
  <p class="err">Mikrofon konnte nicht gestartet werden: {input.micError}</p>
{/if}

<style>
  .mic {
    display: flex;
    align-items: center;
    gap: 0.75rem;
  }
  button {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
  }
  button.on {
    background: var(--accent);
    color: var(--on-accent);
  }
  .meter {
    flex: 1;
    height: 8px;
    background: var(--surface-2);
    border-radius: 4px;
    overflow: hidden;
  }
  .meter div {
    height: 100%;
    background: linear-gradient(90deg, #5fb36b, #e8a33d 75%, #e0573f);
    transition: width 60ms linear;
  }
  .err {
    color: var(--bad-text);
    font-size: 0.85rem;
    margin: 0.5rem 0 0;
  }
</style>
