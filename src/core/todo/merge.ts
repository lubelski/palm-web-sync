/**
 * Two-way merge of the To Do list on this computer with the handheld's ToDoDB.
 *
 * The rules follow the desktop sync software of the era:
 *
 * - A change on one side only is copied to the other.
 * - When both sides changed the same item differently, both versions are
 *   kept: the item here takes the handheld's version, and this computer's
 *   version is added to both sides as a new item.
 * - A change beats a deletion: an item deleted on one side and changed on the
 *   other comes back with the change.
 * - Deleted and archived records on the handheld are purged once the deletion
 *   has been applied here. (Archived items are not kept in an archive yet.)
 *
 * "Changed on the handheld" means the record's dirty flag is set, or its
 * contents differ from what both sides agreed on at the last HotSync. The
 * second test makes the merge safe after the handheld synced with another
 * computer, which clears dirty flags.
 *
 * planToDoSync is pure: it returns the new list and the writes and deletes to
 * make on the handheld. The caller makes them, then calls completeToDoSync
 * with the record ids the handheld assigned to new records.
 */

import {PdbRecord} from '../pdb';
import {Category, decodeToDo, decodeToDoAppInfo, encodeToDo} from './codec';
import {ToDoItem, ToDoList, fieldsOf, fingerprint, itemFingerprint} from './model';

export interface DeviceWrite {
  /** The desktop item this write is for. */
  key: string;
  /** Existing record id, or 0 for a new record. */
  recordId: number;
  category: number;
  secret: boolean;
  data: Uint8Array;
}

export interface SyncCounts {
  added: number;
  changed: number;
  deleted: number;
}

export interface ToDoSyncPlan {
  list: ToDoList;
  writes: DeviceWrite[];
  deletes: number[];
  toHandheld: SyncCounts;
  fromHandheld: SyncCounts;
  /** Items changed differently on both sides, now kept twice. */
  conflicts: number;
  /** Records on the handheld that could not be read; left as they are. */
  unreadable: number;
}

interface DeviceItem {
  record: PdbRecord;
  gone: boolean;
  fields: ReturnType<typeof decodeToDo> | null;
  fp: string | null;
}

function counts(): SyncCounts {
  return {added: 0, changed: 0, deleted: 0};
}

export function planToDoSync(
  desktop: ToDoList,
  device: {records: PdbRecord[]; appInfo: Uint8Array | null},
  newKey: () => string
): ToDoSyncPlan {
  const {categories} = decodeToDoAppInfo(device.appInfo);
  const validCategory = (index: number) => (categories.some((c) => c.index === index) ? index : 0);

  const plan: ToDoSyncPlan = {
    list: {categories, items: []},
    writes: [],
    deletes: [],
    toHandheld: counts(),
    fromHandheld: counts(),
    conflicts: 0,
    unreadable: 0,
  };

  const deviceById = new Map<number, DeviceItem>();
  for (const record of device.records) {
    const gone = record.attributes.deleted || record.attributes.archived;
    let fields = null;
    if (!gone) {
      try {
        fields = decodeToDo(record.data);
      } catch {
        plan.unreadable++;
        continue;
      }
    }
    deviceById.set(record.uniqueId, {
      record,
      gone,
      fields,
      fp: fields ? fingerprint(fields, record.attributes.category, record.attributes.secret) : null,
    });
  }

  const keep = (item: ToDoItem) => plan.list.items.push(item);
  const fromDevice = (base: Pick<ToDoItem, 'key'>, d: DeviceItem): ToDoItem => ({
    key: base.key,
    ...d.fields!,
    deviceId: d.record.uniqueId,
    category: d.record.attributes.category,
    secret: d.record.attributes.secret,
    pending: null,
    synced: d.fp,
  });
  const writeNew = (item: ToDoItem, isNew: boolean) => {
    const category = validCategory(item.category);
    const written: ToDoItem = {...item, category, deviceId: null, pending: null};
    written.synced = itemFingerprint(written);
    plan.writes.push({key: item.key, recordId: 0, category, secret: item.secret, data: encodeToDo(fieldsOf(item))});
    if (isNew) plan.toHandheld.added++;
    else plan.toHandheld.changed++;
    keep(written);
  };
  const writeExisting = (item: ToDoItem, recordId: number) => {
    const category = validCategory(item.category);
    const written: ToDoItem = {...item, category, deviceId: recordId, pending: null};
    written.synced = itemFingerprint(written);
    plan.writes.push({key: item.key, recordId, category, secret: item.secret, data: encodeToDo(fieldsOf(item))});
    plan.toHandheld.changed++;
    keep(written);
  };

  const seen = new Set<number>();
  for (const item of desktop.items) {
    if (item.deviceId === null) {
      // Never been to the handheld.
      if (item.pending !== 'deleted') writeNew(item, true);
      continue;
    }
    const d = deviceById.get(item.deviceId);
    if (d) seen.add(item.deviceId);
    const deviceChanged = !!d && !d.gone && (d.record.attributes.dirty || d.fp !== item.synced);

    switch (item.pending) {
      case null: {
        if (!d) {
          // Deleted on the handheld, and already purged by another sync.
          plan.fromHandheld.deleted++;
        } else if (d.gone) {
          plan.fromHandheld.deleted++;
          plan.deletes.push(d.record.uniqueId);
        } else if (deviceChanged) {
          if (d.fp !== itemFingerprint(item)) plan.fromHandheld.changed++;
          keep(fromDevice(item, d));
        } else {
          keep({...item, pending: null, synced: itemFingerprint(item)});
        }
        break;
      }
      case 'modified':
      case 'new': {
        if (!d || d.gone) {
          // A change beats a deletion: send it back as a new record.
          if (d) plan.deletes.push(d.record.uniqueId);
          writeNew(item, false);
        } else if (deviceChanged && d.fp !== itemFingerprint(item)) {
          // Changed on both sides, differently: keep both.
          plan.conflicts++;
          plan.fromHandheld.changed++;
          keep(fromDevice(item, d));
          writeNew({...item, key: newKey()}, true);
        } else if (deviceChanged) {
          // Both sides made the same change.
          keep(fromDevice(item, d));
        } else {
          writeExisting(item, d.record.uniqueId);
        }
        break;
      }
      case 'deleted': {
        if (!d) break;
        if (d.gone) {
          plan.deletes.push(d.record.uniqueId);
        } else if (deviceChanged) {
          // Changed on the handheld after it was deleted here: keep it.
          plan.conflicts++;
          plan.fromHandheld.changed++;
          keep(fromDevice(item, d));
        } else {
          plan.deletes.push(d.record.uniqueId);
          plan.toHandheld.deleted++;
        }
        break;
      }
    }
  }

  // Records only on the handheld.
  for (const [id, d] of deviceById) {
    if (seen.has(id)) continue;
    if (d.gone) {
      plan.deletes.push(id);
      continue;
    }
    plan.fromHandheld.added++;
    keep(fromDevice({key: newKey()}, d));
  }

  plan.deletes = [...new Set(plan.deletes)];
  return plan;
}

/** Fills in the record ids the handheld gave to new records. */
export function completeToDoSync(list: ToDoList, assigned: Map<string, number>): ToDoList {
  return {
    categories: list.categories,
    items: list.items.map((item) =>
      assigned.has(item.key) ? {...item, deviceId: assigned.get(item.key)!, pending: null} : item
    ),
  };
}

export function categoryName(categories: Category[], index: number): string {
  return categories.find((c) => c.index === index)?.name ?? 'Unfiled';
}
