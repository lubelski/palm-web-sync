/**
 * What a HotSync needs from a connected handheld. The real implementation
 * (palm-sync-session.ts) speaks DLP through palm-sync; the fake one
 * (fake-handheld.ts) keeps databases in memory for tests, demos and renders.
 */

export interface HandheldInfo {
  userName: string;
  /** Readable OS version, such as "4.1". */
  osVersion: string;
  /** When the handheld last completed a HotSync with any computer. */
  lastSync: Date | null;
}

export interface DatabaseSummary {
  name: string;
  type: string;
  creator: string;
  isResource: boolean;
  /** Set on databases the user asked to back up, and most user data. */
  backupFlag: boolean;
}

export interface RecordWrite {
  /** Existing record id, or 0 to create one. */
  recordId: number;
  category: number;
  secret: boolean;
  data: Uint8Array;
}

export interface HandheldSession {
  readonly info: HandheldInfo;
  /** Databases in RAM, the ones a backup keeps. */
  listDatabases(): Promise<DatabaseSummary[]>;
  /**
   * Reads a whole database as a .pdb or .prc file, including records marked
   * deleted or archived, with their flags.
   */
  readDatabaseFile(name: string): Promise<Uint8Array>;
  /** Installs a .pdb or .prc file, replacing a database of the same name. */
  installDatabaseFile(bytes: Uint8Array): Promise<void>;
  /**
   * Applies record changes to a record database, then purges deleted records
   * and clears the dirty flags. Returns the ids of new records, in the order
   * of the writes with recordId 0.
   */
  applyRecordChanges(dbName: string, writes: RecordWrite[], deletes: number[]): Promise<number[]>;
  /** Adds a line to the log the handheld shows in its HotSync app. */
  addSyncLogEntry(text: string): Promise<void>;
}

/** Starts listening for a HotSync and runs `fn` once a handheld connects. */
export interface HandheldConnector {
  readonly label: string;
  /** Resolves after the handheld disconnects. Rejects if the connection fails. */
  run(fn: (session: HandheldSession) => Promise<void>): Promise<void>;
  /** Stops waiting. A sync in progress finishes its current step first. */
  cancel(): Promise<void>;
}
