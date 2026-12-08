<script lang="ts">
  import { CHORD_TYPE_BY_ID, chordSymbol } from '../../core/theory/chords';
  import { INTERVAL_SHORT, INTERVAL_SIZES, LEVELS, REGISTERS, SEVENTH_TYPES, TRIAD_TYPES, type CheckMode, type Level, type Register } from '../../core/trainer/tasks';
  import { settings } from '../../lib/settings.svelte';
  import { trainerSettings as ts, type Display } from '../../lib/trainer.svelte';

  const DISPLAYS: { id: Display; label: string }[] = [
    { id: 'staff', label: 'Noten' },
    { id: 'keys', label: 'Tasten' },
    { id: 'names', label: 'Namen' },
    { id: 'symbol', label: 'Symbol' },
  ];
  const MODES: { id: CheckMode; label: string; info: string }[] = [
    { id: 'classes', label: 'Tonnamen', info: 'Die richtigen Töne in beliebiger Oktave und Lage.' },
    { id: 'inversion', label: 'Umkehrung', info: 'Zusätzlich muss der tiefste Ton stimmen.' },
    { id: 'exact', label: 'Exakt', info: 'Genau die gezeigten Tasten.' },
  ];

  const levels = Object.entries(LEVELS).map(([k, v]) => ({ id: Number(k) as Level, ...v }));
  const registers = Object.entries(REGISTERS).map(([k, v]) => ({ id: k as Register, name: v.name }));
  const types = $derived(ts.level === 3 ? TRIAD_TYPES : SEVENTH_TYPES);
  const C = { letter: 'C', acc: 0 } as const;

  function toggle<T>(list: T[], x: T): T[] {
    return list.includes(x) ? list.filter((y) => y !== x) : [...list, x];
  }
</script>

<details class="card settings">
  <summary>Einstellungen</summary>

  <div class="field">
    <span class="label">Stufe</span>
    <div class="seg wrap">
      {#each levels as l (l.id)}
        <button class:sel={ts.level === l.id} onclick={() => (ts.level = l.id)}>{l.id} {l.name}</button>
      {/each}
    </div>
  </div>

  <div class="field">
    <span class="label">Aufgabe als</span>
    <div class="seg">
      {#each DISPLAYS as d (d.id)}
        <button class:sel={ts.display === d.id} disabled={d.id === 'symbol' && ts.level === 1} onclick={() => (ts.display = d.id)}>{d.label}</button>
      {/each}
    </div>
  </div>

  <div class="field">
    <span class="label">Bewertung</span>
    <div class="seg">
      {#each MODES as m (m.id)}
        <button class:sel={ts.mode === m.id} disabled={m.id === 'inversion' && ts.level === 1} onclick={() => (ts.mode = m.id)}>{m.label}</button>
      {/each}
    </div>
    <span class="muted small">{MODES.find((m) => m.id === ts.mode)?.info}</span>
  </div>

  <div class="field">
    <span class="label">Lage</span>
    <div class="seg">
      {#each registers as r (r.id)}
        <button class:sel={ts.register === r.id} onclick={() => (ts.register = r.id)}>{r.name}</button>
      {/each}
    </div>
  </div>

  {#if ts.level === 2}
    <div class="field">
      <span class="label">Intervalle</span>
      <div class="chips">
        {#each INTERVAL_SIZES as s (s)}
          <button class="chip" class:sel={ts.intervals.includes(s)} onclick={() => (ts.intervals = toggle(ts.intervals, s))}>{INTERVAL_SHORT[s]}</button>
        {/each}
      </div>
    </div>
  {/if}

  {#if ts.level >= 3}
    <div class="field">
      <span class="label">Akkorde</span>
      <div class="chips">
        {#each types as id (id)}
          {@const t = CHORD_TYPE_BY_ID.get(id)!}
          <button class="chip" class:sel={ts.chordTypes.includes(id)} title={t.name} onclick={() => (ts.chordTypes = toggle(ts.chordTypes, id))}>
            {chordSymbol({ root: C, type: t, bass: null }, settings.naming)}
          </button>
        {/each}
      </div>
    </div>
    <label class="check"><input type="checkbox" bind:checked={ts.inversions} /> Umkehrungen</label>
    {#if ts.level === 4}
      <label class="check"><input type="checkbox" bind:checked={ts.allowNoFifth} /> Quinte darf fehlen</label>
    {/if}
  {/if}

  <label class="check"><input type="checkbox" bind:checked={ts.accidentals} /> {ts.level >= 3 ? 'Grundtöne mit Vorzeichen' : 'Schwarze Tasten (Vorzeichen)'}</label>
  <label class="check"><input type="checkbox" bind:checked={ts.autoNext} /> Nach richtiger Antwort automatisch weiter</label>
</details>

<style>
  .settings summary {
    cursor: pointer;
    font-weight: 600;
    color: var(--muted);
    text-transform: uppercase;
    letter-spacing: 0.06em;
    font-size: 0.8rem;
  }
  .settings[open] summary {
    margin-bottom: 0.75rem;
  }
  .field {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
    margin-bottom: 0.85rem;
  }
  .label {
    font-size: 0.85rem;
    color: var(--muted);
  }
  .small {
    font-size: 0.8rem;
  }
  .seg {
    display: flex;
    background: var(--surface-2);
    border-radius: 10px;
    padding: 3px;
    gap: 2px;
  }
  .seg.wrap {
    flex-wrap: wrap;
  }
  .seg button {
    flex: 1;
    border: none;
    background: transparent;
    min-height: 2.2rem;
    padding: 0.35rem 0.5rem;
    color: var(--muted);
    white-space: nowrap;
  }
  .seg button.sel {
    background: var(--surface);
    color: var(--text);
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
  }
  .chip {
    min-height: 2.2rem;
    padding: 0.3rem 0.75rem;
    border-radius: 999px;
    color: var(--muted);
  }
  .chip.sel {
    background: color-mix(in srgb, var(--accent) 30%, var(--surface-2));
    border-color: var(--accent);
    color: var(--text);
  }
  .check {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    margin: 0.5rem 0;
  }
</style>
