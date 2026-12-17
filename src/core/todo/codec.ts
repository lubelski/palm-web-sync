/**
 * The built-in To Do application's database, ToDoDB (type DATA, creator todo).
 *
 * A record is:
 *   u16 due date, 0xFFFF for none: bits 15-9 years since 1904, 8-5 month, 4-0 day
 *   u8  priority in bits 6-0, completed in bit 7
 *   description, NUL-terminated
 *   note, NUL-terminated
 *
 * The app info block is the standard category block followed by two To Do
 * fields:
 *   u16 renamed-category bits, 16 x char[16] names, 16 x u8 ids,
 *   u8 last unique id, u8 pad, u16 dirty flag, u8 sort by priority, u8 pad
 */

import {decodePalmText, encodePalmText} from '../palm-text';

export const TODO_DB_NAME = 'ToDoDB';
export const TODO_DB_TYPE = 'DATA';
export const TODO_DB_CREATOR = 'todo';

/** A calendar date with no time or zone, written YYYY-MM-DD. */
export type DateOnly = string;

export interface ToDoFields {
  description: string;
  note: string;
  /** 1 (highest) to 5. */
  priority: number;
  completed: boolean;
  due: DateOnly | null;
}

export interface Category {
  /** Position 0 to 15; records store this index. */
  index: number;
  name: string;
  id: number;
}

const NO_DATE = 0xffff;
const CATEGORY_COUNT = 16;
const CATEGORY_NAME_LENGTH = 16;
const CATEGORY_BLOCK_SIZE = 2 + CATEGORY_COUNT * CATEGORY_NAME_LENGTH + CATEGORY_COUNT + 2;

export function clampPriority(p: number): number {
  if (!Number.isFinite(p)) return 1;
  return Math.min(5, Math.max(1, Math.round(p)));
}

function readCString(bytes: Uint8Array, start: number): {text: string; next: number} {
  let end = bytes.indexOf(0, start);
  if (end === -1) end = bytes.length;
  return {text: decodePalmText(bytes.subarray(start, end)), next: end + 1};
}

export function decodeDueDate(packed: number): DateOnly | null {
  if (packed === NO_DATE) return null;
  const year = 1904 + (packed >> 9);
  const month = (packed >> 5) & 0x0f;
  const day = packed & 0x1f;
  if (month < 1 || month > 12 || day < 1) return null;
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function encodeDueDate(date: DateOnly | null): number {
  if (!date) return NO_DATE;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) return NO_DATE;
  const year = Number(m[1]) - 1904;
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (year < 0 || year > 127 || month < 1 || month > 12 || day < 1 || day > 31) return NO_DATE;
  return (year << 9) | (month << 5) | day;
}

export function decodeToDo(data: Uint8Array): ToDoFields {
  if (data.length < 3) throw new Error('A To Do record is at least three bytes long.');
  const packed = (data[0] << 8) | data[1];
  const priorityByte = data[2];
  const description = readCString(data, 3);
  const note = description.next <= data.length ? readCString(data, description.next) : {text: ''};
  return {
    due: decodeDueDate(packed),
    priority: priorityByte & 0x7f,
    completed: (priorityByte & 0x80) !== 0,
    description: description.text,
    note: note.text,
  };
}

export function encodeToDo(fields: ToDoFields): Uint8Array {
  const description = encodePalmText(fields.description);
  const note = encodePalmText(fields.note);
  const out = new Uint8Array(3 + description.length + 1 + note.length + 1);
  const packed = encodeDueDate(fields.due);
  out[0] = packed >> 8;
  out[1] = packed & 0xff;
  out[2] = (clampPriority(fields.priority) & 0x7f) | (fields.completed ? 0x80 : 0);
  out.set(description, 3);
  out.set(note, 3 + description.length + 1);
  return out;
}

export interface ToDoAppInfo {
  categories: Category[];
  sortByPriority: boolean;
}

/** Reads the categories from a ToDoDB app info block. Empty names are left out. */
export function decodeToDoAppInfo(appInfo: Uint8Array | null): ToDoAppInfo {
  if (!appInfo || appInfo.length < CATEGORY_BLOCK_SIZE) {
    return {categories: defaultCategories(), sortByPriority: true};
  }
  const categories: Category[] = [];
  for (let i = 0; i < CATEGORY_COUNT; i++) {
    const start = 2 + i * CATEGORY_NAME_LENGTH;
    const name = readCString(appInfo.subarray(start, start + CATEGORY_NAME_LENGTH), 0).text;
    const id = appInfo[2 + CATEGORY_COUNT * CATEGORY_NAME_LENGTH + i];
    if (name) categories.push({index: i, name, id});
  }
  const sortByPriority = appInfo.length > CATEGORY_BLOCK_SIZE + 2 ? appInfo[CATEGORY_BLOCK_SIZE + 2] !== 0 : true;
  return {categories, sortByPriority};
}

export function encodeToDoAppInfo(info: ToDoAppInfo): Uint8Array {
  const out = new Uint8Array(CATEGORY_BLOCK_SIZE + 4);
  let lastId = 0;
  for (const c of info.categories) {
    if (c.index < 0 || c.index >= CATEGORY_COUNT) continue;
    out.set(encodePalmText(c.name).subarray(0, CATEGORY_NAME_LENGTH - 1), 2 + c.index * CATEGORY_NAME_LENGTH);
    out[2 + CATEGORY_COUNT * CATEGORY_NAME_LENGTH + c.index] = c.id;
    lastId = Math.max(lastId, c.id);
  }
  out[2 + CATEGORY_COUNT * CATEGORY_NAME_LENGTH + CATEGORY_COUNT] = lastId;
  out[CATEGORY_BLOCK_SIZE + 2] = info.sortByPriority ? 1 : 0;
  return out;
}

/** The categories a new handheld's To Do list starts with. */
export function defaultCategories(): Category[] {
  return [
    {index: 0, name: 'Unfiled', id: 0},
    {index: 1, name: 'Business', id: 1},
    {index: 2, name: 'Personal', id: 2},
  ];
}
