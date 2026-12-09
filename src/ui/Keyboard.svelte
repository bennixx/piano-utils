<script lang="ts" module>
  export type Highlight = 'active' | 'target' | 'correct' | 'wrong' | 'hint';
  let instances = 0;
</script>

<script lang="ts">
  /**
   * Piano keyboard. Keys keep a minimum width (for playing on narrow screens): when the range does
   * not fit, the keyboard scrolls sideways and a small overview strip above it shows the whole
   * range – drag or tap it to move. Swiping on the keys themselves plays (glissando), it doesn't
   * scroll. Marked keys outside the visible part are scrolled into view.
   */
  import { untrack } from 'svelte';
  import { isBlackKey, midiNameBoth, mod, type NamingSystem } from '../core/theory/notes';
  import type { KeyLabels } from '../lib/settings.svelte';

  interface Props {
    /** lowest and highest key (should be white keys) */
    from?: number;
    to?: number;
    highlights?: Record<number, Highlight>;
    /** background colours per key (e.g. a statistics heatmap); highlights take precedence */
    colors?: Record<number, string>;
    labels?: KeyLabels;
    naming?: NamingSystem;
    interactive?: boolean;
    height?: string;
    /** minimum width of a white key in rem; 0 = always fit the width (default for display only) */
    minKey?: number;
    /** key to show in the middle when the keyboard scrolls */
    center?: number;
    onpress?: (midi: number) => void;
    onrelease?: (midi: number) => void;
  }

  let {
    from = 48,
    to = 72,
    highlights = {},
    colors = {},
    labels = 'c',
    naming = 'de',
    interactive = true,
    height = '9rem',
    minKey,
    center = 60,
    onpress,
    onrelease,
  }: Props = $props();

  const scrollerId = `keyboard-${++instances}`;
  const minWidth = $derived(minKey ?? (interactive ? 1.75 : 0));

  const whites = $derived.by(() => {
    const list: number[] = [];
    for (let m = from; m <= to; m++) if (!isBlackKey(m)) list.push(m);
    return list;
  });

  const blacks = $derived.by(() => {
    const list: { midi: number; left: number }[] = [];
    const w = 100 / whites.length;
    whites.forEach((white, i) => {
      const b = white + 1;
      if (b <= to && isBlackKey(b)) {
        // small offsets like on a real keyboard
        const pc = mod(b, 12);
        const shift = pc === 1 || pc === 6 ? -0.12 : pc === 3 || pc === 10 ? 0.12 : 0;
        list.push({ midi: b, left: (i + 1 + shift) * w });
      }
    });
    return list;
  });

  const blackWidth = $derived((100 / whites.length) * 0.6);

  /** centre of a key as a share of the keyboard width, null outside the range */
  function keyX(m: number): number | null {
    const i = whites.indexOf(m);
    if (i >= 0) return (i + 0.5) / whites.length;
    const b = blacks.find((x) => x.midi === m);
    return b ? b.left / 100 : null;
  }

  function label(m: number): string {
    if (labels === 'none') return '';
    if (labels === 'c') return mod(m, 12) === 0 ? `C${Math.floor(m / 12) - 1}` : '';
    return midiNameBoth(m, naming).split('/')[0];
  }

  // --- scrolling

  let scroller = $state<HTMLDivElement>();
  let viewW = $state(0);
  let contentW = $state(0);
  let scrollLeft = $state(0);
  const scrolls = $derived(contentW > viewW + 1);
  const keyPx = $derived(contentW / Math.max(1, whites.length));
  const view = $derived(contentW ? { left: (scrollLeft / contentW) * 100, width: Math.min(100, (viewW / contentW) * 100) } : { left: 0, width: 100 });

  function scrollTo(x: number, smooth = false) {
    if (!scroller) return;
    const left = Math.max(0, Math.min(contentW - viewW, x));
    scroller.scrollTo({ left, behavior: smooth ? 'smooth' : 'instant' });
  }

  /** Bring keys into view (centred) unless they are visible already. */
  function reveal(keys: number[], smooth = true) {
    if (!scrolls) return;
    const xs = keys.map(keyX).filter((x): x is number => x !== null).map((x) => x * contentW);
    if (!xs.length) return;
    const lo = Math.min(...xs) - keyPx / 2;
    const hi = Math.max(...xs) + keyPx / 2;
    const s = scroller?.scrollLeft ?? 0;
    if (lo >= s && hi <= s + viewW) return;
    scrollTo((lo + hi) / 2 - viewW / 2, smooth);
  }

  // a new range (or the first layout): start around `center`. Through deriveds, so a parent passing
  // a new object with the same numbers doesn't count as a change.
  const rangeKey = $derived(`${from}-${to}`);
  $effect(() => {
    void [rangeKey, scrolls, contentW];
    untrack(() => {
      if (!scrolls) return;
      const c = center >= from && center <= to ? center : Math.round((from + to) / 2);
      scrollTo((keyX(c) ?? 0.5) * contentW - viewW / 2);
      reveal(Object.keys(highlights).map(Number), false);
    });
  });

  // newly marked keys (task, solution, a chord heard) are scrolled into view – but not right after
  // a tap here, the player is looking at that part
  let marked = new Set<number>();
  let lastPress = 0;
  $effect(() => {
    const keys = Object.keys(highlights).map(Number);
    untrack(() => {
      const added = keys.filter((k) => !marked.has(k));
      marked = new Set(keys);
      if (added.length && performance.now() - lastPress > 500) reveal(added);
    });
  });

  // overview strip: drag or tap to move the visible part
  let stripPointer: number | null = null;

  function stripAt(e: PointerEvent) {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const f = (e.clientX - r.left) / r.width;
    scrollTo(f * contentW - viewW / 2);
  }

  function stripDown(e: PointerEvent) {
    stripPointer = e.pointerId;
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      /* pointer already gone */
    }
    stripAt(e);
    e.preventDefault();
  }

  function stripMove(e: PointerEvent) {
    if (e.pointerId === stripPointer) stripAt(e);
  }

  function stripUp(e: PointerEvent) {
    if (e.pointerId === stripPointer) stripPointer = null;
  }

  function stripKey(e: KeyboardEvent) {
    const step = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
    if (!step) return;
    scrollTo(scrollLeft + step * viewW * 0.5, true);
    e.preventDefault();
  }

  // --- playing: pointer → key, supports several fingers and sliding over keys
  const pointers = new Map<number, number>();

  function keyAt(x: number, y: number): number | null {
    const el = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-midi]');
    return el ? Number(el.dataset.midi) : null;
  }

  function down(e: PointerEvent) {
    if (!interactive) return;
    const m = keyAt(e.clientX, e.clientY);
    if (m === null) return;
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      /* pointer already gone */
    }
    pointers.set(e.pointerId, m);
    lastPress = performance.now();
    onpress?.(m);
    e.preventDefault();
  }

  function move(e: PointerEvent) {
    const prev = pointers.get(e.pointerId);
    if (prev === undefined) return;
    const m = keyAt(e.clientX, e.clientY);
    if (m === null || m === prev) return;
    onrelease?.(prev);
    pointers.set(e.pointerId, m);
    lastPress = performance.now();
    onpress?.(m);
  }

  function up(e: PointerEvent) {
    const prev = pointers.get(e.pointerId);
    if (prev === undefined) return;
    pointers.delete(e.pointerId);
    onrelease?.(prev);
  }
