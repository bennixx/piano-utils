/**
 * Saved Stimmungs-Checks (localStorage – a check is only a few kB).
 * Raw values are stored as deviation from equal temperament, so the reference curve can be
 * changed afterwards.
 */
import type { KeyMeasurement } from './session';

export interface SavedCheck {
  id: string;
  /** ISO date */
  date: string;
  name: string;
  a4: number;
  sequence: string;
  results: KeyMeasurement[];
}

export interface DraftCheck {
  a4: number;
  sequence: string;
  results: KeyMeasurement[];
}

const CHECKS_KEY = 'piano-utils.tuning.checks.v1';
const DRAFT_KEY = 'piano-utils.tuning.draft.v1';

export class TuningStore {
  constructor(private storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>) {}

  list(): SavedCheck[] {
    try {
      const raw = this.storage.getItem(CHECKS_KEY);
      const list = raw ? (JSON.parse(raw) as SavedCheck[]) : [];
      return list.sort((a, b) => b.date.localeCompare(a.date));
    } catch {
      return [];
    }
  }

  save(check: Omit<SavedCheck, 'id'>): SavedCheck {
    const saved: SavedCheck = { ...check, id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}` };
    this.storage.setItem(CHECKS_KEY, JSON.stringify([...this.list(), saved]));
    return saved;
  }

  rename(id: string, name: string) {
    this.storage.setItem(CHECKS_KEY, JSON.stringify(this.list().map((c) => (c.id === id ? { ...c, name } : c))));
  }

  remove(id: string) {
    this.storage.setItem(CHECKS_KEY, JSON.stringify(this.list().filter((c) => c.id !== id)));
  }

  loadDraft(): DraftCheck | null {
    try {
      const raw = this.storage.getItem(DRAFT_KEY);
      return raw ? (JSON.parse(raw) as DraftCheck) : null;
    } catch {
      return null;
    }
  }

  saveDraft(d: DraftCheck) {
    this.storage.setItem(DRAFT_KEY, JSON.stringify(d));
  }

  clearDraft() {
    this.storage.removeItem(DRAFT_KEY);
  }
}
