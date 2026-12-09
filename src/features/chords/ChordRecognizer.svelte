<script lang="ts">
  /**
   * Akkord-Erkenner: played notes (microphone, MIDI or screen keyboard) → chord symbol with
   * alternatives, inversion, intervals, function in a key and fitting scales.
   */
  import Keyboard, { type Highlight } from '../../ui/Keyboard.svelte';
  import MicButton from '../../ui/MicButton.svelte';
  import Staff from '../../ui/Staff.svelte';
  import { input, midiSupported, toggleMidi } from '../../lib/input.svelte';
  import { settings } from '../../lib/settings.svelte';
  import {
    addToTranscript,
    attachRecognizer,
    chordSettings as cs,
    clearKeys,
    recognizer as rec,
    toggleKey,
    type ListenMode,
  } from '../../lib/recognizer.svelte';
  import { chordSymbol, detectChords, inversionName, spellNotesForChord } from '../../core/theory/chords';
  import { chordFunction, MAJOR_KEY_NAMES, MINOR_KEY_NAMES, parseKey, scalesForChord } from '../../core/theory/harmony';
  import { intervalLabel, intervalNameDe } from '../../core/theory/intervals';
  import { mod, noteName, pitchName } from '../../core/theory/notes';
  import Transcript from './Transcript.svelte';
  import { keyLabel, omittedText } from './text';

  // microphone analysis and MIDI only while the page is open
  $effect(() => attachRecognizer());

  const MODES: { id: ListenMode; label: string; info: string }[] = [
    { id: 'live', label: 'Live', info: 'Zeigt den zuletzt gespielten Akkord.' },
    { id: 'collect', label: 'Sammeln', info: 'Töne nacheinander anspielen (z. B. ein Arpeggio) – sie werden gesammelt, bis du leerst.' },
  ];

  const naming = $derived(settings.naming);
  const key = $derived(parseKey(cs.key));
  const candidates = $derived(detectChords(rec.keys, key).slice(0, 6));
  const chord = $derived(candidates[rec.pick] ?? candidates[0] ?? null);
  const pcs = $derived([...new Set(rec.keys.map((m) => mod(m, 12)))]);
  const fn = $derived(chord && key ? chordFunction(chord.root, chord.type, pcs, key) : null);
  const spelled = $derived(spellNotesForChord(rec.keys, chord, key));
  const scales = $derived(chord ? scalesForChord(chord.root, chord.type, key, fn?.degree) : []);

  /** each sounding note with its role in the chord ("1", "♭3", "5", "Bass") */
  const tones = $derived(
    spelled.map((p, i) => {
      const pc = mod(rec.keys[i], 12);
      const t = chord?.tones.find((x) => x.pc === pc);
      return { name: pitchName(p, naming), role: t ? intervalLabel(t.token) : chord?.foreignBass ? 'Bass' : '' };
    }),
  );

  const headline = $derived.by(() => {
    if (chord) return chordSymbol(chord, naming);
    if (pcs.length === 2) return intervalNameDe(rec.keys[rec.keys.length - 1] - rec.keys[0]);
    if (rec.keys.length) return spelled.map((p) => noteName(p, naming)).filter((n, i, a) => a.indexOf(n) === i).join(' ');
    return '';
  });
  const detail = $derived.by(() => {
    if (!chord) return pcs.length >= 3 ? 'Kein bekannter Akkord' : '';
    return [chord.type.name, inversionName(chord), omittedText(chord)].filter(Boolean).join(' · ');
  });

  const range = $derived.by(() => {
    const lo = Math.min(36, ...rec.keys);
    const hi = Math.max(84, ...rec.keys);
    return { from: Math.floor(lo / 12) * 12, to: Math.ceil((hi + 1) / 12) * 12 };
  });
  const highlights = $derived(Object.fromEntries(rec.keys.map((m) => [m, (rec.provisional ? 'hint' : 'active') as Highlight])));

  const micOn = $derived(input.mic === 'on');
  const status = $derived(
    rec.listening
      ? 'Ich höre zu …'
      : cs.mode === 'collect'
        ? MODES[1].info
      : micOn
        ? 'Spiel einen Akkord und lass ihn kurz klingen.'
        : input.midiOn
          ? 'Spiel auf dem MIDI-Keyboard.'
          : 'Mikrofon starten, MIDI verbinden oder Tasten antippen.',
  );
</script>