</script>

<div class="wrap">
  {#if scrolls}
    <div
      class="strip"
      role="scrollbar"
      aria-label="Ausschnitt der Klaviatur verschieben"
      aria-orientation="horizontal"
      aria-controls={scrollerId}
      aria-valuenow={Math.round(view.left)}
      tabindex="0"
      onpointerdown={stripDown}
      onpointermove={stripMove}
      onpointerup={stripUp}
      onpointercancel={stripUp}
      onkeydown={stripKey}
    >
      {#each whites as m (m)}
        <div class="mini white {highlights[m] ?? ''}"></div>
      {/each}
      {#each blacks as b (b.midi)}
        <div class="mini black {highlights[b.midi] ?? ''}" style:left="{b.left - blackWidth / 2}%" style:width="{blackWidth}%"></div>
      {/each}
      <div class="window" style:left="{view.left}%" style:width="{view.width}%"></div>
    </div>
  {/if}

  <div class="scroller" id={scrollerId} bind:this={scroller} bind:clientWidth={viewW} onscroll={() => (scrollLeft = scroller?.scrollLeft ?? 0)}>
    <div
      class="keyboard"
      class:interactive
      style:height
      style:min-width={minWidth ? `${whites.length * minWidth}rem` : undefined}
      style:--label-size="{Math.max(8, Math.min(12, keyPx * 0.36))}px"
      bind:clientWidth={contentW}
      role="group"
      aria-label="Klaviatur"
      onpointerdown={down}
      onpointermove={move}
      onpointerup={up}
      onpointercancel={up}
      oncontextmenu={(e) => e.preventDefault()}
    >
      {#each whites as m (m)}
        <div class="key white {highlights[m] ?? ''}" data-midi={m} style:background={highlights[m] ? undefined : colors[m]}>
          <span class="label">{label(m)}</span>
        </div>
      {/each}
      {#each blacks as b (b.midi)}
        <div
          class="key black {highlights[b.midi] ?? ''}"
          data-midi={b.midi}
          style:background={highlights[b.midi] ? undefined : colors[b.midi]}
          style:left="{b.left - blackWidth / 2}%"
          style:width="{blackWidth}%"
        >
          {#if labels === 'all'}<span class="label">{label(b.midi)}</span>{/if}
        </div>
      {/each}
    </div>
  </div>
</div>

<style>
  .wrap {
    width: 100%;
  }
  .scroller {
    width: 100%;
    overflow-x: auto;
    overflow-y: hidden;
    scrollbar-width: none;
    border-radius: 0 0 6px 6px;
  }
  .scroller::-webkit-scrollbar {
    display: none;
  }
  .keyboard {
    position: relative;
    display: flex;
    width: 100%;
    user-select: none;
    -webkit-user-select: none;
    touch-action: none;
    border-radius: 0 0 6px 6px;
    overflow: hidden;
    background: #000;
    padding-top: 3px;
  }
  .key {
    box-sizing: border-box;
    display: flex;
    align-items: flex-end;
    justify-content: center;
    transition: background-color 60ms;
  }
  .white {
    flex: 1 1 0;
    background: #f4f1ea;
    border-right: 1px solid #b9b4a8;
    border-radius: 0 0 5px 5px;
    margin-right: 1px;
  }
  .black {
    position: absolute;
    top: 3px;
    height: 62%;
    background: linear-gradient(#2b2b30, #111114);
    border-radius: 0 0 4px 4px;
    z-index: 1;
    box-shadow: 0 2px 3px rgba(0, 0, 0, 0.5);
  }
  .label {
    font-size: var(--label-size, 0.7rem);
    color: #6b665c;
    padding-bottom: 0.35rem;
    pointer-events: none;
  }
  .black .label {
    color: #bbb;
    font-size: calc(var(--label-size, 0.7rem) * 0.85);
  }
  .white.active { background: var(--accent); }
  .black.active { background: var(--accent-dark); }
  .white.target { background: #8fb8ff; }
  .black.target { background: #3d6fd1; }
  .white.correct { background: #7fd18b; }
  .black.correct { background: #2f9a43; }
  .white.wrong { background: #f08a7e; }
  .black.wrong { background: #c43c2c; }
  .white.hint { background: #e4dcc6; }
  .black.hint { background: #514a3a; }
  .active .label, .target .label, .correct .label, .wrong .label { color: #1a1a1a; }
  .black.active .label, .black.target .label, .black.correct .label, .black.wrong .label { color: #fff; }

  /* overview strip */
  .strip {
    position: relative;
    display: flex;
    height: 1.5rem;
    margin-bottom: 0.35rem;
    background: #000;
    border-radius: 4px;
    overflow: hidden;
    cursor: pointer;
    touch-action: none;
    user-select: none;
    -webkit-user-select: none;
    padding: 2px 0;
    box-sizing: border-box;
  }
  .strip:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .mini.white {
    flex: 1 1 0;
    margin-right: 1px;
    border: none;
    border-radius: 0 0 2px 2px;
  }
  .mini.black {
    position: absolute;
    top: 2px;
    height: 58%;
    border-radius: 0 0 1px 1px;
    box-shadow: none;
  }
  .window {
    position: absolute;
    top: 0;
    bottom: 0;
    border: 2px solid var(--accent);
    border-radius: 4px;
    background: color-mix(in srgb, var(--accent) 18%, transparent);
    box-sizing: border-box;
    pointer-events: none;
  }
</style>
