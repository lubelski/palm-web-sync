/**
 * Platinum style, after classic Mac OS 8 and 9: a pinstriped title bar with a
 * close box, an icon toolbar, a folder tree on the left, an inspector pane
 * with grouped boxes, and Save as the default button.
 */

import {ComponentChildren} from 'preact';
import {useApp, useModel} from '../../../app/context';
import type {ViewId} from '../../../app/model';
import {useCommands, useStatusText} from '../../shared/commands';
import {formatDateTime} from '../../shared/format';
import {CloudUpIcon, FolderIcon, HandheldIcon, NewItemIcon, TrashIcon, ToDoIcon, InstallIcon} from '../../shared/icons';
import {CRADLE_NAV, HANDHELD_NAV, NavItem, VIEW_TITLES} from '../../shared/nav';
import {ToDoFilter, ToDoTable, useEditorFields} from '../../shared/todo';
import {useStorageText} from '../../shared/windows';
import {DialogProps, ToDoEditorProps, useThemed} from '../../theme';

function ToolButton({label, icon, onClick, disabled}: {label: string; icon: ComponentChildren; onClick: () => void; disabled?: boolean}) {
  return (
    <button type="button" class="pt-tool" onClick={onClick} disabled={disabled}>
      {icon}
      <span>{label}</span>
    </button>
  );
}

function TreeItem({item}: {item: NavItem}) {
  const [state, model] = useApp();
  const active = state.view === item.id;
  const count = item.id === 'install' && state.queue.length ? ` (${state.queue.length})` : '';
  const icon =
    item.id === 'todo' ? <ToDoIcon size={16} /> : item.id === 'install' ? <InstallIcon size={16} /> : <FolderIcon size={16} color={item.enabled ? '#8aa0d8' : '#d6dbe6'} />;
  return (
    <li>
      <button
        type="button"
        class={`pt-tree-item ${active ? 'active' : ''}`}
        disabled={!item.enabled}
        aria-current={active ? 'page' : undefined}
        title={item.enabled ? undefined : 'Comes in a later version'}
        onClick={() => item.enabled && model.go(item.id as ViewId)}
      >
        {icon}
        <span>
          {item.longLabel}
          {count}
        </span>
      </button>
    </li>
  );
}

export function PlatinumShell({children}: {children: ComponentChildren}) {
  const [state] = useApp();
  const c = useCommands();
  const status = useStatusText();
  const storage = useStorageText();
  const lastSync = state.log[0];
  return (
    <div class="pt-window">
      <div class="pt-titlebar">
        <span class="pt-closebox" aria-hidden="true" />
        <span class="pt-title">Cradle: {VIEW_TITLES[state.view]}</span>
      </div>
      <div class="pt-toolbar">
        <ToolButton label="HotSync" icon={<HandheldIcon size={30} />} onClick={c.hotSync} />
        {state.view === 'todo' && (
          <>
            <ToolButton label="New To Do" icon={<NewItemIcon size={30} />} onClick={c.newToDo} />
            <ToolButton label="Delete" icon={<TrashIcon size={30} />} onClick={c.delete} disabled={!c.canDelete} />
          </>
        )}
        {state.view === 'install' && (
          <>
            <ToolButton label="Add Files" icon={<NewItemIcon size={30} />} onClick={c.addFiles} />
            <ToolButton label="Remove" icon={<TrashIcon size={30} />} onClick={c.delete} disabled={!c.canDelete} />
          </>
        )}
        <ToolButton label="Back Up Now" icon={<CloudUpIcon size={30} />} onClick={c.backUpNow} />
        <div class="pt-toolbar-right">
          {state.view === 'todo' ? (
            <ToDoFilter labels={{category: 'Show:', all: 'All Categories', completed: 'Completed'}} />
          ) : (
            <div class="pt-lastsync">
              <strong>{lastSync ? `Last HotSync: ${formatDateTime(lastSync.at, state.today)}` : 'No HotSync yet'}</strong>
              <span>{state.backups[0] ? `Backup kept · ${state.backups[0].databases.length} databases` : ' '}</span>
            </div>
          )}
        </div>
      </div>
      <div class="pt-main">
        <nav class="pt-tree" aria-label="Folders">
          <div class="pt-tree-group">▾ Handheld</div>
          <ul>
            {HANDHELD_NAV.map((item) => (
              <TreeItem item={item} />
            ))}
          </ul>
          <div class="pt-tree-group">▾ Cradle</div>
          <ul>
            {CRADLE_NAV.map((item) => (
              <TreeItem item={item} />
            ))}
          </ul>
        </nav>
        <main class="pt-content">{children}</main>
      </div>
      <div class="pt-statusbar">
        {status} · {storage}
      </div>
      {c.fileInput}
    </div>
  );
}

/** The filter lives in the toolbar, so this view is the table and the inspector. */
export function PlatinumToDoView() {
  const model = useModel();
  const {ToDoEditor} = useThemed();
  return (
    <div class="view todo-view">
      <div class="todo-body">
        <ToDoTable columns={{priority: '!', task: 'Task', due: 'Due', category: 'Category'}} emptyText="No to dos here. Click New To Do to add one." />
        <aside class="editor-pane">
          <ToDoEditor item={model.selectedToDo()} />
        </aside>
      </div>
    </div>
  );
}

/** The inspector: grouped boxes, then Revert and a default Save. */
export function PlatinumToDoEditor({item}: ToDoEditorProps) {
  const f = useEditorFields(item);
  return (
    <form
      class="todo-editor"
      onSubmit={(e) => {
        e.preventDefault();
        f.d.apply();
      }}
    >
      <section class="pt-group">
        <h3>To Do</h3>
        {f.task}
        <div class="pt-priority">{f.priority}</div>
        {f.completed}
      </section>
      <section class="pt-group">
        <h3>Details</h3>
        {f.due}
        {f.category}
        {f.secret}
      </section>
      <section class="pt-group pt-note">
        <h3>Note</h3>
        {f.note}
      </section>
      <div class="buttons">
        <button type="button" disabled={!f.d.dirty} onClick={f.d.revert}>
          Revert
        </button>
        <button type="submit" class="default" disabled={!f.d.dirty}>
          Save
        </button>
      </div>
    </form>
  );
}

export function PlatinumPendingMark({pending}: {pending: boolean}) {
  return <span class={`pending-diamond ${pending ? 'on' : ''}`} title={pending ? 'Changed since the last HotSync' : undefined} />;
}

export function PlatinumDialog({title, width, height, onClose, footer, children}: DialogProps) {
  return (
    <div class="dialog-backdrop">
      <div class="dialog" role="dialog" aria-label={title} style={{width: `${width}px`, ...(height ? {height: `${height}px`} : {})}}>
        <div class="dialog-titlebar">
          {onClose ? <button type="button" class="pt-closebox" aria-label="Close" onClick={onClose} /> : <span class="pt-closebox" />}
          <span class="dialog-title">{title}</span>
        </div>
        <div class="dialog-body">{children}</div>
        {footer && <div class="dialog-footer">{footer}</div>}
      </div>
    </div>
  );
}
