import {describe, expect, it} from 'vitest';
import {buildPdb, buildPrc, decodeRecordAttributes, emptyAttributes, encodeRecordAttributes, inspectDatabaseFile, parsePdb} from '../pdb';

describe('record attributes', () => {
  it('keeps the category on live records', () => {
    const a = {...emptyAttributes(), dirty: true, secret: true, category: 7};
    expect(decodeRecordAttributes(encodeRecordAttributes(a))).toEqual(a);
  });

  it('reads bit 3 as archived on deleted records', () => {
    expect(decodeRecordAttributes(0x80 | 0x08)).toMatchObject({deleted: true, archived: true, category: 0});
    expect(decodeRecordAttributes(0x08)).toMatchObject({archived: false, category: 8});
  });
});

describe('pdb files', () => {
  it('round-trips header, app info and records', () => {
    const records = [
      {uniqueId: 0x123456, attributes: {...emptyAttributes(), category: 2}, data: Uint8Array.from([1, 2, 3])},
      {uniqueId: 7, attributes: {...emptyAttributes(), deleted: true}, data: new Uint8Array()},
      {uniqueId: 8, attributes: {...emptyAttributes(), dirty: true}, data: Uint8Array.from([9])},
    ];
    const bytes = buildPdb({name: 'ToDoDB', type: 'DATA', creator: 'todo', appInfo: Uint8Array.from([4, 5]), records});
    const file = parsePdb(bytes);
    expect(file.header).toMatchObject({name: 'ToDoDB', type: 'DATA', creator: 'todo', isResource: false});
    expect(file.appInfo).toEqual(Uint8Array.from([4, 5]));
    expect(file.records).toEqual(records);
  });

  it('recognises a resource database', () => {
    const bytes = buildPrc({name: 'Launcher X', type: 'appl', creator: 'LchX', resources: [{type: 'code', id: 1, data: new Uint8Array(10)}]});
    expect(inspectDatabaseFile(bytes)).toMatchObject({name: 'Launcher X', type: 'appl', isResource: true});
  });

  it('rejects files that are not Palm databases', () => {
    expect(() => inspectDatabaseFile(new TextEncoder().encode('hello'))).toThrow(/shorter/);
    expect(() => inspectDatabaseFile(new Uint8Array(200))).toThrow(/no name/);
  });
});
