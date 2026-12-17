import {describe, expect, it} from 'vitest';
import {
  decodeDueDate,
  decodeToDo,
  decodeToDoAppInfo,
  defaultCategories,
  encodeDueDate,
  encodeToDo,
  encodeToDoAppInfo,
} from '../todo/codec';
import {decodePalmText, encodePalmText} from '../palm-text';

describe('To Do record codec', () => {
  it('decodes a record laid out by hand', () => {
    // 2026-12-18: (122 << 9) | (12 << 5) | 18
    const packed = (122 << 9) | (12 << 5) | 18;
    const bytes = Uint8Array.from([packed >> 8, packed & 0xff, 0x80 | 2, ...encodePalmText('Call the dentist'), 0, ...encodePalmText('Ask about Friday'), 0]);
    expect(decodeToDo(bytes)).toEqual({
      due: '2026-12-18',
      priority: 2,
      completed: true,
      description: 'Call the dentist',
      note: 'Ask about Friday',
    });
  });

  it('round-trips every field', () => {
    const fields = {due: '2004-02-29', priority: 5, completed: false, description: 'Renew library books', note: 'Line one\nLine two'};
    expect(decodeToDo(encodeToDo(fields))).toEqual(fields);
  });

  it('writes 0xFFFF for no due date', () => {
    const bytes = encodeToDo({due: null, priority: 1, completed: false, description: 'x', note: ''});
    expect([bytes[0], bytes[1]]).toEqual([0xff, 0xff]);
    expect(decodeToDo(bytes).due).toBeNull();
  });

  it('clamps priority to 1 through 5', () => {
    expect(decodeToDo(encodeToDo({due: null, priority: 9, completed: false, description: '', note: ''})).priority).toBe(5);
    expect(decodeToDo(encodeToDo({due: null, priority: 0, completed: false, description: '', note: ''})).priority).toBe(1);
  });

  it('tolerates a record with no note terminator', () => {
    const bytes = Uint8Array.from([0xff, 0xff, 1, ...encodePalmText('Buy AA batteries')]);
    expect(decodeToDo(bytes)).toMatchObject({description: 'Buy AA batteries', note: ''});
  });

  it('rejects a record too short to hold the fixed fields', () => {
    expect(() => decodeToDo(Uint8Array.from([0xff]))).toThrow();
  });

  it('packs dates at the edges of the range', () => {
    expect(decodeDueDate(encodeDueDate('1904-01-01'))).toBe('1904-01-01');
    expect(decodeDueDate(encodeDueDate('2031-12-31'))).toBe('2031-12-31');
    expect(encodeDueDate('1903-12-31')).toBe(0xffff);
    expect(encodeDueDate('not a date')).toBe(0xffff);
  });
});

describe('Palm text', () => {
  it('maps Windows-1252 punctuation both ways', () => {
    const text = 'Sample’s “list” – €5 café';
    expect(decodePalmText(encodePalmText(text))).toBe(text);
  });

  it('writes characters it cannot hold as ?', () => {
    expect(decodePalmText(encodePalmText('日本'))).toBe('??');
  });
});

describe('To Do app info', () => {
  it('round-trips categories, skipping empty slots', () => {
    const categories = [...defaultCategories(), {index: 5, name: 'Errands', id: 17}];
    const decoded = decodeToDoAppInfo(encodeToDoAppInfo({categories, sortByPriority: false}));
    expect(decoded.categories).toEqual(categories);
    expect(decoded.sortByPriority).toBe(false);
  });

  it('falls back to the default categories when the block is missing', () => {
    expect(decodeToDoAppInfo(null).categories.map((c) => c.name)).toEqual(['Unfiled', 'Business', 'Personal']);
  });
});
