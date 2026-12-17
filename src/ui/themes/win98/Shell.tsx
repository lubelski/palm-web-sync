/**
 * Windows 98 style: a navy title bar, a menu bar, a row of text buttons, an
 * organizer's icon bar on the left with Handheld and Cradle groups, and a
 * two-part status bar.
 */

import {ComponentChildren} from 'preact';
import {useEffect, useState} from 'preact/hooks';
import {useApp} from '../../../app/context';
import type {ViewId} from '../../../app/model';
import {useCommands, useStatusText} from '../../shared/commands';
import {CRADLE_NAV, HANDHELD_NAV, NavItem, VIEW_TITLES} from '../../shared/nav';
import {useStorageText} from '../../shared/windows';

interface MenuItem {
  label: string;
  action?: () => void;
  disabled?: boolean;
}

function MenuBar({menus}: {menus: Array<{label: string; items: MenuItem[]}>}) {
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(null);
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, [open]);
  return (
    <div class="w98-menubar" role="menubar">
      {menus.map((m) => (
        <div class="w98-menu">
          <button
            type="button"
            role="menuitem"
            class={open === m.label ? 'open' : ''}
            onClick={(e) => {
              e.stopPropagation();
              setOpen(open === m.label ? null : m.label);
            }}
            onMouseEnter={() => open && setOpen(m.label)}
          >
            {m.label}
          </button>
          {open === m.label && (
            <div class="w98-menu-items" role="menu">
              {m.items.map((item) => (
                <button type="button" role="menuitem" disabled={item.disabled || !item.action} onClick={() => item.action?.()}>
                  {item.label}
                </button>
              ))}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

function BarItem({item}: {item: NavItem}) {
  const [state, model] = useApp();
  const Icon = item.icon;
  const active = state.view === item.id;
  return (
    <button
      type="button"
      class={`w98-bar-item ${active ? 'active' : ''}`}
      disabled={!item.enabled}
      aria-current={active ? 'page' : undefined}
      title={item.enabled ? undefined : 'Comes in a later version'}
      onClick={() => item.enabled && model.go(item.id as ViewId)}
    >
      <Icon size={28} />
      <span>{item.label}</span>
    </button>
  );
}

export function Win98Shell({children}: {children: ComponentChildren}) {
  const [state, model] = useApp();
  const c = useCommands();
  const status = useStatusText();
  const storage = useStorageText();
  const go = (v: ViewId) => () => model.go(v);

  const menus = [
    {label: 'File', items: [{label: 'Add Files to Install…', action: c.addFiles}, {label: 'Preferences…', action: c.preferences}]},
    {label: 'Edit', items: [{label: 'New To Do', action: c.newToDo}, {label: 'Delete', action: c.canDelete ? c.delete : undefined}]},
    {label: 'View', items: [{label: 'Show Completed', action: () => model.setShowCompleted(!state.showCompleted)}]},
    {label: 'Go', items: [{label: 'To Do List', action: go('todo')}, {label: 'Install Queue', action: go('install')}, {label: 'Backups', action: go('backups')}, {label: 'HotSync Log', action: go('log')}]},
    {label: 'HotSync', items: [{label: 'HotSync…', action: c.hotSync}, {label: 'Back Up Now…', action: c.backUpNow}]},
    {label: 'Tools', items: [{label: 'Preferences…', action: c.preferences}]},
    {label: 'Help', items: [{label: 'Cradle, a web HotSync manager'}]},
  ];

  return (
    <div class="w98-window">
      <div class="w98-titlebar">
        <span>{VIEW_TITLES[state.view]} - Cradle</span>
        <span class="w98-caption" aria-hidden="true">
          <span>_</span>
          <span>□</span>
          <span>×</span>
        </span>
      </div>
      <MenuBar menus={menus} />
      <div class="w98-toolbar">
        <button type="button" onClick={c.hotSync}>
          HotSync
        </button>
        {state.view === 'todo' && (
          <>
            <button type="button" onClick={c.newToDo}>
              New To Do
            </button>
            <button type="button" disabled={!c.canDelete} onClick={c.delete}>
              Delete
            </button>
          </>
        )}
        {state.view === 'install' && (
          <button type="button" onClick={c.addFiles}>
            Add Files…
          </button>
        )}
        <button type="button" onClick={c.backUpNow}>
          Back Up Now
        </button>
        <label class="w98-user">
          <span>User:</span>
          <input readOnly value={state.user} />
        </label>
      </div>
      <div class="w98-main">
        <nav class="w98-bar" aria-label="Folders">
          <div class="w98-bar-group">Handheld</div>
          {HANDHELD_NAV.map((item) => (
            <BarItem item={item} />
          ))}
          <div class="w98-bar-group">Cradle</div>
          {CRADLE_NAV.map((item) => (
            <BarItem item={item} />
          ))}
          <div class="w98-bar-fill" />
        </nav>
        <main class="w98-content">{children}</main>
      </div>
      <div class="w98-statusbar">
        <span>{status}</span>
        <span>{storage}</span>
      </div>
      {c.fileInput}
    </div>
  );
}

export function Win98PendingMark({pending}: {pending: boolean}) {
  return <span class={`pending-dot ${pending ? 'on' : ''}`} title={pending ? 'Changed since the last HotSync' : undefined} />;
}
