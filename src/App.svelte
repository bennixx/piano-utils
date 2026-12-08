<script lang="ts">
  import { registerSW } from 'virtual:pwa-register';
  import Lab from './features/lab/Lab.svelte';
  import Settings from './features/settings/Settings.svelte';
  import Placeholder from './features/Placeholder.svelte';

  type Route = 'stimmen' | 'trainer' | 'akkorde' | 'labor' | 'einstellungen';

  const NAV: { id: Route; label: string; icon: string }[] = [
    { id: 'stimmen', label: 'Stimmen', icon: 'M12 3v9M8 3v6a4 4 0 0 0 8 0V3M12 13v8' },
    { id: 'trainer', label: 'Trainer', icon: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm0 4a5 5 0 1 0 0 10 5 5 0 0 0 0-10zm0 4a1 1 0 1 0 0 2 1 1 0 0 0 0-2z' },
    { id: 'akkorde', label: 'Akkorde', icon: 'M5 18h14M5 13h14M5 8h14M9 5v16M15 3v16' },
    { id: 'labor', label: 'Labor', icon: 'M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3' },
    { id: 'einstellungen', label: 'Optionen', icon: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1' },
  ];

  function parse(): Route {
    const r = location.hash.replace(/^#\/?/, '') as Route;
    return NAV.some((n) => n.id === r) ? r : 'labor';
  }

  let route = $state<Route>(parse());
  $effect(() => {
    const on = () => (route = parse());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  });

  let needRefresh = $state(false);
  const updateSW = registerSW({ onNeedRefresh: () => (needRefresh = true) });

  const title = $derived(NAV.find((n) => n.id === route)?.label ?? '');
</script>

<header>
  <h1>Piano Utils</h1>
  <span class="muted">{title}</span>
</header>

{#if needRefresh}
  <div class="update">
    Neue Version verfügbar.
    <button onclick={() => updateSW(true)}>Aktualisieren</button>
  </div>
{/if}

<main>
  {#if route === 'labor'}
    <Lab />
  {:else if route === 'einstellungen'}
    <Settings />
  {:else if route === 'stimmen'}
    <Placeholder
      title="Stimmgerät & Stimmungs-Check"
      phase={2}
      items={[
        'Live-Anzeige: Note, Abweichung in Cent, Frequenz',
        'Stimmungs-Check: alle Tasten anspielen → farbige Stimmungskarte',
        'Kennzahlen und Verlauf über mehrere Messungen',
        'Bezug: gleichstufig oder typische Spreizkurve',
      ]}
    />
  {:else if route === 'trainer'}
    <Placeholder
      title="Notentrainer"
      phase={4}
      items={[
        'Aufgaben als Tasten, Noten, Notennamen oder Akkordsymbole',
        'Stufen: Einzelnoten bis alterierte Akkorde',
        'Prüfung über Mikrofon, Bildschirm-Klaviatur oder MIDI',
        'Wiederholung schwacher Aufgaben und Statistik',
      ]}
    />
  {:else if route === 'akkorde'}
    <Placeholder
      title="Akkord-Erkenner"
      phase={5}
      items={[
        'Mehrstimmige Erkennung über das Mikrofon',
        'Sammelmodus für Arpeggien',
        'Funktion in der gewählten Tonart',
        'Mitschrift der Akkordfolge',
      ]}
    />
  {/if}
</main>

<nav>
  {#each NAV as n (n.id)}
    <a href="#/{n.id}" class:current={route === n.id}>
      <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
        <path d={n.icon} fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
      <span>{n.label}</span>
    </a>
  {/each}
</nav>

<style>
  header {
    display: flex;
    align-items: baseline;
    gap: 0.75rem;
    padding: calc(env(safe-area-inset-top) + 0.75rem) 1rem 0.5rem;
  }
  h1 {
    font-size: 1.15rem;
    margin: 0;
  }
  main {
    flex: 1;
    padding: 0.5rem 1rem 1rem;
    width: 100%;
    max-width: 1100px;
    margin: 0 auto;
    box-sizing: border-box;
  }
  nav {
    position: sticky;
    bottom: 0;
    display: flex;
    justify-content: space-around;
    background: var(--surface);
    border-top: 1px solid var(--border);
    padding-bottom: env(safe-area-inset-bottom);
    z-index: 10;
  }
  nav a {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.15rem;
    padding: 0.5rem 0 0.45rem;
    color: var(--muted);
    text-decoration: none;
    font-size: 0.72rem;
  }
  nav a.current {
    color: var(--accent);
  }
  .update {
    margin: 0 1rem;
    padding: 0.6rem 0.9rem;
    background: var(--surface-2);
    border-radius: 10px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
  }
</style>
