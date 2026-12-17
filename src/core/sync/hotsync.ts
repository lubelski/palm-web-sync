/**
 * One HotSync: back up the handheld, merge the To Do list both ways, and
 * install queued files. Runs against any HandheldSession, so the same code is
 * tested against the fake handheld.
 */

import {
  BackupManifest,
  appendLog,
  backupStamp,
  dequeue,
  loadQueue,
  loadToDo,
  paths,
  profileForHandheld,
  saveToDo,
} from '../desktop';
import {databaseExtension, parsePdb, readHeader} from '../pdb';
import {FileStore, safeSegment, writeJson} from '../storage/store';
import {TODO_DB_NAME} from '../todo/codec';
import {SyncCounts, completeToDoSync, planToDoSync} from '../todo/merge';
import {HandheldSession} from './device';

export interface HotSyncOptions {
  backup: boolean;
  todo: boolean;
  install: boolean;
}

export const FULL_SYNC: HotSyncOptions = {backup: true, todo: true, install: true};

export interface HotSyncProgress {
  /** What is happening now, such as "Backing up handheld databases". */
  activity: string;
  /** Which item, such as "MemoDB". */
  item: string;
  done: number;
  total: number;
  /** What comes after, such as "Then: install 3 files". */
  next: string;
}

export interface HotSyncResult {
  user: string;
  ok: boolean;
  backedUp: number;
  installed: number;
  todo: {toHandheld: SyncCounts; fromHandheld: SyncCounts; conflicts: number} | null;
  lines: string[];
  summary: string;
}

export interface HotSyncDeps {
  store: FileStore;
  newKey: () => string;
  now?: () => Date;
  onProgress?: (p: HotSyncProgress) => void;
}

function plural(n: number, one: string, many = one + 's') {
  return `${n} ${n === 1 ? one : many}`;
}

function describeCounts(c: SyncCounts) {
  const parts = [];
  if (c.added) parts.push(`${c.added} added`);
  if (c.changed) parts.push(`${c.changed} changed`);
  if (c.deleted) parts.push(`${c.deleted} deleted`);
  return parts.length ? parts.join(', ') : 'no changes';
}

