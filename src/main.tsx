import {render} from 'preact';
import {AppContext} from './app/context';
import {createDemo} from './app/demo';
import {AppModel, ConnectionChoice, ThemeId, ViewId} from './app/model';
import {FakeConnector} from './core/sync/fake-handheld';
import {PalmSyncConnector} from './core/sync/palm-sync-session';
import {IndexedDbStore} from './core/storage/indexeddb-store';
import {MirroredStore} from './core/storage/mirrored-store';
import {GoogleAuth, googleClientId} from './core/storage/google-auth';
import {App} from './ui/App';
import './ui/styles/base.css';
import './ui/themes/win98/style.css';
import './ui/themes/platinum/style.css';
import './ui/themes/plain/style.css';

async function start() {
  const params = new URLSearchParams(location.search);
  const demo = params.has('demo');
  const clientId = googleClientId();
  const auth = clientId && !demo ? new GoogleAuth(clientId) : null;

  let model: AppModel;
  if (demo) {
    const d = await createDemo();
    const memoryPrefs = new Map<string, string>();
    model = new AppModel({
      store: new MirroredStore(d.store),
      auth,
      demo: true,
      now: d.now,
      newKey: d.newKey,
      prefsStorage: {getItem: (k) => memoryPrefs.get(k) ?? null, setItem: (k, v) => void memoryPrefs.set(k, v)},
      connectorFor: (choice: ConnectionChoice) => (choice === 'demo' ? new FakeConnector(d.handheld) : new PalmSyncConnector(choice)),
    });
  } else {
    model = new AppModel({
      store: new MirroredStore(new IndexedDbStore()),
      auth,
      prefsStorage: localStorage,
      // The demo handheld is offered only in demo mode.
      connectorFor: (choice: ConnectionChoice) => new PalmSyncConnector(choice === 'serial' ? 'serial' : 'usb'),
    });
    void auth?.prepare().catch(() => {});
  }

  await model.load();
  applyUrlState(model, params);
  render(
    <AppContext.Provider value={model}>
      <App />
    </AppContext.Provider>,
    document.getElementById('app')!
  );
}

/** Lets a URL open a theme, view or window directly. Used by the renders. */
function applyUrlState(model: AppModel, params: URLSearchParams) {
  const theme = params.get('theme');
  if (theme === 'win98' || theme === 'platinum' || theme === 'plain') model.setPrefs({theme: theme as ThemeId});
  const view = params.get('view');
  if (view === 'todo' || view === 'install' || view === 'backups' || view === 'log') model.go(view as ViewId);
  if (params.get('select') === 'second') model.select(model.shownToDos()[1]?.key ?? null);
  if (params.has('prefs')) model.openPrefs();
  const hotsync = params.get('hotsync');
  if (hotsync) {
    model.openHotSync();
    if (hotsync === 'syncing') {
      model.set({
        hotsync: {
          ...model.state.hotsync,
          phase: 'syncing',
          progress: {activity: 'Backing up handheld databases', item: 'MemoDB', done: 10, total: 24, next: 'Then: sync To Do, install 3 files'},
        },
      });
    }
    if (hotsync === 'done') {
      model.set({
        hotsync: {
          ...model.state.hotsync,
          phase: 'done',
          result: {user: model.state.user, ok: true, backedUp: 22, installed: 3, todo: null, lines: [], summary: '22 databases backed up · 3 To Do changes · 3 files installed'},
        },
      });
    }
  }
}

void start();
