import {describe, expect, it} from 'vitest';
import {enqueueFile, listBackups, loadLog, loadQueue, loadToDo, saveToDo} from '../desktop';
import {buildPrc, parsePdb} from '../pdb';
import {MemoryStore} from '../storage/store';
import {FakeHandheld} from '../sync/fake-handheld';
import {runHotSync} from '../sync/hotsync';
import {decodeToDo} from '../todo/codec';
import {ToDoItem} from '../todo/model';

function setup() {
  const store = new MemoryStore();
  const handheld = new FakeHandheld();
  handheld.seedToDos([
    {description: 'Renew library books', priority: 1, category: 2},
    {description: 'Call the dentist', priority: 2, category: 2},
  ]);
  handheld.seedDatabase('MemoDB', 'DATA', 'memo', 300);
  let n = 0;
  const deps = {store, newKey: () => `key${++n}`, now: () => new Date('2026-12-16T12:00:00Z')};
  return {store, handheld, deps};
}

describe('HotSync against a fake handheld', () => {
  it('copies the handheld To Do list on the first sync and backs everything up', async () => {
    const {store, handheld, deps} = setup();
    const result = await runHotSync(handheld, deps);
    expect(result.ok).toBe(true);
    expect(result.user).toBe('Sample User');
    const list = await loadToDo(store, 'Sample User');
    expect(list.items.map((i) => i.description).sort()).toEqual(['Call the dentist', 'Renew library books']);
    expect(list.items.every((i) => i.pending === null && i.deviceId !== null)).toBe(true);
    const backups = await listBackups(store, 'Sample User');
    expect(backups).toHaveLength(1);
    expect(backups[0].databases.map((d) => d.name).sort()).toEqual(['MemoDB', 'ToDoDB']);
    expect((await loadLog(store, 'Sample User'))[0].ok).toBe(true);
    expect(handheld.syncLog).toHaveLength(1);
  });

  it('sends edits made here and picks up edits made there, then settles', async () => {
    const {store, handheld, deps} = setup();
    await runHotSync(handheld, deps);

    // Edit here.
    const list = await loadToDo(store, 'Sample User');
    const dentist = list.items.find((i) => i.description === 'Call the dentist')!;
    const edited: ToDoItem = {...dentist, completed: true, pending: 'modified'};
    const added: ToDoItem = {key: 'local', description: 'Buy AA batteries', note: '', priority: 3, completed: false, due: '2026-12-20', category: 0, secret: false, deviceId: null, pending: 'new', synced: null};
    await saveToDo(store, 'Sample User', {...list, items: [...list.items.map((i) => (i.key === dentist.key ? edited : i)), added]});

    // Edit there.
    const library = list.items.find((i) => i.description === 'Renew library books')!;
    handheld.editOnHandheld(library.deviceId!, {note: 'Due Friday'});

    const result = await runHotSync(handheld, deps);
    expect(result.todo?.toHandheld).toEqual({added: 1, changed: 1, deleted: 0});
    expect(result.todo?.fromHandheld).toEqual({added: 0, changed: 1, deleted: 0});

    const onHandheld = handheld.todoRecords().map((r) => decodeToDo(r.data));
    expect(onHandheld.find((t) => t.description === 'Call the dentist')?.completed).toBe(true);
    expect(onHandheld.find((t) => t.description === 'Buy AA batteries')?.due).toBe('2026-12-20');
    expect(handheld.todoRecords().every((r) => !r.attributes.dirty)).toBe(true);

    const after = await loadToDo(store, 'Sample User');
    expect(after.items.find((i) => i.key === library.key)?.note).toBe('Due Friday');
    expect(after.items.find((i) => i.key === 'local')?.deviceId).toBeGreaterThan(0);

    // A third sync with no edits changes nothing.
    const third = await runHotSync(handheld, deps);
    expect(third.todo?.toHandheld).toEqual({added: 0, changed: 0, deleted: 0});
    expect(third.todo?.fromHandheld).toEqual({added: 0, changed: 0, deleted: 0});
  });

  it('handles deletions on each side', async () => {
    const {store, handheld, deps} = setup();
    await runHotSync(handheld, deps);
    const list = await loadToDo(store, 'Sample User');
    const [a, b] = list.items;
    handheld.deleteOnHandheld(a.deviceId!);
    await saveToDo(store, 'Sample User', {...list, items: list.items.map((i) => (i.key === b.key ? {...i, pending: 'deleted'} : i))});
    await runHotSync(handheld, deps);
    expect((await loadToDo(store, 'Sample User')).items).toEqual([]);
    expect(handheld.todoRecords()).toEqual([]);
  });

  it('stays correct after the handheld synced with another computer', async () => {
    const {store, handheld, deps} = setup();
    await runHotSync(handheld, deps);
    const [a] = (await loadToDo(store, 'Sample User')).items;
    handheld.editOnHandheld(a.deviceId!, {priority: 4});
    handheld.syncElsewhere();
    await runHotSync(handheld, deps);
    expect((await loadToDo(store, 'Sample User')).items.find((i) => i.key === a.key)?.priority).toBe(4);
  });

  it('installs queued files and empties the queue', async () => {
    const {store, handheld, deps} = setup();
    const prc = buildPrc({name: 'Launcher X', type: 'appl', creator: 'LchX', resources: [{type: 'code', id: 1, data: new Uint8Array(64)}]});
    await enqueueFile(store, 'Sample User', 'LauncherX.prc', prc, 'q1');
    const progress: string[] = [];
    const result = await runHotSync(handheld, {...deps, onProgress: (p) => progress.push(`${p.activity}:${p.item}`)});
    expect(result.installed).toBe(1);
    expect(handheld.databases.has('Launcher X')).toBe(true);
    expect(await loadQueue(store, 'Sample User')).toEqual([]);
    expect(progress).toContain('Installing:Launcher X');
    expect(progress.at(-1)).toBe('Done:');
  });

  it('keeps To Do items entered before the first HotSync, under the handheld’s user name', async () => {
    const {store, deps} = setup();
    const handheld = new FakeHandheld({userName: 'Sample Coworker', osVersion: '4.1', lastSync: null});
    handheld.seedToDos([]);
    await saveToDo(store, 'Sample User', {
      categories: [],
      items: [{key: 'early', description: 'Pick up dry cleaning', note: '', priority: 3, completed: false, due: null, category: 0, secret: false, deviceId: null, pending: 'new', synced: null}],
    });
    const result = await runHotSync(handheld, deps);
    expect(result.user).toBe('Sample Coworker');
    expect(handheld.todoRecords()).toHaveLength(1);
    expect(parsePdb(handheld.databases.get('ToDoDB')!).records[0].attributes.dirty).toBe(false);
  });

  it('can run a backup on its own', async () => {
    const {store, handheld, deps} = setup();
    const result = await runHotSync(handheld, deps, {backup: true, todo: false, install: false});
    expect(result.todo).toBeNull();
    expect(result.backedUp).toBe(2);
    expect((await loadToDo(store, 'Sample User')).items).toEqual([]);
  });
});
