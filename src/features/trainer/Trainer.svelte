<script lang="ts">
  /** Notentrainer: set up a session, practise, see the result. */
  import { session } from '../../lib/trainer.svelte';
  import SessionRun from './SessionRun.svelte';
  import SessionSetup from './SessionSetup.svelte';
  import SessionSummary from './SessionSummary.svelte';
</script>

{#if session.view === 'run'}
  <SessionRun />
{:else if session.view === 'summary' && session.summary}
  <SessionSummary />
{:else}
  <SessionSetup />
{/if}
