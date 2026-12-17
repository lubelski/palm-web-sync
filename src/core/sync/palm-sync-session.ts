/**
 * The real handheld, through palm-sync over WebUSB or Web Serial.
 *
 * palm-sync is loaded on demand, since it is large and only needed for a
 * HotSync. Call preloadPalmSync() early (when the HotSync window opens) so the
 * browser's device picker opens straight from the button click.
 *
 * Not tested against hardware yet. See the README for what is left to try.
 */

import {Buffer} from 'buffer';
import type * as PalmSync from 'palm-sync';
import {DatabaseSummary, HandheldConnector, HandheldInfo, HandheldSession, RecordWrite} from './device';

type PalmSyncModule = typeof PalmSync;
/** DlpRespErrorCode.NOT_FOUND */
const DLP_NOT_FOUND = 5;
let loading: Promise<PalmSyncModule> | null = null;

export function preloadPalmSync(): Promise<PalmSyncModule> {
  if (!loading) {
    loading = import('palm-sync').then((m) => ((m as {default?: PalmSyncModule}).default ?? m) as PalmSyncModule);
  }
  return loading;
}

export type ConnectionKind = 'usb' | 'serial';

export function connectionSupport(): Record<ConnectionKind, boolean> {
  const nav = typeof navigator === 'undefined' ? ({} as Navigator) : navigator;
  return {usb: 'usb' in nav, serial: 'serial' in nav};
}

function osVersion(romSWVersion: number): string {
  // 0xMMmmfsbb: major, minor, fix, stage, build.
  const major = (romSWVersion >>> 24) & 0xff;
  const minor = (romSWVersion >>> 20) & 0x0f;
  const fix = (romSWVersion >>> 16) & 0x0f;
  return fix ? `${major}.${minor}.${fix}` : `${major}.${minor}`;
}

class PalmSyncSession implements HandheldSession {
  readonly info: HandheldInfo;
  private dbInfo = new Map<string, PalmSync.DlpDBInfo>();

  constructor(
    private readonly ps: PalmSyncModule,
    private readonly conn: PalmSync.DlpConnection
  ) {
    const lastSync = conn.userInfo.succSyncDate;
    this.info = {
      userName: conn.userInfo.userName,
      osVersion: osVersion(conn.sysInfo.romSWVersion),
      lastSync: lastSync && lastSync.getFullYear() > 1904 ? lastSync : null,
    };
  }

  async listDatabases(): Promise<DatabaseSummary[]> {
    const list = await this.ps.readDbList(this.conn, {ram: true, rom: false});
    for (const db of list) this.dbInfo.set(db.name, db);
    return list.map((db) => ({
      name: db.name,
      type: db.type,
      creator: db.creator,
      isResource: db.dbFlags.resDB,
      backupFlag: db.dbFlags.backup,
    }));
  }

  async readDatabaseFile(name: string): Promise<Uint8Array> {
    const raw = await this.ps.readRawDb(this.conn, name, {
      dbInfo: this.dbInfo.get(name),
      includeDeletedAndArchivedRecords: true,
    });
    return new Uint8Array(raw.serialize());
  }

  async installDatabaseFile(bytes: Uint8Array): Promise<void> {
    const buffer = Buffer.from(bytes);
    await this.ps.writeDb(this.conn, {serialize: () => buffer}, {overwrite: true});
  }

  async applyRecordChanges(dbName: string, writes: RecordWrite[], deletes: number[]): Promise<number[]> {
    const ps = this.ps;
    await this.conn.execute(ps.DlpOpenConduitReqType.with(undefined as void));
    const {dbId} = await this.conn.execute(
      ps.DlpOpenDBReqType.with({cardNo: 0, name: dbName, mode: ps.DlpOpenDBMode.with({read: true, write: true, secret: true})})
    );
    const created: number[] = [];
    try {
      for (const w of writes) {
        const resp = await this.conn.execute(
          ps.DlpWriteRecordReqType.with({
            dbId,
            recordId: w.recordId,
            attributes: ps.DlpRecordAttrs.with({secret: w.secret}),
            category: w.category,
            data: Buffer.from(w.data),
          })
        );
        if (!w.recordId) created.push(resp.recordId);
      }
      for (const recordId of deletes) {
        // Not found is fine: the record may already be gone.
        await this.conn.execute(ps.DlpDeleteRecordReqType.with({dbId, recordId}), {ignoreErrorCode: DLP_NOT_FOUND});
      }
      await this.conn.execute(ps.DlpCleanUpDatabaseReqType.with({dbId}));
      await this.conn.execute(ps.DlpResetSyncFlagsReqType.with({dbId}));
    } finally {
      await this.conn.execute(ps.DlpCloseDBReqType.with({dbId}));
    }
    return created;
  }

  async addSyncLogEntry(text: string): Promise<void> {
    await this.conn.execute(this.ps.DlpAddSyncLogEntryReqType.with({text: text + '\n'}));
  }
}

/** Waits for a HotSync over USB or a serial port, then runs the sync. */
export class PalmSyncConnector implements HandheldConnector {
  private server: PalmSync.SyncServer | null = null;
  private stopWaiting: (() => void) | null = null;
  readonly label: string;

  constructor(private readonly kind: ConnectionKind) {
    this.label = kind === 'usb' ? 'USB' : 'Serial port';
  }

  async run(fn: (session: HandheldSession) => Promise<void>): Promise<void> {
    const ps = await preloadPalmSync();
    let failure: unknown = null;
    const server = ps.createSyncServer(
      this.kind === 'usb' ? {type: 'usb'} : {type: 'webSerial'},
      async (conn) => {
        try {
          await fn(new PalmSyncSession(ps, conn));
        } catch (e) {
          failure = e;
          throw e;
        }
      }
    );
    this.server = server;
    // start() opens the browser's device picker, so it must run while the
    // click that started the HotSync still counts as a user gesture.
    await server.start();
    try {
      await new Promise<void>((resolve) => {
        this.stopWaiting = resolve;
        server.once('disconnect', () => resolve());
      });
    } finally {
      this.stopWaiting = null;
      await server.stop().catch(() => {});
      this.server = null;
    }
    if (failure) throw failure;
  }

  async cancel(): Promise<void> {
    this.stopWaiting?.();
    await this.server?.stop();
    this.server = null;
  }
}
