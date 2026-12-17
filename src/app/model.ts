/**
 * The app's state and actions, independent of how any theme draws them.
 * Components read it with useApp() and call its methods.
 */

import {BackupManifest, LogEntry, QueueEntry, backupStamp, dequeue, enqueueFile, listBackups, loadLog, loadProfiles, loadQueue, loadToDo, paths, saveToDo} from '../core/desktop';
import {HandheldConnector} from '../core/sync/device';
import {FULL_SYNC, HotSyncOptions, HotSyncProgress, HotSyncResult, runHotSync} from '../core/sync/hotsync';
import {MirroredStore, RemoteState} from '../core/storage/mirrored-store';
import {DateOnly, ToDoFields} from '../core/todo/codec';
import {ToDoItem, ToDoList, emptyToDoList, fieldsOf, pendingAfterEdit, sortItems, visibleItems} from '../core/todo/model';
import {DriveStore} from '../core/storage/drive-store';
import {GoogleAuth} from '../core/storage/google-auth';

export type ViewId = 'todo' | 'install' | 'backups' | 'log';
export type DisabledViewId = 'calendar' | 'address' | 'memo';
export type ThemeId = 'win98' | 'platinum' | 'plain';
export type ConnectionChoice = 'usb' | 'serial' | 'demo';

export interface Prefs {
  theme: ThemeId;
  backupEachSync: boolean;
}

export type HotSyncPhase = 'ready' | 'waiting' | 'syncing' | 'done';

export interface HotSyncState {
  open: boolean;
  phase: HotSyncPhase;
  mode: 'full' | 'backup';
  connection: ConnectionChoice | null;
  progress: HotSyncProgress | null;
  result: HotSyncResult | null;
  error: string | null;
}

export interface AppState {
  ready: boolean;
  user: string;
  view: ViewId;
  todo: ToDoList;
  selectedKey: string | null;
  categoryFilter: number | 'all';
  showCompleted: boolean;
  queue: QueueEntry[];
  queueError: string | null;
  selectedQueueId: string | null;
  log: LogEntry[];
  backups: BackupManifest[];
  selectedBackup: string | null;
  hotsync: HotSyncState;
  prefsOpen: boolean;
  prefs: Prefs;
  drive: {configured: boolean; state: RemoteState; lastSaved: Date | null; error: string | null};
  /** "Today" for due dates; fixed in the demo so renders are stable. */
  today: DateOnly;
  demo: boolean;
}

export interface ModelDeps {
  store: MirroredStore;
  connectorFor: (choice: ConnectionChoice) => HandheldConnector;
  auth: GoogleAuth | null;
  prefsStorage?: Pick<Storage, 'getItem' | 'setItem'>;
  now?: () => Date;
  demo?: boolean;
  newKey?: () => string;
}

const PREFS_KEY = 'palm-web-sync.prefs';

