<script lang="ts" module>
  export type Highlight = 'active' | 'target' | 'correct' | 'wrong' | 'hint';
</script>

<script lang="ts">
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
    onpress,
    onrelease,
  }: Props = $props();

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

  const blackWidth = $derived(100 / whites.length * 0.6);

  function label(m: number): string {
    if (labels === 'none') return '';
    if (labels === 'c') return mod(m, 12) === 0 ? `C${Math.floor(m / 12) - 1}` : '';
    return midiNameBoth(m, naming).split('/')[0];
  }

  // pointer → key, supports several fingers and sliding over keys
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
    onpress?.(m);
  }

  function up(e: PointerEvent) {
    const prev = pointers.get(e.pointerId);
    if (prev === undefined) return;
    pointers.delete(e.pointerId);
    onrelease?.(prev);
  }
</script>

<div
  class="keyboard"
  class:interactive
  style:height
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

<style>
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
    font-size: clamp(0.5rem, 1.6vw, 0.75rem);
    color: #6b665c;
    padding-bottom: 0.35rem;
    pointer-events: none;
  }
  .black .label {
    color: #bbb;
    font-size: clamp(0.45rem, 1.3vw, 0.65rem);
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
</style>
