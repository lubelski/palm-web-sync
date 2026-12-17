/**
 * Reading and writing Palm database files (.pdb record databases and .prc
 * resource databases), using plain Uint8Arrays.
 *
 * Layout, all big-endian:
 *   0  name[32]  32 attributes u16  34 version u16  36 creation u32
 *   40 modification u32  44 lastBackup u32  48 modificationNumber u32
 *   52 appInfoOffset u32  56 sortInfoOffset u32  60 type[4]  64 creator[4]
 *   68 uniqueIdSeed u32  72 nextRecordList u32  76 numRecords u16
 *   78 entries: PDB 8 bytes each (offset u32, attributes u8, uniqueId u24)
 *               PRC 10 bytes each (type[4], id u16, offset u32)
 * Then two pad bytes, the app info block, the sort info block and the data.
 */

import {decodePalmText, encodePalmText} from './palm-text';

export const HEADER_SIZE = 78;
export const DB_ATTR_RESOURCE = 0x0001;
export const DB_ATTR_BACKUP = 0x0008;

/** Seconds between 1904-01-01 (the Palm epoch) and 1970-01-01. */
const PALM_EPOCH_OFFSET = 2082844800;

export interface RecordAttributes {
  deleted: boolean;
  dirty: boolean;
  busy: boolean;
  secret: boolean;
  archived: boolean;
  /** Category index, 0 to 15. Meaningless when deleted or busy. */
  category: number;
}

export interface PdbRecord {
  uniqueId: number;
  attributes: RecordAttributes;
  data: Uint8Array;
}

export interface PrcResource {
  type: string;
  id: number;
  data: Uint8Array;
}

export interface DatabaseHeader {
  name: string;
  attributes: number;
  version: number;
  created: Date;
  modified: Date;
  type: string;
  creator: string;
  isResource: boolean;
}

export interface PdbFile {
  header: DatabaseHeader;
  appInfo: Uint8Array | null;
  records: PdbRecord[];
}

export function emptyAttributes(): RecordAttributes {
  return {deleted: false, dirty: false, busy: false, secret: false, archived: false, category: 0};
}

export function decodeRecordAttributes(byte: number): RecordAttributes {
  const deleted = (byte & 0x80) !== 0;
  const busy = (byte & 0x20) !== 0;
  return {
    deleted,
    dirty: (byte & 0x40) !== 0,
    busy,
    secret: (byte & 0x10) !== 0,
    // The low nibble is the category, except on deleted or busy records,
    // where bit 3 means archived.
    archived: deleted || busy ? (byte & 0x08) !== 0 : false,
    category: deleted || busy ? 0 : byte & 0x0f,
  };
}

export function encodeRecordAttributes(a: RecordAttributes): number {
  let byte = 0;
  if (a.deleted) byte |= 0x80;
  if (a.dirty) byte |= 0x40;
  if (a.busy) byte |= 0x20;
  if (a.secret) byte |= 0x10;
  if (a.deleted || a.busy) {
    if (a.archived) byte |= 0x08;
  } else {
    byte |= a.category & 0x0f;
  }
  return byte;
}

function fourCC(bytes: Uint8Array, at: number): string {
  return String.fromCharCode(...bytes.subarray(at, at + 4));
}

function palmDate(seconds: number): Date {
  // Palm OS stores unsigned seconds since 1904. Some old files used signed
  // seconds since 1970; treat values with the top bit clear as that.
  if (seconds === 0) return new Date(0);
  if ((seconds & 0x80000000) === 0) return new Date(seconds * 1000);
  return new Date((seconds - PALM_EPOCH_OFFSET) * 1000);
}

function toPalmSeconds(date: Date): number {
  return Math.max(0, Math.floor(date.getTime() / 1000) + PALM_EPOCH_OFFSET) >>> 0;
}

