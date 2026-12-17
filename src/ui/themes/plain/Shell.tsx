/**
 * Plain web: lightly styled HTML. The system font, stock browser controls,
 * ordinary links for navigation, and a footnote asterisk for rows changed
 * since the last HotSync.
 */

import {ComponentChildren} from 'preact';
import {useApp} from '../../../app/context';
import type {ViewId} from '../../../app/model';
import {useCommands} from '../../shared/commands';
import {formatDateTime, formatDue} from '../../shared/format';
import {categoryName} from '../../../core/todo/merge';
import {ToDoFilter, useEditorFields} from '../../shared/todo';
import {DialogProps, ToDoEditorProps, useThemed} from '../../theme';

const LINKS: Array<{id: ViewId | 'calendar' | 'address' | 'memo'; label: string; enabled: boolean}> = [
  {id: 'install', label: 'Install', enabled: true},
  {id: 'backups', label: 'Backups', enabled: true},
  {id: 'log', label: 'Sync log', enabled: true},
  {id: 'todo', label: 'To Do', enabled: true},
  {id: 'calendar', label: 'Calendar', enabled: false},
  {id: 'address', label: 'Address', enabled: false},
  {id: 'memo', label: 'Memo', enabled: false},
];

export function PlainShell({children}: {children: ComponentChildren}) {
  const [state, model] = useApp();
  const c = useCommands();
  const last = state.log[0];
  const where =
    state.drive.state === 'connected'
      ? `Backups are in Google Drive, in the Cradle folder. Signed in as ${state.user}.`
      : state.drive.state === 'needs-sign-in'
        ? 'Google Drive needs you to sign in again; until then, changes are kept in this browser.'
        : `Backups are kept in this browser. The handheld user is ${state.user}.`;
  return (
    <div class="plain-page">
      <header class="plain-header">
        <span class="plain-brand">Cradle</span>
        <nav aria-label="Sections">
          {LINKS.map((l) =>
            !l.enabled ? (
              <span class="plain-link-disabled" title="Comes in a later version">
                {l.label}
              </span>
            ) : state.view === l.id ? (
              <strong aria-current="page">{l.label}</strong>
            ) : (
              <a
                href={`#${l.id}`}
                onClick={(e) => {
                  e.preventDefault();
                  model.go(l.id as ViewId);
                }}
              >
                {l.label}
              </a>
            )
          )}
          <a
            href="#preferences"
            onClick={(e) => {
              e.preventDefault();
              c.preferences();
            }}
          >
            Preferences
          </a>
        </nav>
        <button type="button" onClick={c.hotSync}>
          HotSync now
        </button>
      </header>
      <main>{children}</main>
      <footer class="plain-footer">
        {last ? `Last HotSync ${formatDateTime(last.at, state.today).replace(/^Today, /, 'today at ')}. ` : 'No HotSync yet. '}
        {where}
      </footer>
      {c.fileInput}
    </div>
  );
}

export function PlainToDoView() {
  const [state, model] = useApp();
  const items = model.shownToDos();
  const selected = model.selectedToDo();
  const {ToDoEditor: Editor} = useThemed();
  return (
    <div class="view todo-view">
      <div class="plain-columns">
        <section>
          <h1>To Do</h1>
          <div class="plain-controls">
            <ToDoFilter labels={{category: 'Category', all: 'All', completed: 'Show completed'}} />
            <button type="button" onClick={() => model.newToDo()}>
              New to do
            </button>
          </div>
          <table class="plain-table">
            <thead>
              <tr>
                <th>
                  <span class="visually-hidden">Done</span>
                </th>
                <th>Pri</th>
                <th>Task</th>
                <th>Due</th>
                <th>Category</th>
              </tr>
            </thead>
            <tbody>
              {items.map((i) => (
                <tr key={i.key} class={`${i.key === state.selectedKey ? 'selected' : ''} ${i.completed ? 'done' : ''}`} onClick={() => model.select(i.key)}>
                  <td>
                    <input
                      type="checkbox"
                      aria-label={`Mark ${i.description || 'item'} completed`}
                      checked={i.completed}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => model.updateToDo(i.key, {completed: (e.target as HTMLInputElement).checked})}
                    />
                  </td>
                  <td>{i.priority}</td>
                  <td>
                    <span class="task">{i.description || '(untitled)'}</span>
                    {/* Always rendered, so marking a row does not shift its text. */}
                    <span class={`asterisk ${i.pending ? 'on' : ''}`} aria-label={i.pending ? 'changed since the last HotSync' : undefined}>
                      *
                    </span>
                  </td>
                  <td>{formatDue(i.due, state.today)}</td>
                  <td>{categoryName(state.todo.categories, i.category)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {items.length === 0 && <p>No to dos here.</p>}
          <p class="footnote">* Changed here since the last HotSync. It goes to the handheld at the next one.</p>
        </section>
        <aside>
          <Editor item={selected} />
        </aside>
      </div>
    </div>
  );
}

export function PlainToDoEditor({item}: ToDoEditorProps) {
  const f = useEditorFields(item);
  const [, model] = useApp();
  return (
    <form
      class="todo-editor plain-box"
      onSubmit={(e) => {
        e.preventDefault();
        f.d.apply();
      }}
    >
      <h2>Edit to do</h2>
      {f.task}
      {f.priority}
      {f.due}
      {f.category}
      {f.secret}
      {f.completed}
      {f.note}
      <div class="buttons">
        <button type="submit" disabled={!f.d.dirty}>
          Save
        </button>
        <button type="button" disabled={!f.d.dirty} onClick={f.d.revert}>
          Revert
        </button>
        <button type="button" class="link danger" disabled={!item} onClick={() => item && model.deleteToDo(item.key)}>
          Delete
        </button>
      </div>
    </form>
  );
}

export function PlainPendingMark({pending}: {pending: boolean}) {
  return <span class={`asterisk ${pending ? 'on' : ''}`}>*</span>;
}

export function PlainDialog({title, width, height, onClose, footer, children}: DialogProps) {
  return (
    <div class="dialog-backdrop">
      <div class="dialog" role="dialog" aria-label={title} style={{width: `${width}px`, ...(height ? {minHeight: `${height + 40}px`} : {})}}>
        <div class="dialog-titlebar">
          <h2 class="dialog-title">{title}</h2>
          {onClose && (
            <button type="button" class="link" onClick={onClose}>
              Close
            </button>
          )}
        </div>
        <div class="dialog-body">{children}</div>
        {footer && <div class="dialog-footer">{footer}</div>}
      </div>
    </div>
  );
}
