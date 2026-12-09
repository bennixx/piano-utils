<script lang="ts">
  /** Start view of the trainer: what and how to practise, then start a session. */
  import { CHORD_TYPE_BY_ID, chordSymbol } from '../../core/theory/chords';
  import {
    INTERVAL_SHORT,
    INTERVAL_SIZES,
    KEY_NAMES,
    keyFromName,
    LEVELS,
    makeTask,
    REGISTERS,
    SLASH_TYPES,
    typesForLevel,
    type CheckMode,
    type Level,
    type Register,
  } from '../../core/trainer/tasks';
  import { keySignature, noteName, transposeSpelled } from '../../core/theory/notes';
  import { parseInterval } from '../../core/theory/intervals';
  import { settings } from '../../lib/settings.svelte';
  import { startSession, trainerSettings as ts, type Display, type TrainerSettings } from '../../lib/trainer.svelte';
  import TrainerHistory from './TrainerHistory.svelte';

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
  const FLOWS: { id: TrainerSettings['flow']; label: string; info: string }[] = [
    { id: 'count', label: 'Anzahl', info: 'Eine feste Zahl an Aufgaben.' },
    { id: 'time', label: 'Zeit', info: 'So viele Aufgaben wie möglich in der Zeit.' },
    { id: 'streak', label: 'Serie', info: 'Bis zum ersten Fehler – wie lang wird die Serie?' },
    { id: 'free', label: 'Frei', info: 'Ohne Ende, bis du „Beenden“ tippst.' },
  ];
  const COUNTS = [10, 20, 30, 50];
  const MINUTES = [1, 2, 5, 10];
  const SOLVE = [0, 5, 10, 20];

  const levels = Object.entries(LEVELS).map(([k, v]) => ({ id: Number(k) as Level, ...v }));
  const registers = Object.entries(REGISTERS).map(([k, v]) => ({ id: k as Register, name: v.name }));
  const C = { letter: 'C', acc: 0 } as const;
  const MAJ = CHORD_TYPE_BY_ID.get('maj')!;

  function chipLabel(id: string): string {
    if (id in SLASH_TYPES) {
      const i = parseInterval(SLASH_TYPES[id]);
      return chordSymbol({ root: C, type: MAJ, bass: transposeSpelled(C, i.steps, i.semitones) }, settings.naming);
    }
    return chordSymbol({ root: C, type: CHORD_TYPE_BY_ID.get(id)!, bass: null }, settings.naming);
  }

  function keyLabel(name: string): string {
    const key = keyFromName(name)!;
    const sig = keySignature(key);
    return `${noteName(key.tonic, settings.naming)}-Dur${sig ? ` (${Math.abs(sig)}${sig > 0 ? '♯' : '♭'})` : ''}`;
  }

  function toggle<T>(list: T[], x: T): T[] {
    return list.includes(x) ? list.filter((y) => y !== x) : [...list, x];
  }

  const chordLevel = $derived(ts.level >= 3);
  const withKey = $derived(ts.level <= 4 && !!ts.key);
  const possible = $derived(makeTask({ ...ts }) !== null);
  const flowText = $derived(
    ts.flow === 'count' ? `${ts.count} Aufgaben` : ts.flow === 'time' ? `${ts.minutes} min` : ts.flow === 'streak' ? 'Serie' : 'freies Üben',
  );
  const displayText = $derived(DISPLAYS.find((d) => d.id === ts.display)?.label ?? '');
  const modeText = $derived(MODES.find((m) => m.id === ts.mode)?.label ?? '');
</script>

