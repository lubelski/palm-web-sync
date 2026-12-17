// Hand-written types for the part of palm-sync that palm-web-sync uses.
// palm-sync's own sources are the reference: src/sync-servers, src/sync-utils
// and src/protocols/dlp-commands.ts at the commit in SOURCE.txt.

import type {Buffer} from 'buffer';

export interface DlpRequestLike<R = unknown> {
  readonly __response?: R;
}

export interface ExecuteOptions {
  ignoreErrorCode?: number;
}

export interface DlpUserInfo {
  userId: number;
  viewerId: number;
  lastSyncPc: number;
  succSyncDate: Date;
  lastSyncDate: Date;
  userName: string;
}

export interface DlpSysInfo {
  romSWVersion: number;
  locale: number;
  prodId: Buffer;
  dlpVer: {major: number; minor: number};
}

export interface DlpConnection {
  userInfo: DlpUserInfo;
  sysInfo: DlpSysInfo;
  execute<R = any>(request: DlpRequestLike<R>, opts?: ExecuteOptions): Promise<R>;
}

export type SyncFn = (connection: DlpConnection) => Promise<void>;

export interface SyncServer {
  start(): Promise<void>;
  stop(): Promise<void>;
  on(event: 'connect' | 'disconnect', listener: (connection: unknown) => void): this;
  once(event: 'connect' | 'disconnect', listener: (connection: unknown) => void): this;
}

export type SyncServerSpec =
  | {type: 'usb'}
  | {type: 'webSerial'; maxBaudRate?: number};

export function createSyncServer(
  connection: string | SyncServerSpec,
  syncFn: SyncFn,
  opts?: Record<string, unknown>
): SyncServer;

export interface DlpDBInfo {
  name: string;
  type: string;
  creator: string;
  version: number;
  modNum: number;
  dbFlags: {resDB: boolean; readOnly: boolean; backup: boolean; [k: string]: boolean};
  miscFlags: {ramBased: boolean; [k: string]: boolean};
}

export function readDbList(
  connection: DlpConnection,
  storageTypes: {rom: boolean; ram: boolean},
  opts?: {cardNo?: number}
): Promise<DlpDBInfo[]>;

export interface SerializableRawDb {
  serialize(): Buffer;
}

export function readRawDb(
  connection: DlpConnection,
  name: string,
  opts?: {cardNo?: number; dbInfo?: DlpDBInfo; includeDeletedAndArchivedRecords?: boolean}
): Promise<SerializableRawDb>;

export function writeDb(
  connection: DlpConnection,
  db: SerializableRawDb,
  opts?: {cardNo?: number; overwrite?: boolean}
): Promise<void>;

interface RequestClass<F, R = any> {
  with(fields: F): DlpRequestLike<R>;
}

export interface DlpRecordAttrsFields {
  delete?: boolean;
  dirty?: boolean;
  busy?: boolean;
  secret?: boolean;
  archive?: boolean;
}

export const DlpRecordAttrs: {with(fields: DlpRecordAttrsFields): unknown};
export const DlpOpenDBMode: {
  with(fields: {read?: boolean; write?: boolean; exclusive?: boolean; secret?: boolean}): unknown;
};

export const DlpOpenConduitReqType: RequestClass<void>;
export const DlpOpenDBReqType: RequestClass<{cardNo: number; name: string; mode: unknown}, {dbId: number}>;
export const DlpCloseDBReqType: RequestClass<{dbId: number}>;
export const DlpWriteRecordReqType: RequestClass<
  {dbId: number; recordId: number; attributes: unknown; category: number; data: Buffer},
  {recordId: number}
>;
export const DlpDeleteRecordReqType: RequestClass<{dbId: number; recordId: number}>;
export const DlpCleanUpDatabaseReqType: RequestClass<{dbId: number}>;
export const DlpResetSyncFlagsReqType: RequestClass<{dbId: number}>;
export const DlpAddSyncLogEntryReqType: RequestClass<{text: string}>;
