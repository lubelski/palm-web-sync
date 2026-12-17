import {Category, ToDoFields, defaultCategories, encodeToDo} from './codec';

/** What changed on this computer since the last HotSync. */
export type PendingChange = 'new' | 'modified' | 'deleted' | null;

/** A To Do item as this app keeps it. */
export interface ToDoItem extends ToDoFields {
  /** Stable id on this computer. */
  key: string;
  /** Record id on the handheld, once the item has been there. */
  deviceId: number | null;
  /** Category index, 0 to 15. */
  category: number;
  /** Marked private. */
  secret: boolean;
  pending: PendingChange;
  /**
   * Fingerprint of the item as both sides last agreed, at the end of the last
   * HotSync. A handheld record that no longer matches it changed on the
   * handheld, even if another computer has since cleared its dirty flag.
   */
  synced: string | null;
}

export interface ToDoList {
  categories: Category[];
  items: ToDoItem[];
}

export function emptyToDoList(): ToDoList {
  return {categories: defaultCategories(), items: []};
}

function hex(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += b.toString(16).padStart(2, '0');
  return s;
}

export function fingerprint(fields: ToDoFields, category: number, secret: boolean): string {
  return `${hex(encodeToDo(fields))}:${category}:${secret ? 1 : 0}`;
}

export function itemFingerprint(item: ToDoItem): string {
  return fingerprint(item, item.category, item.secret);
}

export function fieldsOf(item: ToDoFields): ToDoFields {
  return {
    description: item.description,
    note: item.note,
    priority: item.priority,
    completed: item.completed,
    due: item.due,
  };
}

/** The pending state after an edit on this computer. */
export function pendingAfterEdit(item: ToDoItem): PendingChange {
  return item.deviceId === null ? 'new' : 'modified';
}

/** Items the list shows: everything not deleted here. */
export function visibleItems(list: ToDoList): ToDoItem[] {
  return list.items.filter((i) => i.pending !== 'deleted');
}

/** Sorts the way the handheld does when sorting by priority, then due date. */
export function sortItems(items: ToDoItem[]): ToDoItem[] {
  return [...items].sort((a, b) => {
    if (a.completed !== b.completed) return a.completed ? 1 : -1;
    if (a.priority !== b.priority) return a.priority - b.priority;
    const ad = a.due ?? '9999-99-99';
    const bd = b.due ?? '9999-99-99';
    if (ad !== bd) return ad < bd ? -1 : 1;
    return a.description.localeCompare(b.description);
  });
}