export function toDateOnly(d: Date): DateOnly {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function defaultKey() {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `k${Date.now()}${Math.random().toString(16).slice(2)}`;
}

export class AppModel {
  state: AppState;
  private listeners = new Set<() => void>();
  private connector: HandheldConnector | null = null;
  readonly now: () => Date;
  readonly newKey: () => string;

  constructor(readonly deps: ModelDeps) {
    this.now = deps.now ?? (() => new Date());
    this.newKey = deps.newKey ?? defaultKey;
    let prefs: Prefs = {theme: 'win98', backupEachSync: true};
    try {
      const saved = deps.prefsStorage?.getItem(PREFS_KEY);
      if (saved) prefs = {...prefs, ...JSON.parse(saved)};
    } catch {
      // Ignore unreadable preferences.
    }
    this.state = {
      ready: false,
      user: '',
      view: 'todo',
      todo: emptyToDoList(),
      selectedKey: null,
      categoryFilter: 'all',
      showCompleted: true,
      queue: [],
      queueError: null,
      selectedQueueId: null,
      log: [],
      backups: [],
      selectedBackup: null,
      hotsync: {open: false, phase: 'ready', mode: 'full', connection: null, progress: null, result: null, error: null},
      prefsOpen: false,
      prefs,
      drive: {configured: !!deps.auth, state: deps.store.state, lastSaved: null, error: null},
      today: toDateOnly(this.now()),
      demo: !!deps.demo,
    };
    deps.store.onChange(() =>
      this.set({drive: {...this.state.drive, state: deps.store.state, lastSaved: deps.store.lastSaved, error: deps.store.lastError}})
    );
  }

  subscribe(fn: () => void) {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  set(patch: Partial<AppState>) {
    this.state = {...this.state, ...patch};
    for (const fn of this.listeners) fn();
  }

  private get store() {
    return this.deps.store;
  }

  async load() {
    const profiles = await loadProfiles(this.store);
    const user = profiles.current;
    const [todo, queue, log, backups] = await Promise.all([
      loadToDo(this.store, user),
      loadQueue(this.store, user),
      loadLog(this.store, user),
      listBackups(this.store, user),
    ]);
    const first = sortItems(visibleItems(todo))[0];
    this.set({ready: true, user, todo, queue, log, backups, selectedKey: this.state.selectedKey ?? first?.key ?? null});
  }

  // Navigation and preferences

  go(view: ViewId) {
    this.set({view});
  }

  setPrefs(patch: Partial<Prefs>) {
    const prefs = {...this.state.prefs, ...patch};
    this.deps.prefsStorage?.setItem(PREFS_KEY, JSON.stringify(prefs));
    this.set({prefs});
  }

  openPrefs(open = true) {
    this.set({prefsOpen: open});
  }

  // To Do

  /** Items in the list as shown: filtered, sorted. */
  shownToDos(): ToDoItem[] {
    const {todo, categoryFilter, showCompleted} = this.state;
    return sortItems(visibleItems(todo)).filter(
      (i) => (categoryFilter === 'all' || i.category === categoryFilter) && (showCompleted || !i.completed)
    );
  }

  selectedToDo(): ToDoItem | null {
    return this.state.todo.items.find((i) => i.key === this.state.selectedKey && i.pending !== 'deleted') ?? null;
  }

  setFilter(categoryFilter: number | 'all') {
    this.set({categoryFilter});
  }

  setShowCompleted(showCompleted: boolean) {
    this.set({showCompleted});
  }

  select(key: string | null) {
    this.set({selectedKey: key});
  }

  private async saveToDos(items: ToDoItem[]) {
    const todo = {...this.state.todo, items};
    this.set({todo});
    await saveToDo(this.store, this.state.user, todo);
  }

  async newToDo(): Promise<string> {
    const {categoryFilter} = this.state;
    const item: ToDoItem = {
      key: this.newKey(),
      description: '',
      note: '',
      priority: 1,
      completed: false,
      due: null,
      category: categoryFilter === 'all' ? 0 : categoryFilter,
      secret: false,
      deviceId: null,
      pending: 'new',
      synced: null,
    };
    this.set({selectedKey: item.key});
    await this.saveToDos([...this.state.todo.items, item]);
    return item.key;
  }

  async updateToDo(key: string, fields: Partial<ToDoFields & {category: number; secret: boolean}>) {
    const items = this.state.todo.items.map((i) => {
      if (i.key !== key) return i;
      const next = {...i, ...fields};
      const unchanged = JSON.stringify([fieldsOf(next), next.category, next.secret]) === JSON.stringify([fieldsOf(i), i.category, i.secret]);
      return unchanged ? i : {...next, pending: pendingAfterEdit(next)};
    });
    await this.saveToDos(items);
  }

  async deleteToDo(key: string) {
    const shown = this.shownToDos();
    const index = shown.findIndex((i) => i.key === key);
    const nextSelection = shown[index + 1]?.key ?? shown[index - 1]?.key ?? null;
    const items = this.state.todo.items
      .map((i) => (i.key === key ? {...i, pending: 'deleted' as const} : i))
      .filter((i) => !(i.key === key && i.deviceId === null));
    this.set({selectedKey: nextSelection});
    await this.saveToDos(items);
  }

  pendingCount(): number {
    return this.state.todo.items.filter((i) => i.pending !== null).length;
  }

  // Install queue

  async addFiles(files: Array<{name: string; bytes: Uint8Array}>) {
    const errors: string[] = [];
    let last: string | null = null;
    for (const f of files) {
      try {
        last = (await enqueueFile(this.store, this.state.user, f.name, f.bytes, this.newKey(), this.now())).id;
      } catch (e) {
        errors.push(`${f.name}: ${(e as Error).message}`);
      }
    }
    this.set({queue: await loadQueue(this.store, this.state.user), queueError: errors.length ? errors.join(' ') : null, selectedQueueId: last ?? this.state.selectedQueueId});
  }

  selectQueued(id: string | null) {
    this.set({selectedQueueId: id});
  }

  async removeQueued(id: string) {
    await dequeue(this.store, this.state.user, id);
    this.set({queue: await loadQueue(this.store, this.state.user), selectedQueueId: null});
  }

  // Backups

  selectBackup(at: string | null) {
    this.set({selectedBackup: at});
  }

  async backupFile(manifest: BackupManifest, file: string): Promise<Uint8Array | null> {
    return this.store.read(`${paths.backupDir(this.state.user, backupStamp(new Date(manifest.at)))}/${file}`);
  }

  // HotSync

  openHotSync(mode: 'full' | 'backup' = 'full') {
    if (this.state.hotsync.phase === 'waiting' || this.state.hotsync.phase === 'syncing') {
      this.set({hotsync: {...this.state.hotsync, open: true}});
      return;
    }
    this.set({hotsync: {open: true, phase: 'ready', mode, connection: null, progress: null, result: null, error: null}});
  }

  async startHotSync(choice: ConnectionChoice) {
    const connector = this.deps.connectorFor(choice);
    this.connector = connector;
    const opts: HotSyncOptions =
      this.state.hotsync.mode === 'backup'
        ? {backup: true, todo: false, install: false}
        : {...FULL_SYNC, backup: this.state.prefs.backupEachSync};
    this.set({hotsync: {...this.state.hotsync, phase: 'waiting', connection: choice, error: null}});
    let result: HotSyncResult | null = null;
    try {
      await connector.run(async (session) => {
        this.set({hotsync: {...this.state.hotsync, phase: 'syncing'}});
        result = await runHotSync(
          session,
          {
            store: this.store,
            newKey: this.newKey,
            now: this.now,
            onProgress: (progress) => this.set({hotsync: {...this.state.hotsync, progress}}),
          },
          opts
        );
      });
      if (!result) {
        // Cancelled before a handheld connected.
        this.set({hotsync: {...this.state.hotsync, phase: 'ready', connection: null}});
        return;
      }
      const r = result as HotSyncResult;
      this.set({hotsync: {...this.state.hotsync, phase: 'done', result: r}});
      await this.switchUser(r.user);
    } catch (e) {
      const message = (e as Error).message || String(e);
      const cancelled = /No device selected|requestDevice|requestPort|cancel/i.test(message) && !result;
      this.set({hotsync: {...this.state.hotsync, phase: cancelled ? 'ready' : 'done', connection: null, error: cancelled ? null : message}});
    } finally {
      this.connector = null;
    }
  }

  async cancelHotSync() {
    await this.connector?.cancel();
  }

  closeHotSync() {
    const {phase} = this.state.hotsync;
    if (phase === 'waiting') void this.cancelHotSync();
    this.set({hotsync: {...this.state.hotsync, open: false}});
  }

  private async switchUser(user: string) {
    this.set({user, selectedKey: this.state.user === user ? this.state.selectedKey : null});
    await this.load();
  }

  // Google Drive

  async signIn() {
    const auth = this.deps.auth;
    if (!auth) return;
    try {
      await auth.signIn();
      await this.store.attach(new DriveStore(auth.currentToken));
      await this.load();
    } catch (e) {
      this.set({drive: {...this.state.drive, error: (e as Error).message}});
    }
  }

  async signOut() {
    this.deps.auth?.signOut();
    await this.store.attach(null);
  }
}
