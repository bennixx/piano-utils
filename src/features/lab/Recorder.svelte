<script lang="ts">
  /**
   * Testaufnahmen für Phase 3: geführtes Protokoll + eigene Aufnahmen, Export als ZIP.
   */
  import Keyboard, { type Highlight } from '../../ui/Keyboard.svelte';
  import Staff from '../../ui/Staff.svelte';
  import MicButton from '../../ui/MicButton.svelte';
  import { PROTOCOL, type ProtocolItem } from '../../core/recording/protocol';
  import type { LevelInfo } from '../../core/recording/wav';
  import { detectChords, spellNotesForChord } from '../../core/theory/chords';
  import { PIANO_HIGHEST, PIANO_LOWEST, pitchName } from '../../core/theory/notes';
  import { settings } from '../../lib/settings.svelte';
  import {
    canShareFiles,
    clearRecordings,
    downloadExport,
    loadRecordings,
    play,
    record,
    recorder,
    removeRecording,
    shareExport,
    stopEarly,
  } from '../../lib/recorder.svelte';

  $effect(() => {
    if (!recorder.loaded) loadRecordings();
  });

  const VERDICT: Record<LevelInfo['verdict'], string> = {
    ok: 'Pegel gut',
    quiet: 'Sehr leise – Gerät näher ans Klavier oder kräftiger anschlagen',
    clipped: 'Übersteuert – Gerät etwas weiter weg legen',
    silent: 'Kein Ton aufgenommen',
  };

  /** the silence item is supposed to stay quiet */
  const fine = (notes: number[], verdict: LevelInfo['verdict']) => (notes.length === 0 ? verdict !== 'clipped' : verdict === 'ok');
  const verdictText = (notes: number[], level: LevelInfo) =>
    notes.length === 0
      ? `Raumgeräusch ${Math.round(level.maxDb)} dB`
      : `${VERDICT[level.verdict]} · Abstand zum Rauschen ${Math.round(level.snr)} dB`;

  const item = $derived(PROTOCOL[recorder.current]);
  const done = $derived(PROTOCOL.filter((p) => recorder.summaries[p.id]).length);
  const own = $derived(Object.values(recorder.summaries).filter((s) => s.key.startsWith('eigene-')));
  const totalBytes = $derived(Object.values(recorder.summaries).reduce((s, r) => s + r.bytes, 0));
  const count = $derived(Object.keys(recorder.summaries).length);

  let last = $state<{ key: string; level: LevelInfo } | null>(null);
  let now = $state(0);
  $effect(() => {
    if (!recorder.recordingKey) return;
    const id = setInterval(() => (now = performance.now()), 50);
    return () => clearInterval(id);
  });
  const elapsed = $derived(recorder.recordingKey ? Math.min(1, (now - recorder.startedAt) / 1000 / recorder.seconds) : 0);

  function rangeFor(notes: number[]) {
    if (notes.length === 0) return { from: 48, to: 72 };
    let from = 12 * Math.floor(Math.min(...notes) / 12);
    let to = 12 * Math.ceil((Math.max(...notes) + 1) / 12);
    if (to - from < 24) to = from + 24;
    from = Math.max(PIANO_LOWEST, from);
    to = Math.min(PIANO_HIGHEST, to);
    return { from, to };
  }

  function spell(notes: number[]) {
    return spellNotesForChord(notes, detectChords(notes)[0] ?? null);
  }

  const highlights = (notes: number[]) => Object.fromEntries(notes.map((m) => [m, 'target' as Highlight]));

  async function recordItem(p: ProtocolItem) {
    last = null;
    const level = await record({ key: p.id, title: p.title, notes: p.notes, pedal: !!p.pedal, instruction: p.instruction, seconds: p.seconds });
    if (level) last = { key: p.id, level };
  }

  function go(i: number) {
    recorder.current = Math.max(0, Math.min(PROTOCOL.length - 1, i));
    last = null;
  }

  function nextOpen() {
    const i = PROTOCOL.findIndex((p, idx) => idx > recorder.current && !recorder.summaries[p.id]);
    go(i >= 0 ? i : recorder.current + 1);
  }

  // --- eigene Aufnahme
  let ownNotes = $state<number[]>([]);
  let ownName = $state('');
  let ownPedal = $state(false);
  let ownSeconds = $state(4);
  let ownStart = $state(3);
  const ownRange = $derived({ from: 12 * (ownStart + 1), to: 12 * (ownStart + 1) + 24 });

  function toggleOwn(m: number) {
    ownNotes = ownNotes.includes(m) ? ownNotes.filter((x) => x !== m) : [...ownNotes, m].sort((a, b) => a - b);
  }

  async function recordOwn() {
    const key = `eigene-${Date.now()}`;
    const names = spell(ownNotes).map((p) => pitchName(p, 'en')).join(' ');
    const level = await record({
      key,
      title: ownName.trim() || names || 'Eigene Aufnahme',
      notes: ownNotes,
      pedal: ownPedal,
      instruction: 'Eigene Aufnahme',
      seconds: ownSeconds,
    });
    if (level) last = { key, level };
  }

  async function clearAll() {
    if (confirm(`Alle ${count} Aufnahmen auf diesem Gerät löschen? Das lässt sich nicht rückgängig machen.`)) await clearRecordings();
  }

  const mb = (b: number) => (b / 1024 / 1024).toFixed(1).replace('.', ',');
