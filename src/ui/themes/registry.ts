import type {ThemeId} from '../../app/model';
import {BackupsView, InstallView, LogView} from '../shared/views';
import {ToDoEditor, ToDoView} from '../shared/todo';
import {Dialog, HotSyncWindow, PreferencesWindow} from '../shared/windows';
import {Theme, ThemeComponents} from '../theme';
import {PlainDialog, PlainPendingMark, PlainShell, PlainToDoEditor, PlainToDoView} from './plain/Shell';
import {PlatinumDialog, PlatinumPendingMark, PlatinumShell, PlatinumToDoEditor, PlatinumToDoView} from './platinum/Shell';
import {Win98PendingMark, Win98Shell} from './win98/Shell';

/** Components every theme starts from. */
const shared: Omit<ThemeComponents, 'Shell' | 'PendingMark'> = {
  ToDoView,
  ToDoEditor,
  InstallView,
  BackupsView,
  LogView,
  Dialog,
  HotSyncWindow,
  PreferencesWindow,
};

export const THEMES: Theme[] = [
  {
    id: 'win98',
    label: 'Windows 98',
    description: 'Grey bevels, a navy title bar and an organizer’s folder bar.',
    className: 'theme-win98',
    components: {...shared, Shell: Win98Shell, PendingMark: Win98PendingMark},
    text: {cancel: 'Cancel', close: 'Close', done: 'Close', viewLog: 'View Log'},
  },
  {
    id: 'platinum',
    label: 'Platinum',
    description: 'Classic Mac OS: pinstripes, a toolbar and an inspector pane.',
    className: 'theme-platinum',
    components: {
      ...shared,
      Shell: PlatinumShell,
      ToDoView: PlatinumToDoView,
      ToDoEditor: PlatinumToDoEditor,
      PendingMark: PlatinumPendingMark,
      Dialog: PlatinumDialog,
    },
    text: {cancel: 'Stop', close: 'Done', done: 'OK', viewLog: 'Show Log'},
  },
  {
    id: 'plain',
    label: 'Plain web',
    description: 'Lightly styled HTML with the browser’s own controls.',
    className: 'theme-plain',
    components: {
      ...shared,
      Shell: PlainShell,
      ToDoView: PlainToDoView,
      ToDoEditor: PlainToDoEditor,
      PendingMark: PlainPendingMark,
      Dialog: PlainDialog,
    },
    text: {cancel: 'Cancel', close: 'Close', done: 'Close', viewLog: 'View sync log'},
  },
];

export function themeById(id: ThemeId): Theme {
  return THEMES.find((t) => t.id === id) ?? THEMES[0];
}
