/**
 * Themes. A theme is a set of components plus a stylesheet scoped to its
 * class name. Components the theme does not supply come from the shared set
 * in ui/shared, so a theme can rebuild an era's layout where it really
 * differed (its own Shell, its own To Do view) and share the rest.
 *
 * To add a theme: make a folder in ui/themes with a stylesheet and the
 * components it replaces, then add it to THEMES in ui/themes/index.ts.
 */

import {ComponentChildren, FunctionComponent, createContext} from 'preact';
import {useContext} from 'preact/hooks';
import type {ThemeId} from '../app/model';
import type {ToDoItem} from '../core/todo/model';

export interface DialogProps {
  title: string;
  /** Width in CSS pixels. Dialogs keep one size across their states. */
  width: number;
  height?: number;
  onClose?: () => void;
  footer?: ComponentChildren;
  children: ComponentChildren;
}

export interface ToDoEditorProps {
  item: ToDoItem | null;
}

export interface ThemeComponents {
  /** The window around everything: title, menus or nav, toolbar, sidebar, status. */
  Shell: FunctionComponent<{children: ComponentChildren}>;
  ToDoView: FunctionComponent;
  ToDoEditor: FunctionComponent<ToDoEditorProps>;
  /** The marker on rows changed since the last HotSync. */
  PendingMark: FunctionComponent<{pending: boolean}>;
  InstallView: FunctionComponent;
  BackupsView: FunctionComponent;
  LogView: FunctionComponent;
  /** A window frame for HotSync and Preferences. */
  Dialog: FunctionComponent<DialogProps>;
  HotSyncWindow: FunctionComponent;
  PreferencesWindow: FunctionComponent;
}

export interface ThemeText {
  /** Labels for the HotSync window buttons, which differed by platform. */
  cancel: string;
  close: string;
  done: string;
  viewLog: string;
}

export interface Theme {
  id: ThemeId;
  label: string;
  /** One line for Preferences. */
  description: string;
  className: string;
  components: ThemeComponents;
  text: ThemeText;
}

export const ThemeContext = createContext<Theme | null>(null);

export function useTheme(): Theme {
  const theme = useContext(ThemeContext);
  if (!theme) throw new Error('useTheme must be used inside ThemeContext');
  return theme;
}

/** The current theme's component set. */
export function useThemed(): ThemeComponents {
  return useTheme().components;
}
