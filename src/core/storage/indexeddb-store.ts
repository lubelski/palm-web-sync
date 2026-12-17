import {FileStore} from './store';

const DB_NAME = 'palm-web-sync';
const STORE = 'files';

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/** Keeps files in the browser, in IndexedDB. Works with no sign-in. */
export class IndexedDbStore implements FileStore {
  private dbPromise: Promise<IDBDatabase> | null = null;

  constructor(private readonly factory: IDBFactory = indexedDB) {}

  private db(): Promise<IDBDatabase> {
    if (!this.dbPromise) {
      this.dbPromise = new Promise((resolve, reject) => {
        const open = this.factory.open(DB_NAME, 1);
        open.onupgradeneeded = () => open.result.createObjectStore(STORE);
        open.onsuccess = () => resolve(open.result);
        open.onerror = () => reject(open.error);
      });
    }
    return this.dbPromise;
  }

  private async tx(mode: IDBTransactionMode) {
    return (await this.db()).transaction(STORE, mode).objectStore(STORE);
  }

  async read(path: string): Promise<Uint8Array | null> {
    const value = await request((await this.tx('readonly')).get(path));
    return value instanceof Uint8Array ? value : value ? new Uint8Array(value as ArrayBuffer) : null;
  }

  async write(path: string, data: Uint8Array): Promise<void> {
    await request((await this.tx('readwrite')).put(data.slice(), path));
  }

  async remove(path: string): Promise<void> {
    await request((await this.tx('readwrite')).delete(path));
  }

  async list(prefix: string): Promise<string[]> {
    const range = IDBKeyRange.bound(prefix, prefix + '￿');
    const keys = await request((await this.tx('readonly')).getAllKeys(range));
    return (keys as string[]).sort();
  }
}
