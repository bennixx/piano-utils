<script lang="ts">
  /**
   * Stimmungskarte: one bar per piano key (A0–C8) showing its deviation in cents,
   * with a small keyboard underneath. Tap a key to select it.
   */
  import { isBlackKey, mod, PIANO_HIGHEST, PIANO_LOWEST } from '../core/theory/notes';
  import { devClass } from '../core/tuning/stats';

  interface Props {
    /** midi → deviation in cents */
    values: Map<number, number>;
    /** keys of the current plan (shown as open slots) */
    planned?: number[];
    target?: number | null;
    selected?: number | null;
    /** full scale in cents (bars are clamped) */
    scale?: number;
    onselect?: (midi: number) => void;
  }
  let { values, planned = [], target = null, selected = null, scale = 40, onselect }: Props = $props();

  const KEYS = Array.from({ length: PIANO_HIGHEST - PIANO_LOWEST + 1 }, (_, i) => PIANO_LOWEST + i);
  const W = 10;
  const PLOT = 160;
  const MID = PLOT / 2;
  const KB = 34;
  const H = PLOT + KB + 14;
  const plannedSet = $derived(new Set(planned));

  const y = (c: number) => MID - (Math.max(-scale, Math.min(scale, c)) / scale) * (MID - 6);
  const x = (m: number) => (m - PIANO_LOWEST) * W;

  // keep the key being measured in view on narrow screens
  let scroller: HTMLDivElement;
  $effect(() => {
    if (target === null || !scroller || scroller.scrollWidth <= scroller.clientWidth) return;
    const frac = (target - PIANO_LOWEST + 0.5) / KEYS.length;
    scroller.scrollTo({ left: frac * scroller.scrollWidth - scroller.clientWidth / 2, behavior: 'smooth' });
  });

  function click(e: MouseEvent) {
    if (!onselect) return;
    const svg = e.currentTarget as SVGSVGElement;
    const rect = svg.getBoundingClientRect();
    const rel = ((e.clientX - rect.left) / rect.width) * KEYS.length * W;
    const m = PIANO_LOWEST + Math.floor(rel / W);
    if (m >= PIANO_LOWEST && m <= PIANO_HIGHEST) onselect(m);
  }
</script>

<div class="scroll" bind:this={scroller}>
<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<svg viewBox="0 0 {KEYS.length * W} {H}" class="map" class:clickable={!!onselect} onclick={click} role="img" aria-label="Stimmungskarte">
  <!-- zones -->
  <rect x="0" y={y(5)} width={KEYS.length * W} height={y(-5) - y(5)} class="band ok" />
  {#each [15, -15] as c (c)}
    <line x1="0" x2={KEYS.length * W} y1={y(c)} y2={y(c)} class="grid" />
  {/each}
  <line x1="0" x2={KEYS.length * W} y1={MID} y2={MID} class="zero" />
  <text x="3" y={y(scale) + 9} class="axis">+{scale}</text>
  <text x="3" y={y(-scale) - 3} class="axis">−{scale}</text>

  {#each KEYS as m (m)}
    {@const v = values.get(m)}
    {#if m === target}
      <rect x={x(m)} y="0" width={W} height={PLOT} class="target" />
    {/if}
    {#if m === selected}
      <rect x={x(m)} y="0" width={W} height={PLOT} class="selected" />
    {/if}
    {#if v !== undefined}
      <rect x={x(m) + 1.5} y={Math.min(y(v), MID)} width={W - 3} height={Math.max(1.5, Math.abs(y(v) - MID))} class="bar {devClass(v)}" />
      {#if Math.abs(v) > scale}
        <circle cx={x(m) + W / 2} cy={v > 0 ? 4 : PLOT - 4} r="2.5" class="bar {devClass(v)}" />
      {/if}
    {:else if plannedSet.has(m)}
      <circle cx={x(m) + W / 2} cy={MID} r="1.6" class="open" />
    {/if}
  {/each}

  <!-- keyboard -->
  <g transform="translate(0 {PLOT + 4})">
    {#each KEYS as m (m)}
      <rect x={x(m)} y="0" width={W} height={KB} class={isBlackKey(m) ? 'kb black' : 'kb white'} class:hit={m === target} />
      {#if mod(m, 12) === 0}
        <text x={x(m) + 1} y={KB + 10} class="axis">C{Math.floor(m / 12) - 1}</text>
      {/if}
    {/each}
  </g>
</svg>
</div>

<style>
  .scroll {
    overflow-x: auto;
    -webkit-overflow-scrolling: touch;
  }
  .map {
    width: 100%;
    /* keep bars tall enough on narrow phones; scroll sideways instead */
    min-width: 640px;
    display: block;
    touch-action: pan-x pan-y;
  }
  .clickable {
    cursor: pointer;
  }
  .band.ok {
    fill: rgba(95, 179, 107, 0.12);
  }
  .grid {
    stroke: var(--border);
    stroke-dasharray: 4 4;
  }
  .zero {
    stroke: var(--muted);
    stroke-width: 1;
  }
  .axis {
    fill: var(--muted);
    font-size: 9px;
  }
  .bar.ok { fill: #5fb36b; }
  .bar.warn { fill: #e8a33d; }
  .bar.bad { fill: #e0573f; }
  .open {
    fill: var(--muted);
    opacity: 0.6;
  }
  .target {
    fill: rgba(143, 184, 255, 0.18);
  }
  .selected {
    fill: color-mix(in srgb, var(--text) 12%, transparent);
  }
  .kb.white {
    fill: #f4f1ea;
    stroke: #b9b4a8;
    stroke-width: 0.5;
  }
  .kb.black {
    fill: #1b1b1f;
    stroke: #000;
    stroke-width: 0.5;
  }
  .kb.hit {
    fill: #8fb8ff;
  }
</style>