</script>

<section class="card">
  <h2>Testaufnahmen</h2>
  <p>
    Mit diesen Aufnahmen von deinem Klavier entwickle ich die Erkennung mehrerer Töne über das Mikrofon. Die App zeigt
    dir nacheinander {PROTOCOL.length} kurze Aufgaben, jede Aufnahme dauert ein paar Sekunden.
  </p>
  <ul class="tips muted">
    <li>Gerät so hinlegen wie später beim Üben (z. B. auf dem Notenpult).</li>
    <li>Ruhiger Raum, während der Aufnahme nicht sprechen.</li>
    <li>Erst „Aufnehmen“ tippen, dann spielen. Die ersten 0,3 s vor dem Tipp werden mit aufgenommen.</li>
  </ul>
  <MicButton />
</section>

<section class="card current">
  <div class="row">
    <span class="muted">{recorder.current + 1} / {PROTOCOL.length} · {item.group}</span>
    <span class="spacer"></span>
    {#if recorder.summaries[item.id]}<span class="badge" class:ok={fine(item.notes, recorder.summaries[item.id].verdict)}>✓ aufgenommen</span>{/if}
  </div>
  <div class="title">{item.title}</div>
  <p class="instr">{item.instruction}</p>
  {#if item.notes.length}
    <Staff notes={spell(item.notes)} height={200} />
    <div class="kb">
      <Keyboard {...rangeFor(item.notes)} highlights={highlights(item.notes)} labels="c" interactive={false} height="5.5rem" />
    </div>
  {/if}

  {#if recorder.recordingKey === item.id}
    <div class="bar rec"><div style:width="{elapsed * 100}%"></div></div>
    <div class="row center">
      <span class="recdot">● Aufnahme läuft – jetzt spielen</span>
      <button onclick={stopEarly}>Stopp</button>
    </div>
  {:else}
    {#if last?.key === item.id}
      <p class="verdict" class:ok={fine(item.notes, last.level.verdict)}>{verdictText(item.notes, last.level)}</p>
    {/if}
    <div class="row center">
      <button onclick={() => go(recorder.current - 1)} disabled={recorder.current === 0} aria-label="Vorherige">◀</button>
      <button class="primary" onclick={() => recordItem(item)} disabled={!!recorder.recordingKey}>
        ● {recorder.summaries[item.id] ? 'Nochmal aufnehmen' : 'Aufnehmen'} ({item.seconds.toString().replace('.', ',')} s)
      </button>
      {#if recorder.summaries[item.id]}
        <button onclick={() => play(item.id)}>▶ Anhören</button>
      {/if}
      <button onclick={nextOpen} disabled={recorder.current === PROTOCOL.length - 1} class:accent={!!recorder.summaries[item.id]}>Weiter ▶</button>
    </div>
  {/if}
  {#if recorder.error}<p class="err">{recorder.error}</p>{/if}
</section>

<section class="card">
  <div class="row">
    <h2>Übersicht</h2>
    <span class="spacer"></span>
    <span class="muted">{done} von {PROTOCOL.length} erledigt</span>
  </div>
  <div class="grid">
    {#each PROTOCOL as p, i (p.id)}
      {@const s = recorder.summaries[p.id]}
      <button class="cell" class:sel={i === recorder.current} class:done={!!s} class:warn={s && !fine(p.notes, s.verdict)} onclick={() => go(i)} title={p.title}>
        <span class="n">{i + 1}</span>
        <span class="t">{p.title}</span>
      </button>
    {/each}
  </div>
</section>

<section class="card">
  <h2>Eigene Aufnahme</h2>
  <p class="muted small">Tasten antippen, die du spielen wirst – sie werden als Beschriftung gespeichert.</p>
  <div class="row">
    <button onclick={() => (ownStart = Math.max(0, ownStart - 1))} disabled={ownStart <= 0} aria-label="Oktave tiefer">◀</button>
    <span class="muted">C{ownStart} – C{ownStart + 2}</span>
    <button onclick={() => (ownStart = Math.min(6, ownStart + 1))} disabled={ownStart >= 6} aria-label="Oktave höher">▶</button>
    <span class="muted small">{ownNotes.length ? spell(ownNotes).map((p) => pitchName(p, settings.naming)).join(' ') : 'keine Tasten gewählt'}</span>
    {#if ownNotes.length}<button onclick={() => (ownNotes = [])}>Leeren</button>{/if}
  </div>
  <div class="kb">
    <Keyboard {...ownRange} highlights={highlights(ownNotes)} labels="c" naming={settings.naming} onpress={toggleOwn} height="6rem" />
  </div>
  <div class="row">
    <input type="text" placeholder="Name (optional)" bind:value={ownName} class="grow" />
    <label class="small"><input type="checkbox" bind:checked={ownPedal} /> mit Pedal</label>
    <select bind:value={ownSeconds}>
      <option value={3}>3 s</option>
      <option value={4}>4 s</option>
      <option value={6}>6 s</option>
      <option value={10}>10 s</option>
    </select>
    {#if recorder.recordingKey?.startsWith('eigene-')}
      <button onclick={stopEarly}>Stopp ({Math.round(elapsed * 100)} %)</button>
    {:else}
      <button class="primary" onclick={recordOwn} disabled={!!recorder.recordingKey || ownNotes.length === 0}>● Aufnehmen</button>
    {/if}
  </div>
  {#if last && last.key.startsWith('eigene-')}
    <p class="verdict" class:ok={fine([0], last.level.verdict)}>{verdictText([0], last.level)}</p>
  {/if}
  {#if own.length}
    <ul class="own">
      {#each own as o (o.key)}
        <li>
          <span class="grow">{o.title}</span>
          <button onclick={() => play(o.key)} aria-label="Anhören">▶</button>
          <button onclick={() => removeRecording(o.key)} aria-label="Löschen">✕</button>
        </li>
      {/each}
    </ul>
  {/if}
</section>

<section class="card">
  <h2>Exportieren</h2>
  <p class="muted small">
    {count} Aufnahmen · {mb(totalBytes)} MB. Die ZIP-Datei enthält alle Aufnahmen als WAV und eine Liste mit den
    gespielten Tönen. Leg sie danach auf deinem PC in den Projektordner unter <code>testdata/</code>.
  </p>
  <div class="row">
    {#if canShareFiles}
      <button class="primary" onclick={shareExport} disabled={count === 0 || recorder.busy}>Teilen …</button>
    {/if}
    <button class:primary={!canShareFiles} onclick={downloadExport} disabled={count === 0}>Herunterladen</button>
    <span class="spacer"></span>
    <button class="danger" onclick={clearAll} disabled={count === 0}>Alle löschen</button>
  </div>
</section>

<style>
  .tips {
    margin: 0.4rem 0 0.9rem;
    padding-left: 1.2rem;
    font-size: 0.88rem;
    line-height: 1.5;
  }
  .current {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
  }
  .title {
    font-size: 1.6rem;
    font-weight: 700;
  }
  .instr {
    margin: 0;
  }
  .kb {
    margin-top: 0.2rem;
  }
  .center {
    justify-content: center;
  }
  .spacer {
    flex: 1;
  }
  .grow {
    flex: 1;
    min-width: 8rem;
  }
  .primary {
    background: var(--accent);
    color: var(--on-accent);
    border-color: var(--accent-text);
    font-weight: 600;
  }
  .accent {
    border-color: var(--accent-text);
    color: var(--accent-text);
  }
  .bar {
    height: 8px;
    background: var(--surface-2);
    border-radius: 4px;
    overflow: hidden;
  }
  .bar.rec div {
    height: 100%;
    background: #e0573f;
  }
  .recdot {
    color: var(--bad-text);
    font-weight: 600;
  }
  .verdict {
    margin: 0;
    text-align: center;
    color: var(--warn-text);
  }
  .verdict.ok {
    color: var(--ok-text);
  }
  .badge {
    font-size: 0.8rem;
    color: var(--ok-text);
  }
  .badge:not(.ok) {
    color: var(--warn-text);
  }
  .err {
    color: var(--bad-text);
    margin: 0;
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(8rem, 1fr));
    gap: 0.35rem;
  }
  .cell {
    display: flex;
    gap: 0.4rem;
    align-items: center;
    text-align: left;
    min-height: 2.2rem;
    padding: 0.3rem 0.5rem;
    font-size: 0.78rem;
  }
  .cell .n {
    color: var(--muted);
    min-width: 1.4rem;
  }
  .cell .t {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .cell.done {
    border-color: #2f9a43;
  }
  .cell.done .n::after {
    content: ' ✓';
    color: var(--ok-text);
  }
  .cell.warn {
    border-color: #b8761a;
  }
  .cell.sel {
    outline: 2px solid var(--accent);
  }
  .small {
    font-size: 0.82rem;
  }
  .own {
    list-style: none;
    padding: 0;
    margin: 0.6rem 0 0;
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
  }
  .own li {
    display: flex;
    gap: 0.4rem;
    align-items: center;
  }
  .danger {
    color: var(--bad-text);
  }
  code {
    background: var(--surface-2);
    padding: 0 0.3rem;
    border-radius: 4px;
  }
</style>
