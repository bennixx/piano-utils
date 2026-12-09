<script lang="ts">
  import type { CheckMode, Register, Task } from '../../core/trainer/tasks';
  import { noteName, type NamingSystem } from '../../core/theory/notes';
  import type { Display } from '../../lib/trainer.svelte';
  import Staff from '../../ui/Staff.svelte';
  import { namesText, promptText, symbolText } from './text';

  interface Props {
    task: Task;
    display: Display;
    mode: CheckMode;
    register: Register;
    naming: NamingSystem;
    /** the solution is shown: notation and names besides the chosen display */
    revealed?: boolean;
    /** optional chord tones may be left out (shown in brackets) */
    optionalMayMiss?: boolean;
  }

  let { task, display, mode, register, naming, revealed = false, optionalMayMiss = false }: Props = $props();

  // a single note has no symbol of its own
  const shown = $derived(display === 'symbol' && task.kind === 'note' ? 'names' : display);
  const clef = $derived(task.kind === 'chord' ? (register === 'treble' ? 'treble' : 'grand') : register === 'grand' ? 'grand' : register);
  const symbol = $derived(symbolText(task, mode, naming));
  const names = $derived(namesText(task, mode, naming, optionalMayMiss));
  const keyName = $derived(task.key ? `${noteName(task.key.tonic, naming)}-Dur` : '');
</script>

<div class="task">
  <div class="prompt muted">
    {shown === 'keys' ? (task.kind === 'note' ? 'Spiele die markierte Taste' : 'Spiele die markierten Tasten') : promptText(task)}
    {#if mode === 'classes' && task.kind !== 'note'}<span class="hint">· Lage und Oktave egal</span>{/if}
    {#if mode === 'classes' && task.kind === 'note'}<span class="hint">· Oktave egal</span>{/if}
    {#if keyName && shown !== 'staff'}<span class="hint">· {keyName}</span>{/if}
  </div>

  {#if shown === 'symbol'}
    <div class="big">{symbol.main}</div>
    {#if symbol.sub}<div class="muted">{symbol.sub}</div>{/if}
  {:else if shown === 'names'}
    <div class="big names">{names}</div>
  {/if}

  {#if shown === 'staff' || revealed}
    <Staff notes={task.tones.map((t) => t.note)} {clef} keySig={task.key ?? null} />
  {/if}

  {#if revealed}
    <div class="solution">
      <b>Lösung:</b>
      {names}
      {#if task.kind !== 'note' && shown !== 'symbol'}· {symbol.main}{#if symbol.sub && task.kind === 'chord'} ({symbol.sub}){/if}{/if}
    </div>
  {/if}
</div>

<style>
  .task {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }
  .prompt {
    font-size: 0.95rem;
  }
  .hint {
    font-size: 0.85rem;
  }
  .big {
    font-size: 2.6rem;
    font-weight: 700;
    line-height: 1.15;
  }
  .big.names {
    font-size: 2rem;
  }
  .solution {
    font-size: 1.05rem;
  }
</style>
