<script lang="ts">
  interface Props {
    title: string;
    phase: number;
    items: string[];
  }
  let { title, phase, items }: Props = $props();
</script>

<section class="card">
  <h2>{title}</h2>
  <p class="muted">Kommt in Phase {phase}. Geplant:</p>
  <ul>
    {#each items as item (item)}<li>{item}</li>{/each}
  </ul>
  <p class="muted">Die Grundbausteine (Mikrofon, Tonhöhe, Klaviatur, Noten, Akkorderkennung) kannst du schon im <a href="#/labor">Labor</a> ausprobieren.</p>
</section>

<style>
  ul {
    margin: 0.5rem 0 1rem;
    padding-left: 1.2rem;
    line-height: 1.6;
  }
  a {
    color: var(--accent);
  }
</style>
