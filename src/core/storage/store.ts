/**
 * One storage interface for everything the app keeps: the To Do list, the
 * install queue, the sync log and backups. Paths use "/" and name files, so
 * the same layout works in the browser's IndexedDB and in a Google Drive
 * folder.
 *
 *   users/<user>/todo.json
 *   users/<user>/sync-log.json
 *   users/<user>/install-queue/index.json and the queued files
 *   users/<user>/backups/<time>/manifest.json and the database files
 */

export interface FileStore {
  read(path: string): Promise<Uint8Array | null>;
  write(path: string, data: Uint8Array): Promise<void>;
  remove(path: string): Promise<void>;
  /** Every file path that starts with the prefix. */
  list(prefix: string): Promise<string[]>;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export async function readJson<T>(store: FileStore, path: string, fallback: T): Promise<T> {
  const bytes = await store.read(path);
  if (!bytes) return fallback;
  try {
    return JSON.parse(decoder.decode(bytes)) as T;
  } catch {
    return fallback;
  }
}

export async function writeJson(store: FileStore, path: string, value: unknown): Promise<void> {
  await store.write(path, encoder.encode(JSON.stringify(value, null, 2)));
}

/** Makes a name safe to use as one path segment. */
export function safeSegment(name: string): string {
  const cleaned = name.replace(/[\/\\:*?"<>|\x00-\x1f]/g, '_').trim();
  return cleaned || '_';
}

export class MemoryStore implements FileStore {
  readonly files = new Map<string, Uint8Array>();
  async read(path: string) {
    return this.files.get(path)?.slice() ?? null;
  }
  async write(path: string, data: Uint8Array) {
    this.files.set(path, data.slice());
  }
  async remove(path: string) {
    this.files.delete(path);
  }
  async list(prefix: string) {
    return [...this.files.keys()].filter((k) => k.startsWith(prefix)).sort();
  }
}