<div class="page">
  <section class="card result" class:provisional={rec.provisional}>
    <div class="row top">
      <div class="seg">
        {#each MODES as m (m.id)}
          <button class:sel={cs.mode === m.id} onclick={() => (cs.mode = m.id)}>{m.label}</button>
        {/each}
      </div>
      <span class="spacer"></span>
      <select bind:value={cs.key} aria-label="Tonart">
        <option value="">ohne Tonart</option>
        <optgroup label="Dur">
          {#each MAJOR_KEY_NAMES as k (k)}<option value={k}>{keyLabel(parseKey(k)!, naming)}</option>{/each}
        </optgroup>
        <optgroup label="Moll">
          {#each MINOR_KEY_NAMES as k (k)}<option value={k}>{keyLabel(parseKey(k)!, naming)}</option>{/each}
        </optgroup>
      </select>
    </div>

    {#if rec.keys.length}
      <div class="symbol">{headline}</div>
      {#if detail}<div class="muted">{detail}</div>{/if}
      {#if fn}
        <div class="function">
          <b>{fn.numeral}</b>
          {#if fn.symbol}<span class="fsym">{fn.symbol}</span>{/if}
          <span class="muted">{fn.name}{key ? ` in ${keyLabel(key, naming).replace(/ \(.*\)$/, '')}` : ''}</span>
        </div>
      {/if}

      <div class="tones">
        {#each tones as t, i (i)}
          <span class="tone"><b>{t.name}</b>{#if t.role}<span class="role">{t.role}</span>{/if}</span>
        {/each}
      </div>

      {#if candidates.length > 1}
        <div class="alts">
          <span class="muted small">Auch lesbar als</span>
          {#each candidates as c, i (i)}
            {#if c !== chord}
              <button class="chip" onclick={() => (rec.pick = i)}>{chordSymbol(c, naming)}</button>
            {/if}
          {/each}
        </div>
      {/if}
    {:else}
      <div class="symbol empty">–</div>
    {/if}
    <p class="muted small status" aria-live="polite">{status}</p>

    <div class="row actions">
      <button class="primary" onclick={addToTranscript} disabled={!rec.keys.length || rec.provisional}>Übernehmen</button>
      <span class="spacer"></span>
      <button onclick={clearKeys} disabled={!rec.keys.length}>Leeren</button>
    </div>
  </section>

  <section class="kbd">
    <Keyboard from={range.from} to={range.to} {highlights} labels={settings.keyLabels} {naming} height="8rem" onpress={toggleKey} />
    <span class="muted small">Antippen fügt Töne hinzu oder nimmt sie weg.</span>
  </section>

  {#if rec.keys.length}
    <section class="card staff">
      <Staff notes={spelled} keySig={key} />
    </section>
  {/if}

  {#if scales.length}
    <section class="card">
      <h2>Passende Skalen</h2>
      <ul class="scales">
        {#each scales as s (s.scale.id)}
          <li>
            <span class="sname">{noteName(chord!.root, naming)} {s.scale.name}{#if s.fromKey}<span class="muted small"> · aus der Tonart</span>{/if}</span>
            <span class="muted">{s.notes.map((n) => noteName(n, naming)).join(' ')}</span>
          </li>
        {/each}
      </ul>
    </section>
  {/if}

  <Transcript />

  <section class="card">
    <h2>Eingabe</h2>
    <MicButton />
    {#if midiSupported}
      <div class="row midi">
        <button onclick={toggleMidi} class:on={input.midiOn}>{input.midiOn ? 'MIDI trennen' : 'MIDI verbinden'}</button>
        {#if input.midiOn}<span class="muted small">{input.midiDevices.length ? input.midiDevices.join(', ') : 'kein Gerät gefunden'}</span>{/if}
        {#if input.midiError}<span class="err small">{input.midiError}</span>{/if}
      </div>
    {/if}
    <p class="muted small">
      Über das Mikrofon kommt die Anzeige etwa 0,25 s nach dem Anschlag und steht nach 0,5 s fest. Zwischen zwei
      Akkorden die Tasten loslassen und das Pedal heben, sonst mischt sich der vorige Akkord hinein. Akkorde mit
      fünf und mehr Tönen erkennt es weniger sicher – dann hilft „Sammeln“ oder das Korrigieren durch Antippen.
    </p>
  </section>
</div>

<style>
  .page {
    display: flex;
    flex-direction: column;
    gap: 0.9rem;
  }
  .top {
    gap: 0.5rem;
    margin-bottom: 0.6rem;
  }
  .seg {
    display: flex;
    background: var(--surface-2);
    border-radius: 10px;
    padding: 3px;
    gap: 2px;
  }
  .seg button {
    border: none;
    background: transparent;
    min-height: 2.1rem;
    padding: 0.3rem 0.8rem;
    color: var(--muted);
  }
  .seg button.sel {
    background: var(--surface);
    color: var(--text);
  }
  select {
    max-width: 11rem;
  }
  .symbol {
    font-size: 2.6rem;
    font-weight: 700;
    line-height: 1.15;
    margin-top: 0.2rem;
  }
  .symbol.empty {
    color: var(--muted);
  }
  .provisional .symbol {
    opacity: 0.55;
  }
  .function {
    display: flex;
    align-items: baseline;
    flex-wrap: wrap;
    gap: 0.5rem;
    margin-top: 0.4rem;
    font-size: 1.05rem;
  }
  .fsym {
    background: var(--surface-2);
    border-radius: 6px;
    padding: 0 0.4rem;
  }
  .tones {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
    margin-top: 0.75rem;
  }
  .tone {
    display: inline-flex;
    align-items: baseline;
    gap: 0.3rem;
    background: var(--surface-2);
    border-radius: 8px;
    padding: 0.2rem 0.55rem;
  }
  .role {
    font-size: 0.8rem;
    color: var(--accent-text);
  }
  .alts {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.4rem;
    margin-top: 0.75rem;
  }
  .chip {
    min-height: 2rem;
    padding: 0.2rem 0.7rem;
    border-radius: 999px;
  }
  .small {
    font-size: 0.8rem;
  }
  .status {
    margin: 0.75rem 0 0.5rem;
  }
  .actions {
    flex-wrap: nowrap;
    gap: 0.5rem;
  }
  .primary {
    background: var(--accent);
    color: var(--on-accent);
    border-color: var(--accent-text);
    font-weight: 600;
  }
  .kbd {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
  }
  .staff {
    padding: 0.5rem;
  }
  .scales {
    list-style: none;
    padding: 0;
    margin: 0;
  }
  .scales li {
    display: flex;
    flex-direction: column;
    padding: 0.4rem 0;
    border-bottom: 1px solid var(--border);
  }
  .scales li:last-child {
    border-bottom: none;
  }
  .midi {
    gap: 0.5rem;
    margin-top: 0.6rem;
  }
  .err {
    color: var(--bad-text);
  }
</style>