export async function runHotSync(session: HandheldSession, deps: HotSyncDeps, opts: HotSyncOptions = FULL_SYNC): Promise<HotSyncResult> {
  const now = deps.now ?? (() => new Date());
  const startedAt = now();
  const store = deps.store;
  const lines: string[] = [];
  const log = (line: string) => lines.push(line);
  const user = await profileForHandheld(store, session.info.userName);
  log(`HotSync started for ${user} (Palm OS ${session.info.osVersion}).`);

  const databases = opts.backup ? await session.listDatabases() : [];
  const queue = opts.install ? await loadQueue(store, user) : [];
  const total = databases.length + (opts.todo ? 1 : 0) + queue.length;
  let done = 0;

  const nextAfter = (phase: 'backup' | 'todo' | 'install') => {
    const parts: string[] = [];
    if (phase === 'backup' && opts.todo) parts.push('sync To Do');
    if (phase !== 'install' && queue.length) parts.push(`install ${plural(queue.length, 'file')}`);
    return parts.length ? `Then: ${parts.join(', ')}` : '';
  };
  const report = (activity: string, item: string, phase: 'backup' | 'todo' | 'install') =>
    deps.onProgress?.({activity, item, done, total, next: nextAfter(phase)});

  let ok = true;
  let backedUp = 0;
  let installed = 0;
  let todoResult: HotSyncResult['todo'] = null;

  // 1. Back up every database in RAM, as it was before this HotSync changed anything.
  if (opts.backup) {
    const stamp = backupStamp(startedAt);
    const dir = paths.backupDir(user, stamp);
    const manifest: BackupManifest = {at: startedAt.toISOString(), user, databases: []};
    for (const db of databases) {
      report('Backing up handheld databases', db.name, 'backup');
      try {
        const bytes = await session.readDatabaseFile(db.name);
        const header = readHeader(bytes);
        const file = `${safeSegment(db.name)}.${databaseExtension(header)}`;
        await store.write(`${dir}/${file}`, bytes);
        manifest.databases.push({name: db.name, file, size: bytes.length, type: db.type, creator: db.creator});
        backedUp++;
      } catch (e) {
        ok = false;
        log(`Could not back up ${db.name}: ${(e as Error).message}`);
      }
      done++;
    }
    await writeJson(store, `${dir}/manifest.json`, manifest);
    log(`Backed up ${plural(backedUp, 'database')}.`);
  }

  // 2. To Do, both ways.
  if (opts.todo) {
    report('Synchronizing To Do', TODO_DB_NAME, 'todo');
    try {
      const desktop = await loadToDo(store, user);
      let device: {records: ReturnType<typeof parsePdb>['records']; appInfo: Uint8Array | null};
      try {
        device = parsePdb(await session.readDatabaseFile(TODO_DB_NAME));
      } catch {
        device = {records: [], appInfo: null};
        log('The handheld has no To Do database yet; sending this computer’s list.');
      }
      const plan = planToDoSync(desktop, device, deps.newKey);
      const newIds = await session.applyRecordChanges(
        TODO_DB_NAME,
        plan.writes.map(({recordId, category, secret, data}) => ({recordId, category, secret, data})),
        plan.deletes
      );
      const newKeys = plan.writes.filter((w) => w.recordId === 0).map((w) => w.key);
      const assigned = new Map(newKeys.map((k, i) => [k, newIds[i]]));
      await saveToDo(store, user, completeToDoSync(plan.list, assigned));
      todoResult = {toHandheld: plan.toHandheld, fromHandheld: plan.fromHandheld, conflicts: plan.conflicts};
      log(`To Do: from the handheld, ${describeCounts(plan.fromHandheld)}; to the handheld, ${describeCounts(plan.toHandheld)}.`);
      if (plan.conflicts) log(`To Do: ${plural(plan.conflicts, 'item')} changed on both sides; both versions kept.`);
      if (plan.unreadable) log(`To Do: ${plural(plan.unreadable, 'record')} on the handheld could not be read and were left alone.`);
    } catch (e) {
      ok = false;
      log(`To Do sync failed: ${(e as Error).message}`);
    }
    done++;
  }

  // 3. Install queued files.
  for (const entry of queue) {
    report('Installing', entry.name, 'install');
    try {
      const bytes = await store.read(paths.queueFile(user, entry));
      if (!bytes) throw new Error('the queued file is missing');
      await session.installDatabaseFile(bytes);
      await dequeue(store, user, entry.id);
      installed++;
    } catch (e) {
      ok = false;
      log(`Could not install ${entry.fileName}: ${(e as Error).message}. It stays in the queue.`);
    }
    done++;
  }
  if (queue.length) log(`Installed ${plural(installed, 'file')}.`);

  const summaryParts = [];
  if (opts.backup) summaryParts.push(`${plural(backedUp, 'database')} backed up`);
  if (todoResult) {
    const changes = Object.values(todoResult.toHandheld).concat(Object.values(todoResult.fromHandheld)).reduce((a, b) => a + b, 0);
    summaryParts.push(`${plural(changes, 'To Do change')}`);
  }
  if (queue.length) summaryParts.push(`${plural(installed, 'file')} installed`);
  const summary = summaryParts.join(' · ');

  try {
    await session.addSyncLogEntry(ok ? `Cradle: ${summary}.` : 'Cradle: HotSync finished with problems; see the log on the computer.');
  } catch {
    // The handheld log is a courtesy; ignore failures.
  }
  await appendLog(store, user, {at: startedAt.toISOString(), ok, title: ok ? 'HotSync complete' : 'HotSync finished with problems', lines});
  deps.onProgress?.({activity: 'Done', item: '', done: total, total, next: ''});

  return {user, ok, backedUp, installed, todo: todoResult, lines, summary};
}
