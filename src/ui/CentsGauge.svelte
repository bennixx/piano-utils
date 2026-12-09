<script lang="ts">
  /** Needle instrument from -50 to +50 cent. */
  interface Props {
    cents: number | null;
    /** dim the needle while the tone is still unsteady */
    steady?: boolean;
  }
  let { cents, steady = true }: Props = $props();

  const R = 120;
  const CX = 150;
  const CY = 140;
  const SWEEP = 70; // degrees to each side

  const angle = (c: number) => (Math.max(-50, Math.min(50, c)) / 50) * SWEEP;
  const point = (deg: number, r: number) => {
    const a = ((deg - 90) * Math.PI) / 180;
    return [CX + r * Math.cos(a), CY + r * Math.sin(a)];
  };
  const arc = (from: number, to: number, r: number) => {
    const [x1, y1] = point(angle(from), r);
    const [x2, y2] = point(angle(to), r);
    return `M ${x1} ${y1} A ${r} ${r} 0 0 1 ${x2} ${y2}`;
  };

  const ticks = Array.from({ length: 21 }, (_, i) => -50 + i * 5);
  const zone = $derived(cents === null ? '' : Math.abs(cents) < 5 ? 'ok' : Math.abs(cents) < 15 ? 'warn' : 'bad');
</script>

<svg viewBox="0 0 300 160" class="gauge {zone}" role="img" aria-label={cents === null ? 'kein Ton' : `${cents.toFixed(1)} Cent`}>
  <path d={arc(-50, -15, R)} class="z bad" />
  <path d={arc(-15, -5, R)} class="z warn" />
  <path d={arc(-5, 5, R)} class="z ok" />
  <path d={arc(5, 15, R)} class="z warn" />
  <path d={arc(15, 50, R)} class="z bad" />
  {#each ticks as t (t)}
    {@const major = t % 25 === 0}
    {@const [x1, y1] = point(angle(t), R - 14)}
    {@const [x2, y2] = point(angle(t), R - (major ? 30 : 22))}
    <line {x1} {y1} {x2} {y2} class="tick" class:major />
    {#if major}
      {@const [lx, ly] = point(angle(t), R - 44)}
      <text x={lx} y={ly + 4} class="tlabel">{t > 0 ? '+' + t : t}</text>
    {/if}
  {/each}
  {#if cents !== null}
    <g class="needle" class:unsteady={!steady} style:transform="rotate({angle(cents)}deg)" style:transform-origin="{CX}px {CY}px">
      <line x1={CX} y1={CY} x2={CX} y2={CY - R + 6} />
    </g>
  {/if}
  <circle cx={CX} cy={CY} r="6" class="hub" />
</svg>

<style>
  .gauge {
    width: 100%;
    max-width: 420px;
    display: block;
    margin: 0 auto;
  }
  .z {
    fill: none;
    stroke-width: 12;
    opacity: 0.35;
  }
  .z.ok { stroke: #5fb36b; }
  .z.warn { stroke: #e8a33d; }
  .z.bad { stroke: #e0573f; }
  .tick {
    stroke: var(--muted);
    stroke-width: 1;
  }
  .tick.major {
    stroke-width: 2;
  }
  .tlabel {
    fill: var(--muted);
    font-size: 11px;
    text-anchor: middle;
  }
  .needle line {
    stroke: var(--text);
    stroke-width: 3;
    stroke-linecap: round;
  }
  .needle {
    transition: transform 110ms linear;
  }
  .needle.unsteady {
    opacity: 0.45;
  }
  .ok .needle line { stroke: var(--ok-text); }
  .hub {
    fill: var(--text);
  }
</style>
