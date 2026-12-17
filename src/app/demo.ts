/**
 * Demo mode (?demo in the URL): sample data in memory and a simulated
 * handheld, for trying the app without hardware and for the renders in
 * docs/renders. Nothing is saved.
 */

import {enqueueFile, loadToDo, saveToDo} from '../core/desktop';
import {buildPdb, buildPrc, emptyAttributes} from '../core/pdb';
import {FakeHandheld} from '../core/sync/fake-handheld';
import {runHotSync} from '../core/sync/hotsync';
import {MemoryStore} from '../core/storage/store';
import {defaultCategories} from '../core/todo/codec';
import {ToDoItem} from '../core/todo/model';

export const DEMO_NOW = new Date(2026, 11, 16, 13, 28);
const DEMO_FIRST_SYNC = new Date(2026, 11, 16, 9, 41);

const CATEGORIES = [...defaultCategories(), {index: 3, name: 'Errands', id: 3}];
const OTHER_DATABASES: Array<[string, string, string, number, boolean?]> = [
  ['AddressDB', 'DATA', 'addr', 5200],
  ['DatebookDB', 'DATA', 'date', 8900],
  ['MemoDB', 'DATA', 'memo', 4100],
  ['MailDB', 'DATA', 'mail', 600],
  ['ExpenseDB', 'DATA', 'exps', 900],
  ['Saved Preferences', 'sprf', 'psys', 2100],
  ['Unsaved Preferences', 'pref', 'psys', 700],
  ['NetworkDB', 'DATA', 'netw', 300],
  ['Graffiti ShortCuts', 'macr', 'graf', 400],
  ['Sample Launcher', 'appl', 'SmLa', 47000, true],
  ['Clock Hack', 'HACK', 'ClkH', 8000, true],
  ['Big Fonts', 'Font', 'BgFn', 35000],
  ['Trip Planner', 'appl', 'TrPl', 61000, true],
  ['TripPlannerDB', 'DATA', 'TrPl', 12000],
];

function key(n: number) {
  return `demo-${n}`;
}

export async function createDemo(): Promise<{store: MemoryStore; handheld: FakeHandheld; now: () => Date; newKey: () => string}> {
  let n = 0;
  const newKey = () => key(++n);
  const handheld = new FakeHandheld({userName: 'Sample User', osVersion: '4.1', lastSync: DEMO_FIRST_SYNC});
  handheld.seedToDos(
    [
      {description: 'Renew library books', priority: 1, due: '2026-12-18', category: 2},
      {description: 'Call the dentist', priority: 2, due: '2026-12-19', category: 2},
      {description: 'Pick up dry cleaning', priority: 3, due: '2026-12-20', category: 3},
      {description: 'Buy AA batteries', priority: 3, category: 3},
      {description: 'Plan weekend hike', priority: 3, category: 2},
      {description: 'Pay electric bill', priority: 2, due: '2026-12-14', category: 2, completed: true},
      {description: 'Return library DVD', priority: 5, due: '2026-12-12', category: 3, completed: true},
    ],
    CATEGORIES
  );
  for (const [name, type, creator, size, resource] of OTHER_DATABASES) handheld.seedDatabase(name, type, creator, size, resource);

  const store = new MemoryStore();
  await runHotSync(handheld, {store, newKey, now: () => DEMO_FIRST_SYNC});

  // Edits made on the computer since that HotSync.
  const list = await loadToDo(store, 'Sample User');
  const edit = (description: string, patch: Partial<ToDoItem>) =>
    list.items.map((i) => (i.description === description ? {...i, ...patch, pending: 'modified' as const} : i));
  list.items = edit('Renew library books', {due: '2026-12-16'});
  list.items = edit('Plan weekend hike', {priority: 4});
  list.items.push({
    key: newKey(),
    description: 'Send draft to Sample Coworker',
    note: 'Attach the Q4 numbers.',
    priority: 1,
    completed: false,
    due: '2026-12-18',
    category: 1,
    secret: false,
    deviceId: null,
    pending: 'new',
    synced: null,
  });
  await saveToDo(store, 'Sample User', list);

  const queued: Array<[string, Uint8Array]> = [
    ['SampleLauncher-1.2.prc', buildPrc({name: 'Sample Launcher', type: 'appl', creator: 'SmLa', resources: [{type: 'code', id: 1, data: new Uint8Array(474000)}]})],
    ['ClockHack.prc', buildPrc({name: 'Clock Hack', type: 'HACK', creator: 'ClkH', resources: [{type: 'code', id: 1000, data: new Uint8Array(8100)}]})],
    ['BigFonts.pdb', buildPdb({name: 'Big Fonts', type: 'Font', creator: 'BgFn', records: [{uniqueId: 1, attributes: emptyAttributes(), data: new Uint8Array(35500)}]})],
  ];
  for (const [fileName, bytes] of queued) await enqueueFile(store, 'Sample User', fileName, bytes, newKey(), DEMO_NOW);

  handheld.delayMs = 120;
  return {store, handheld, now: () => DEMO_NOW, newKey};
}
