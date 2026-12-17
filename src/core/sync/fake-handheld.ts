/**
 * An in-memory handheld for tests, the demo mode and renders. It keeps each
 * database as file bytes, so it goes through the same .pdb reading and
 * writing as a real backup does.
 */

import {buildPdb, buildPrc, emptyAttributes, inspectDatabaseFile, parsePdb, PdbRecord, readHeader, DB_ATTR_BACKUP} from '../pdb';
import {decodeToDo, encodeToDo, encodeToDoAppInfo, defaultCategories, ToDoFields, TODO_DB_CREATOR, TODO_DB_NAME, TODO_DB_TYPE} from '../todo/codec';
import {DatabaseSummary, HandheldConnector, HandheldInfo, HandheldSession, RecordWrite} from './device';

export interface FakeToDo extends Partial<ToDoFields> {
  description: string;
  category?: number;
  secret?: boolean;
}

export class FakeHandheld implements HandheldSession {
  readonly databases = new Map<string, Uint8Array>();
  readonly syncLog: string[] = [];
  /** Milliseconds to wait in each call, so the demo shows progress. */
  delayMs = 0;
  private nextId = 0x500001;

  constructor(public info: HandheldInfo = {userName: 'Sample User', osVersion: '4.1', lastSync: null}) {}

  private async pause() {
    if (this.delayMs > 0) await new Promise((r) => setTimeout(r, this.delayMs));
  }

  /** Creates the To Do database with the given items, all already synced. */
  seedToDos(items: FakeToDo[], categories = defaultCategories()) {
    const records: PdbRecord[] = items.map((t) => ({
      uniqueId: this.nextId++,
      attributes: {...emptyAttributes(), category: t.category ?? 0, secret: !!t.secret},
      data: encodeToDo({note: '', priority: 1, completed: false, due: null, ...t}),
    }));
    this.databases.set(
      TODO_DB_NAME,
      buildPdb({
        name: TODO_DB_NAME,
        type: TODO_DB_TYPE,
        creator: TODO_DB_CREATOR,
        attributes: DB_ATTR_BACKUP,
        appInfo: encodeToDoAppInfo({categories, sortByPriority: true}),
        records,
      })
    );
    return records.map((r) => r.uniqueId);
  }

  /** Adds a database with some filler records, to stand in for other apps' data. */
  seedDatabase(name: string, type: string, creator: string, size: number, resource = false) {
    const data = new Uint8Array(size).map((_, i) => (i * 31) & 0xff);
    const bytes = resource
      ? buildPrc({name, type, creator, resources: [{type: 'code', id: 1, data}]})
      : buildPdb({name, type, creator, attributes: DB_ATTR_BACKUP, records: [{uniqueId: this.nextId++, attributes: emptyAttributes(), data}]});
    this.databases.set(name, bytes);
  }

  todoRecords(): PdbRecord[] {
    const bytes = this.databases.get(TODO_DB_NAME);
    return bytes ? parsePdb(bytes).records : [];
  }

  private rewriteToDo(change: (records: PdbRecord[]) => PdbRecord[]) {
    const file = parsePdb(this.databases.get(TODO_DB_NAME)!);
    this.databases.set(
      TODO_DB_NAME,
      buildPdb({...file.header, appInfo: file.appInfo, records: change(file.records)})
    );
  }

  /** Simulates a person editing an item on the handheld. */
  editOnHandheld(recordId: number, fields: Partial<ToDoFields>, category?: number) {
    this.rewriteToDo((records) =>
      records.map((r) => {
        if (r.uniqueId !== recordId) return r;
        return {
          uniqueId: r.uniqueId,
          attributes: {...r.attributes, dirty: true, category: category ?? r.attributes.category},
          data: encodeToDo({...decodeToDo(r.data), ...fields}),
        };
      })
    );
  }

  /** Simulates a person adding an item on the handheld. */
  addOnHandheld(item: FakeToDo): number {
    const id = this.nextId++;
    this.rewriteToDo((records) => [
      ...records,
      {
        uniqueId: id,
        attributes: {...emptyAttributes(), dirty: true, category: item.category ?? 0, secret: !!item.secret},
        data: encodeToDo({note: '', priority: 1, completed: false, due: null, ...item}),
      },
    ]);
    return id;
  }

  /** Simulates a person deleting an item on the handheld. */
  deleteOnHandheld(recordId: number, archive = false) {
    this.rewriteToDo((records) =>
      records.map((r) =>
        r.uniqueId === recordId
          ? {uniqueId: r.uniqueId, attributes: {...emptyAttributes(), deleted: true, dirty: true, archived: archive}, data: archive ? r.data : new Uint8Array()}
          : r
      )
    );
  }

  /** Simulates a HotSync with another computer: dirty flags cleared, deletions purged. */
  syncElsewhere() {
    this.rewriteToDo((records) =>
      records.filter((r) => !r.attributes.deleted && !r.attributes.archived).map((r) => ({...r, attributes: {...r.attributes, dirty: false}}))
    );
  }

  async listDatabases(): Promise<DatabaseSummary[]> {
    await this.pause();
    return [...this.databases.values()].map((bytes) => {
      const h = readHeader(bytes);
      return {name: h.name, type: h.type, creator: h.creator, isResource: h.isResource, backupFlag: (h.attributes & DB_ATTR_BACKUP) !== 0};
    });
  }

  async readDatabaseFile(name: string): Promise<Uint8Array> {
    await this.pause();
    const bytes = this.databases.get(name);
    if (!bytes) throw new Error(`The handheld has no database named ${name}.`);
    return bytes.slice();
  }

  async installDatabaseFile(bytes: Uint8Array): Promise<void> {
    await this.pause();
    const header = inspectDatabaseFile(bytes);
    this.databases.set(header.name, bytes.slice());
  }

  async applyRecordChanges(dbName: string, writes: RecordWrite[], deletes: number[]): Promise<number[]> {
    await this.pause();
    const bytes = this.databases.get(dbName);
    if (!bytes) throw new Error(`The handheld has no database named ${dbName}.`);
    const file = parsePdb(bytes);
    const records = new Map(file.records.map((r) => [r.uniqueId, r]));
    const created: number[] = [];
    for (const w of writes) {
      const id = w.recordId || this.nextId++;
      if (!w.recordId) created.push(id);
      records.set(id, {uniqueId: id, attributes: {...emptyAttributes(), category: w.category, secret: w.secret}, data: w.data.slice()});
    }
    for (const id of deletes) records.delete(id);
    const kept = [...records.values()]
      .filter((r) => !r.attributes.deleted && !r.attributes.archived)
      .map((r) => ({...r, attributes: {...r.attributes, dirty: false}}));
    this.databases.set(dbName, buildPdb({...file.header, appInfo: file.appInfo, records: kept}));
    return created;
  }

  async addSyncLogEntry(text: string): Promise<void> {
    this.syncLog.push(text);
  }
}

/** A connector that "connects" to a FakeHandheld straight away. */
export class FakeConnector implements HandheldConnector {
  readonly label = 'Demo handheld';
  constructor(public handheld: FakeHandheld) {}
  async run(fn: (session: HandheldSession) => Promise<void>) {
    await fn(this.handheld);
    this.handheld.info = {...this.handheld.info, lastSync: new Date()};
  }
  async cancel() {}
}
