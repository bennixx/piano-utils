/**
 * Test recordings in IndexedDB, so they survive when Android pauses or reloads the app.
 */

export interface StoredRecording {
  /** protocol item id, or "eigene-<timestamp>" for own recordings */
  key: string;
  title: string;
  /** expected sounding notes (MIDI) */
  notes: number[];
  pedal: boolean;
  instruction: string;
  sampleRate: number;
  /** 16-bit PCM WAV bytes */
  wav: Uint8Array;
  peak: number;
  date: string;
}

const DB = 'piano-utils';
const STORE = 'recordings';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: 'key' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = fn(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export const recordingStore = {
  put: (r: StoredRecording) => run('readwrite', (s) => s.put(r)).then(() => undefined),
  all: () => run<StoredRecording[]>('readonly', (s) => s.getAll() as IDBRequest<StoredRecording[]>),
  remove: (key: string) => run('readwrite', (s) => s.delete(key)).then(() => undefined),
  clear: () => run('readwrite', (s) => s.clear()).then(() => undefined),
};