<div class="page">
  <section class="card">
    <h2>Neue Session</h2>

    <div class="field">
      <span class="label">Stufe</span>
      <div class="grid">
        {#each levels as l (l.id)}
          <button class:sel={ts.level === l.id} onclick={() => (ts.level = l.id)}><b>{l.id}</b> {l.name}</button>
        {/each}
      </div>
    </div>

    <div class="field">
      <span class="label">Ablauf</span>
      <div class="seg">
        {#each FLOWS as f (f.id)}
          <button class:sel={ts.flow === f.id} onclick={() => (ts.flow = f.id)}>{f.label}</button>
        {/each}
      </div>
      {#if ts.flow === 'count'}
        <div class="chips">
          {#each COUNTS as n (n)}<button class="chip" class:sel={ts.count === n} onclick={() => (ts.count = n)}>{n}</button>{/each}
        </div>
      {:else if ts.flow === 'time'}
        <div class="chips">
          {#each MINUTES as n (n)}<button class="chip" class:sel={ts.minutes === n} onclick={() => (ts.minutes = n)}>{n} min</button>{/each}
        </div>
      {/if}
      <span class="muted small">{FLOWS.find((f) => f.id === ts.flow)?.info}</span>
    </div>

    <p class="summary muted">{flowText} · {LEVELS[ts.level].name} · als {displayText} · Bewertung {modeText}</p>
    <button class="start" onclick={() => startSession()} disabled={!possible}>Session starten</button>
    {#if !possible}
      <p class="warn small">
        Mit diesen Einstellungen gibt es keine Aufgabe – wähle mindestens {ts.level === 2 ? 'ein Intervall' : 'einen Akkord'}{withKey ? ', der in der Tonart vorkommt' : ''}.
      </p>
    {/if}
  </section>

  <section class="card">
    <h2>Aufgaben</h2>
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

    {#if chordLevel}
      <div class="field">
        <span class="label">Akkorde</span>
        <div class="chips">
          {#each typesForLevel(ts.level) as id (id)}
            <button
              class="chip"
              class:sel={ts.chordTypes.includes(id)}
              title={id in SLASH_TYPES ? 'Dur-Dreiklang über fremdem Basston' : CHORD_TYPE_BY_ID.get(id)?.name}
              onclick={() => (ts.chordTypes = toggle(ts.chordTypes, id))}>{chipLabel(id)}</button
            >
          {/each}
        </div>
      </div>
    {/if}

    {#if ts.level <= 4}
      <div class="field">
        <span class="label">Tonart</span>
        <select bind:value={ts.key}>
          <option value="">ohne – alle Töne</option>
          {#each KEY_NAMES as k (k)}<option value={k}>{keyLabel(k)}</option>{/each}
        </select>
        {#if withKey}
          <span class="muted small">
            {ts.level <= 2 ? 'Nur Töne der Tonleiter, mit Vorzeichen im Notensystem.' : 'Nur leitereigene Akkorde, mit Stufe (z. B. V7).'}
          </span>
        {/if}
      </div>
    {/if}

    <div class="field">
      <span class="label">Lage</span>
      <div class="seg">
        {#each registers as r (r.id)}
          <button class:sel={ts.register === r.id} onclick={() => (ts.register = r.id)}>{r.name}</button>
        {/each}
      </div>
    </div>

    {#if !withKey}
      <label class="check"
        ><input type="checkbox" bind:checked={ts.accidentals} /> {chordLevel ? 'Grundtöne mit Vorzeichen' : 'Schwarze Tasten (Vorzeichen)'}</label
      >
    {/if}
    {#if ts.level === 3 || ts.level === 4}
      <label class="check"><input type="checkbox" bind:checked={ts.inversions} /> Umkehrungen</label>
    {/if}
    {#if ts.level >= 4}
      <label class="check"
        ><input type="checkbox" bind:checked={ts.allowNoFifth} />
        {ts.level === 4 ? 'Quinte darf fehlen' : 'Optionale Töne dürfen fehlen (Quinte, None …)'}</label
      >
    {/if}
    {#if ts.level >= 5}
      <p class="muted small">
        Akkorde mit fünf und mehr Tönen prüft das Mikrofon weniger sicher – „Tonnamen“ und „Optionale Töne dürfen fehlen“
        helfen. Mit MIDI oder Antippen gibt es diese Grenze nicht.
      </p>
    {/if}
  </section>

  <section class="card">
    <h2>Darstellung & Bewertung</h2>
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
      <span class="label">Lösung zeigen nach</span>
      <div class="seg">
        {#each SOLVE as n (n)}
          <button class:sel={ts.solveSeconds === n} onclick={() => (ts.solveSeconds = n)}>{n ? `${n} s` : 'nie'}</button>
        {/each}
      </div>
    </div>

    <label class="check"><input type="checkbox" bind:checked={ts.spaced} /> Schwache Aufgaben öfter üben</label>
    <label class="check"><input type="checkbox" bind:checked={ts.autoNext} /> Nach richtiger Antwort automatisch weiter</label>
  </section>

  <TrainerHistory />
</div>

<style>
  .page {
    display: flex;
    flex-direction: column;
    gap: 0.9rem;
  }
  .field {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
    margin-bottom: 0.9rem;
  }
  .label {
    font-size: 0.85rem;
    color: var(--muted);
  }
  .small {
    font-size: 0.8rem;
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(8.5rem, 1fr));
    gap: 0.4rem;
  }
  .grid button {
    text-align: left;
    color: var(--muted);
    min-height: 2.6rem;
    line-height: 1.2;
  }
  .grid button b {
    color: var(--text);
    margin-right: 0.2rem;
  }
  .grid button.sel {
    background: color-mix(in srgb, var(--accent) 25%, var(--surface-2));
    border-color: var(--accent-text);
    color: var(--text);
  }
  .seg {
    display: flex;
    background: var(--surface-2);
    border-radius: 10px;
    padding: 3px;
    gap: 2px;
  }
  .seg button {
    flex: 1;
    border: none;
    background: transparent;
    min-height: 2.2rem;
    padding: 0.35rem 0.4rem;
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
    border-color: var(--accent-text);
    color: var(--text);
  }
  .check {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    margin: 0.55rem 0;
  }
  select {
    max-width: 20rem;
  }
  .summary {
    margin: 0.2rem 0 0.6rem;
    font-size: 0.9rem;
  }
  .start {
    width: 100%;
    min-height: 3rem;
    font-size: 1.05rem;
    font-weight: 600;
    background: var(--accent);
    color: var(--on-accent);
    border-color: var(--accent-text);
  }
  .warn {
    color: var(--warn-text);
  }
</style>
