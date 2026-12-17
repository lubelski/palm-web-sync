import {FunctionComponent} from 'preact';
import type {DisabledViewId, ViewId} from '../../app/model';
import {AddressIcon, BackupsIcon, CalendarIcon, InstallIcon, LogIcon, MemoIcon, ToDoIcon} from './icons';

export interface NavItem {
  id: ViewId | DisabledViewId;
  /** Short label, for icon bars. */
  label: string;
  /** Longer label, for folder trees and lists. */
  longLabel: string;
  icon: FunctionComponent<{size?: number; class?: string}>;
  /** Folders for apps that come in a later build. */
  enabled: boolean;
}

export const HANDHELD_NAV: NavItem[] = [
  {id: 'calendar', label: 'Calendar', longLabel: 'Calendar', icon: CalendarIcon, enabled: false},
  {id: 'address', label: 'Address', longLabel: 'Addresses', icon: AddressIcon, enabled: false},
  {id: 'todo', label: 'To Do', longLabel: 'To Do List', icon: ToDoIcon, enabled: true},
  {id: 'memo', label: 'Memo', longLabel: 'Memos', icon: MemoIcon, enabled: false},
];

export const CRADLE_NAV: NavItem[] = [
  {id: 'install', label: 'Install', longLabel: 'Install Queue', icon: InstallIcon, enabled: true},
  {id: 'backups', label: 'Backups', longLabel: 'Backups', icon: BackupsIcon, enabled: true},
  {id: 'log', label: 'Log', longLabel: 'HotSync Log', icon: LogIcon, enabled: true},
];

export const VIEW_TITLES: Record<ViewId, string> = {
  todo: 'To Do List',
  install: 'Install Queue',
  backups: 'Backups',
  log: 'HotSync Log',
};
