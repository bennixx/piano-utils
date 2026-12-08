import type { NamingSystem } from '../core/theory/notes';
import type { StretchLevel } from '../core/tuning/reference';

export type KeyLabels = 'none' | 'c' | 'all';

export interface Settings {
  naming: NamingSystem;
  /** Kammerton A4 in Hz */
  a4: number;
  keyLabels: KeyLabels;
  /** reference curve of the tuner */
  stretch: StretchLevel;
}

const STORAGE_KEY = 'piano-utils.settings.v1';
const DEFAULTS: Settings = { naming: 'de', a4: 440, keyLabels: 'c', stretch: 'normal' };

function load(): Settings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return { ...DEFAULTS, ...JSON.parse(raw) };
  } catch {
    /* ignore broken storage */
  }
  return { ...DEFAULTS };
}

export const settings = $state<Settings>(load());

$effect.root(() => {
  $effect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  });
});