/** Reads the 78-byte header. Throws if the bytes are too short to be one. */
export function readHeader(bytes: Uint8Array): DatabaseHeader {
  if (bytes.length < HEADER_SIZE) {
    throw new Error('Not a Palm database: the file is shorter than a database header.');
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const nameEnd = bytes.subarray(0, 32).indexOf(0);
  const name = decodePalmText(bytes.subarray(0, nameEnd === -1 ? 32 : nameEnd));
  const attributes = view.getUint16(32);
  return {
    name,
    attributes,
    version: view.getUint16(34),
    created: palmDate(view.getUint32(36)),
    modified: palmDate(view.getUint32(40)),
    type: fourCC(bytes, 60),
    creator: fourCC(bytes, 64),
    isResource: (attributes & DB_ATTR_RESOURCE) !== 0,
  };
}

/** Checks that a file looks like a Palm database and returns its header. */
export function inspectDatabaseFile(bytes: Uint8Array): DatabaseHeader {
  const header = readHeader(bytes);
  if (!header.name) throw new Error('Not a Palm database: it has no name.');
  if (!/^[\x20-\x7e]{4}$/.test(header.type) || !/^[\x20-\x7e]{4}$/.test(header.creator)) {
    throw new Error('Not a Palm database: its type and creator codes are not text.');
  }
  const numRecords = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint16(76);
  const entrySize = header.isResource ? 10 : 8;
  if (HEADER_SIZE + numRecords * entrySize > bytes.length) {
    throw new Error('Not a Palm database: its record list runs past the end of the file.');
  }
  return header;
}

/** Parses a record database (.pdb). */
export function parsePdb(bytes: Uint8Array): PdbFile {
  const header = readHeader(bytes);
  if (header.isResource) throw new Error(`${header.name} is a resource database, not a record database.`);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const appInfoOffset = view.getUint32(52);
  const sortInfoOffset = view.getUint32(56);
  const numRecords = view.getUint16(76);

  const entries: Array<{offset: number; attributes: RecordAttributes; uniqueId: number}> = [];
  for (let i = 0; i < numRecords; i++) {
    const at = HEADER_SIZE + i * 8;
    entries.push({
      offset: view.getUint32(at),
      attributes: decodeRecordAttributes(bytes[at + 4]),
      uniqueId: (bytes[at + 5] << 16) | (bytes[at + 6] << 8) | bytes[at + 7],
    });
  }
  const firstDataOffset = entries.length ? entries[0].offset : bytes.length;

  let appInfo: Uint8Array | null = null;
  if (appInfoOffset) {
    const end = sortInfoOffset || firstDataOffset;
    appInfo = bytes.slice(appInfoOffset, end);
  }

  const records = entries.map((e, i) => {
    const end = i + 1 < entries.length ? entries[i + 1].offset : bytes.length;
    return {uniqueId: e.uniqueId, attributes: e.attributes, data: bytes.slice(e.offset, Math.max(e.offset, end))};
  });
  return {header, appInfo, records};
}

export interface BuildPdbOptions {
  name: string;
  type: string;
  creator: string;
  version?: number;
  attributes?: number;
  created?: Date;
  modified?: Date;
  appInfo?: Uint8Array | null;
  records: PdbRecord[];
}

/** Writes a record database (.pdb). */
export function buildPdb(opts: BuildPdbOptions): Uint8Array {
  const {records} = opts;
  const appInfo = opts.appInfo ?? null;
  const entriesEnd = HEADER_SIZE + records.length * 8 + 2;
  const appInfoOffset = appInfo ? entriesEnd : 0;
  let dataOffset = entriesEnd + (appInfo ? appInfo.length : 0);
  const total = dataOffset + records.reduce((n, r) => n + r.data.length, 0);

  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);
  out.set(encodePalmText(opts.name).subarray(0, 31), 0);
  view.setUint16(32, (opts.attributes ?? 0) & ~DB_ATTR_RESOURCE);
  view.setUint16(34, opts.version ?? 0);
  view.setUint32(36, toPalmSeconds(opts.created ?? new Date()));
  view.setUint32(40, toPalmSeconds(opts.modified ?? new Date()));
  view.setUint32(52, appInfoOffset);
  out.set(encodePalmText(opts.type.padEnd(4).slice(0, 4)), 60);
  out.set(encodePalmText(opts.creator.padEnd(4).slice(0, 4)), 64);
  const maxId = records.reduce((m, r) => Math.max(m, r.uniqueId), 0);
  view.setUint32(68, maxId + 1);
  view.setUint16(76, records.length);

  records.forEach((r, i) => {
    const at = HEADER_SIZE + i * 8;
    view.setUint32(at, dataOffset);
    out[at + 4] = encodeRecordAttributes(r.attributes);
    out[at + 5] = (r.uniqueId >> 16) & 0xff;
    out[at + 6] = (r.uniqueId >> 8) & 0xff;
    out[at + 7] = r.uniqueId & 0xff;
    out.set(r.data, dataOffset);
    dataOffset += r.data.length;
  });
  if (appInfo) out.set(appInfo, appInfoOffset);
  return out;
}

/** Writes a resource database (.prc). Used by tests and the fake device. */
export function buildPrc(opts: {name: string; type: string; creator: string; resources: PrcResource[]}): Uint8Array {
  const entriesEnd = HEADER_SIZE + opts.resources.length * 10 + 2;
  let dataOffset = entriesEnd;
  const total = dataOffset + opts.resources.reduce((n, r) => n + r.data.length, 0);
  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);
  out.set(encodePalmText(opts.name).subarray(0, 31), 0);
  view.setUint16(32, DB_ATTR_RESOURCE | DB_ATTR_BACKUP);
  out.set(encodePalmText(opts.type), 60);
  out.set(encodePalmText(opts.creator), 64);
  view.setUint16(76, opts.resources.length);
  opts.resources.forEach((r, i) => {
    const at = HEADER_SIZE + i * 10;
    out.set(encodePalmText(r.type), at);
    view.setUint16(at + 4, r.id);
    view.setUint32(at + 6, dataOffset);
    out.set(r.data, dataOffset);
    dataOffset += r.data.length;
  });
  return out;
}

/** The file extension a database is saved with. */
export function databaseExtension(header: Pick<DatabaseHeader, 'isResource' | 'type'>): string {
  if (header.isResource) return header.type === 'pqa ' ? 'pqa' : 'prc';
  return 'pdb';
}

/** A short description of what a database is, for the install queue. */
export function describeDatabaseKind(header: Pick<DatabaseHeader, 'isResource' | 'type'>): string {
  if (header.type === 'appl') return 'Application';
  if (header.type === 'HACK') return 'Hack';
  if (header.type === 'pqa ') return 'Web clipping';
  if (header.type === 'panl') return 'Preferences panel';
  if (header.isResource) return 'Resources';
  return 'Data';
}
