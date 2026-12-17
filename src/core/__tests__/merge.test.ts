import {describe, expect, it} from 'vitest';
import {emptyAttributes, PdbRecord} from '../pdb';
import {defaultCategories, encodeToDo, encodeToDoAppInfo, ToDoFields} from '../todo/codec';
import {planToDoSync} from '../todo/merge';
import {fingerprint, ToDoItem, ToDoList} from '../todo/model';

const appInfo = encodeToDoAppInfo({categories: defaultCategories(), sortByPriority: true});
const base: ToDoFields = {description: 'Renew library books', note: '', priority: 1, completed: false, due: null};

function record(id: number, fields: Partial<ToDoFields> = {}, attrs: Partial<PdbRecord['attributes']> = {}): PdbRecord {
  return {uniqueId: id, attributes: {...emptyAttributes(), ...attrs}, data: encodeToDo({...base, ...fields})};
}

/** A desktop item that matched handheld record `id` at the last HotSync. */
function synced(id: number, fields: Partial<ToDoFields> = {}, extra: Partial<ToDoItem> = {}): ToDoItem {
  const f = {...base, ...fields};
  return {key: `k${id}`, ...f, deviceId: id, category: 0, secret: false, pending: null, synced: fingerprint(f, 0, false), ...extra};
}

function keys() {
  let n = 0;
  return () => `new${++n}`;
}

function plan(items: ToDoItem[], records: PdbRecord[]) {
  const list: ToDoList = {categories: defaultCategories(), items};
  return planToDoSync(list, {records, appInfo}, keys());
}

describe('To Do merge', () => {
  it('does nothing when neither side changed', () => {
    const p = plan([synced(1)], [record(1)]);
    expect(p.writes).toEqual([]);
    expect(p.deletes).toEqual([]);
    expect(p.list.items).toHaveLength(1);
  });

  it('takes a change made on the handheld', () => {
    const p = plan([synced(1)], [record(1, {priority: 3}, {dirty: true})]);
    expect(p.list.items[0]).toMatchObject({key: 'k1', priority: 3, pending: null});
    expect(p.fromHandheld.changed).toBe(1);
    expect(p.writes).toEqual([]);
  });

  it('notices a handheld change even after another computer cleared the dirty flag', () => {
    const p = plan([synced(1)], [record(1, {completed: true})]);
    expect(p.list.items[0].completed).toBe(true);
  });

  it('sends a change made here', () => {
    const p = plan([synced(1, {}, {priority: 4, pending: 'modified'})], [record(1)]);
    expect(p.writes).toHaveLength(1);
    expect(p.writes[0]).toMatchObject({key: 'k1', recordId: 1});
    expect(p.list.items[0]).toMatchObject({priority: 4, pending: null});
    expect(p.toHandheld.changed).toBe(1);
  });

  it('keeps both versions when both sides changed differently', () => {
    const p = plan([synced(1, {}, {description: 'Desktop wording', pending: 'modified'})], [record(1, {description: 'Handheld wording'}, {dirty: true})]);
    expect(p.conflicts).toBe(1);
    const descriptions = p.list.items.map((i) => i.description).sort();
    expect(descriptions).toEqual(['Desktop wording', 'Handheld wording']);
    expect(p.writes).toHaveLength(1);
    expect(p.writes[0]).toMatchObject({recordId: 0, key: 'new1'});
  });

  it('treats the same change on both sides as one', () => {
    const p = plan([synced(1, {}, {priority: 2, pending: 'modified'})], [record(1, {priority: 2}, {dirty: true})]);
    expect(p.conflicts).toBe(0);
    expect(p.writes).toEqual([]);
    expect(p.list.items).toHaveLength(1);
  });

  it('adds a new item from each side', () => {
    const mine: ToDoItem = {...synced(0), key: 'mine', deviceId: null, synced: null, pending: 'new', description: 'Buy AA batteries'};
    const p = plan([mine], [record(9, {description: 'Plan weekend hike'}, {dirty: true})]);
    expect(p.list.items.map((i) => i.description).sort()).toEqual(['Buy AA batteries', 'Plan weekend hike']);
    expect(p.writes).toEqual([expect.objectContaining({key: 'mine', recordId: 0})]);
    expect(p.toHandheld.added).toBe(1);
    expect(p.fromHandheld.added).toBe(1);
  });

  it('drops an item made and deleted here before it ever reached the handheld', () => {
    const p = plan([{...synced(0), deviceId: null, pending: 'deleted'}], []);
    expect(p.list.items).toEqual([]);
    expect(p.writes).toEqual([]);
  });

  it('deletes on the handheld what was deleted here', () => {
    const p = plan([synced(1, {}, {pending: 'deleted'})], [record(1)]);
    expect(p.deletes).toEqual([1]);
    expect(p.list.items).toEqual([]);
    expect(p.toHandheld.deleted).toBe(1);
  });

  it('removes here what was deleted on the handheld, and purges the record', () => {
    const p = plan([synced(1)], [{uniqueId: 1, attributes: {...emptyAttributes(), deleted: true, dirty: true}, data: new Uint8Array()}]);
    expect(p.list.items).toEqual([]);
    expect(p.deletes).toEqual([1]);
    expect(p.fromHandheld.deleted).toBe(1);
  });

  it('removes here what another computer already purged', () => {
    const p = plan([synced(1)], []);
    expect(p.list.items).toEqual([]);
    expect(p.fromHandheld.deleted).toBe(1);
  });

  it('lets a change here beat a deletion on the handheld', () => {
    const p = plan([synced(1, {}, {note: 'Still needed', pending: 'modified'})], [{uniqueId: 1, attributes: {...emptyAttributes(), deleted: true}, data: new Uint8Array()}]);
    expect(p.deletes).toEqual([1]);
    expect(p.writes).toEqual([expect.objectContaining({key: 'k1', recordId: 0})]);
    expect(p.list.items[0].note).toBe('Still needed');
  });

  it('lets a change on the handheld beat a deletion here', () => {
    const p = plan([synced(1, {}, {pending: 'deleted'})], [record(1, {priority: 5}, {dirty: true})]);
    expect(p.deletes).toEqual([]);
    expect(p.list.items[0]).toMatchObject({priority: 5, pending: null});
  });

  it('carries category and private flag from the handheld', () => {
    const p = plan([], [record(3, {}, {category: 2, secret: true})]);
    expect(p.list.items[0]).toMatchObject({category: 2, secret: true});
  });

  it('files an item under Unfiled when its category is gone from the handheld', () => {
    const p = plan([{...synced(0), key: 'x', deviceId: null, pending: 'new', category: 9}], []);
    expect(p.writes[0].category).toBe(0);
  });

  it('skips records it cannot read instead of failing the sync', () => {
    const p = plan([], [{uniqueId: 4, attributes: emptyAttributes(), data: Uint8Array.from([1])}]);
    expect(p.unreadable).toBe(1);
    expect(p.list.items).toEqual([]);
  });
});
