<script lang="ts">
  /** Chords taken over one by one: a progression to keep, copy or play again. */
  import { parseKey } from '../../core/theory/harmony';
  import { settings } from '../../lib/settings.svelte';
  import { chordSettings as cs, clearTranscript, recall, recognizer as rec, removeFromTranscript } from '../../lib/recognizer.svelte';
  import { describeKeys } from './text';

  const key = $derived(parseKey(cs.key));
  const items = $derived(rec.transcript.map((e) => describeKeys(e.keys, e.pick, key, settings.naming)));
  let copied = $state(false);

  async function copy() {
    const text = items.map((i) => i.symbol).join(' – ') + (key && items.some((i) => i.numeral) ? `\n${items.map((i) => i.numeral || '?').join(' – ')}` : '');
    try {
      await navigator.clipboard.writeText(text);
      copied = true;
      setTimeout(() => (copied = false), 1500);
    } catch {
      /* no clipboard access */
    }
  }

  function clear() {
    if (confirm('Mitschrift löschen?')) clearTranscript();
  }
</script>

<section class="card">
  <h2>Mitschrift</h2>
  {#if items.length}
    <ol class="list">
      {#each items as item, i (i)}
        <li>
          <button class="entry" onclick={() => recall(i)} title="wieder anzeigen">
            <b>{item.symbol}</b>
            {#if item.numeral}<span class="muted small">{item.numeral}</span>{/if}
          </button>
          <button class="remove" onclick={() => removeFromTranscript(i)} aria-label="entfernen">×</button>
        </li>
      {/each}
    </ol>
    <div class="row actions">
      <button onclick={copy}>{copied ? 'Kopiert' : 'Als Text kopieren'}</button>
      <span class="spacer"></span>
      <button class="quiet" onclick={clear}>Leeren</button>
    </div>
  {:else}
    <p class="muted small">Noch leer – „Übernehmen“ hängt den angezeigten Akkord hier an.</p>
  {/if}
</section>

<style>
  .list {
    list-style: none;
    padding: 0;
    margin: 0 0 0.75rem;
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
  }
  li {
    display: flex;
    align-items: stretch;
    background: var(--surface-2);
    border-radius: 10px;
    overflow: hidden;
  }
  .entry {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    border: none;
    background: transparent;
    padding: 0.35rem 0.4rem 0.35rem 0.7rem;
    min-height: 2.6rem;
    line-height: 1.2;
  }
  .remove {
    border: none;
    background: transparent;
    color: var(--muted);
    padding: 0 0.6rem;
    min-height: 0;
    font-size: 1.1rem;
  }
  .small {
    font-size: 0.8rem;
  }
  .quiet {
    color: var(--muted);
  }
</style>
