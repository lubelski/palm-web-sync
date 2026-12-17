/**
 * What this computer keeps for each handheld user, on top of a FileStore.
 * Like the desktop software of the era, data is kept per handheld user name.
 */

import {databaseExtension, describeDatabaseKind, inspectDatabaseFile} from './pdb';
import {FileStore, readJson, safeSegment, writeJson} from './storage/store';
import {ToDoList, emptyToDoList} from './todo/model';

export const DEFAULT_USER = 'Sample User';

export interface Profiles {
  current: string;
  /** User names that have completed a HotSync on this computer. */
  synced: string[];
  users: string[];
}

export interface QueueEntry {
  id: string;
  /** Database name inside the file. */
  name: string;
  fileName: string;
  kind: string;
  extension: string;
  type: string;
  creator: string;
  size: number;
  addedAt: string;
}

export interface LogEntry {
  at: string;
  ok: boolean;
  title: string;
  lines: string[];
}

export interface BackupManifest {
  at: string;
  user: string;
  databases: Array<{name: string; file: string; size: number; type: string; creator: string}>;
}

const userDir = (user: string) => `users/${safeSegment(user)}`;
export const paths = {
  profiles: 'profiles.json',
  todo: (user: string) => `${userDir(user)}/todo.json`,
  log: (user: string) => `${userDir(user)}/sync-log.json`,
  queueIndex: (user: string) => `${userDir(user)}/install-queue/index.json`,
  queueFile: (user: string, e: Pick<QueueEntry, 'id' | 'extension'>) => `${userDir(user)}/install-queue/${e.id}.${e.extension}`,
  backupsDir: (user: string) => `${userDir(user)}/backups/`,
  backupDir: (user: string, stamp: string) => `${userDir(user)}/backups/${stamp}`,
};

export async function loadProfiles(store: FileStore): Promise<Profiles> {
  return readJson<Profiles>(store, paths.profiles, {current: DEFAULT_USER, synced: [], users: [DEFAULT_USER]});
}

export async function saveProfiles(store: FileStore, profiles: Profiles) {
  await writeJson(store, paths.profiles, profiles);
}

/**
 * Picks the profile for a handheld's user name. A profile that has never
 * synced is adopted by the first handheld, so items entered before the first
 * HotSync go to it.
 */
export async function profileForHandheld(store: FileStore, handheldUser: string): Promise<string> {
  const profiles = await loadProfiles(store);
  const name = handheldUser || DEFAULT_USER;
  if (profiles.users.includes(name)) {
    profiles.current = name;
  } else if (!profiles.synced.includes(profiles.current)) {
    const old = profiles.current;
    for (const p of [paths.todo, paths.log, paths.queueIndex]) {
      const data = await store.read(p(old));
      if (data) await store.write(p(name), data);
    }
    for (const e of await loadQueue(store, old)) {
      const data = await store.read(paths.queueFile(old, e));
      if (data) await store.write(paths.queueFile(name, e), data);
    }
    profiles.users = profiles.users.map((u) => (u === old ? name : u));
    profiles.current = name;
  } else {
    profiles.users.push(name);
    profiles.current = name;
  }
  if (!profiles.synced.includes(name)) profiles.synced.push(name);
  await saveProfiles(store, profiles);
  return name;
}

export async function loadToDo(store: FileStore, user: string): Promise<ToDoList> {
  return readJson<ToDoList>(store, paths.todo(user), emptyToDoList());
}

export async function saveToDo(store: FileStore, user: string, list: ToDoList) {
  await writeJson(store, paths.todo(user), list);
}

export async function loadLog(store: FileStore, user: string): Promise<LogEntry[]> {
  return readJson<LogEntry[]>(store, paths.log(user), []);
}

export async function appendLog(store: FileStore, user: string, entry: LogEntry) {
  const log = await loadLog(store, user);
  // Keep the last 100 HotSyncs.
  await writeJson(store, paths.log(user), [entry, ...log].slice(0, 100));
}

export async function loadQueue(store: FileStore, user: string): Promise<QueueEntry[]> {
  return readJson<QueueEntry[]>(store, paths.queueIndex(user), []);
}

/** Checks a dropped file and adds it to the install queue. */
export async function enqueueFile(
  store: FileStore,
  user: string,
  fileName: string,
  bytes: Uint8Array,
  id: string,
  now = new Date()
): Promise<QueueEntry> {
  const header = inspectDatabaseFile(bytes);
  const entry: QueueEntry = {
    id,
    name: header.name,
    fileName,
    kind: describeDatabaseKind(header),
    extension: databaseExtension(header),
    type: header.type,
    creator: header.creator,
    size: bytes.length,
    addedAt: now.toISOString(),
  };
  await store.write(paths.queueFile(user, entry), bytes);
  // A file with the same database name replaces the one already queued.
  const queue = (await loadQueue(store, user)).filter((e) => e.name !== entry.name);
  await writeJson(store, paths.queueIndex(user), [...queue, entry]);
  return entry;
}

export async function dequeue(store: FileStore, user: string, id: string) {
  const queue = await loadQueue(store, user);
  const entry = queue.find((e) => e.id === id);
  if (entry) await store.remove(paths.queueFile(user, entry));
  await writeJson(store, paths.queueIndex(user), queue.filter((e) => e.id !== id));
}

export async function listBackups(store: FileStore, user: string): Promise<BackupManifest[]> {
  const files = await store.list(paths.backupsDir(user));
  const manifests = files.filter((f) => f.endsWith('/manifest.json'));
  const out: BackupManifest[] = [];
  for (const m of manifests) {
    const manifest = await readJson<BackupManifest | null>(store, m, null);
    if (manifest) out.push(manifest);
  }
  return out.sort((a, b) => (a.at < b.at ? 1 : -1));
}

/** A folder name for a backup taken at a time, sortable and safe on Drive. */
export function backupStamp(at: Date): string {
  return at.toISOString().replace(/:/g, '-').replace(/\.\d+Z$/, 'Z');
}
