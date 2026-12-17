/**
 * The To Do view's shared parts. Themes use these as they are, restyle them,
 * or put them together differently (see the Platinum editor and the Plain web
 * view).
 */

import {useEffect, useRef, useState} from 'preact/hooks';
import {useApp} from '../../app/context';
import type {ToDoFields} from '../../core/todo/codec';
import {categoryName} from '../../core/todo/merge';
import type {ToDoItem} from '../../core/todo/model';
import {ToDoEditorProps, useThemed} from '../theme';
import {formatDue} from './format';

export interface FilterLabels {
  category: string;
  all: string;
  completed: string;
}

export function ToDoFilter({labels}: {labels: FilterLabels}) {
  const [state, model] = useApp();
  return (
    <div class="todo-filter">
      <label class="field-inline">
        <span>{labels.category}</span>
        <select
          value={String(state.categoryFilter)}
          onChange={(e) => {
            const v = (e.target as HTMLSelectElement).value;
            model.setFilter(v === 'all' ? 'all' : Number(v));
          }}
        >
          <option value="all">{labels.all}</option>
          {state.todo.categories.map((c) => (
            <option value={String(c.index)}>{c.name}</option>
          ))}
        </select>
      </label>
      <label class="check">
        <input type="checkbox" checked={state.showCompleted} onChange={(e) => model.setShowCompleted((e.target as HTMLInputElement).checked)} />
        <span>{labels.completed}</span>
      </label>
    </div>
  );
}

export interface ToDoTableColumns {
  priority: string;
  task: string;
  due: string;
  category: string;
}

export function ToDoTable({columns, emptyText}: {columns: ToDoTableColumns; emptyText: string}) {
  const [state, model] = useApp();
  const {PendingMark} = useThemed();
  const items = model.shownToDos();
  return (
    <div class="table-wrap todo-table-wrap">
      <table class="grid todo-table">
        <colgroup>
          <col class="col-check" />
          <col class="col-pri" />
          <col class="col-task" />
          <col class="col-due" />
          <col class="col-cat" />
          <col class="col-mark" />
        </colgroup>
        <thead>
          <tr>
            <th aria-label="Completed" />
            <th>{columns.priority}</th>
            <th>{columns.task}</th>
            <th>{columns.due}</th>
            <th>{columns.category}</th>
            <th aria-label="Changed since the last HotSync" />
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr
              key={item.key}
              class={`${item.key === state.selectedKey ? 'selected' : ''} ${item.completed ? 'done' : ''}`}
              onClick={() => model.select(item.key)}
              aria-selected={item.key === state.selectedKey}
            >
              <td class="cell-check">
                <input
                  type="checkbox"
                  aria-label={`Mark ${item.description || 'item'} completed`}
                  checked={item.completed}
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) => model.updateToDo(item.key, {completed: (e.target as HTMLInputElement).checked})}
                />
              </td>
              <td class="cell-pri">{item.priority}</td>
              <td class="cell-task">{item.description || <span class="placeholder">(untitled)</span>}</td>
              <td class="cell-due">{formatDue(item.due, state.today)}</td>
              <td class="cell-cat">{categoryName(state.todo.categories, item.category)}</td>
              <td class="cell-mark">
                <PendingMark pending={item.pending !== null} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {items.length === 0 && <p class="empty-note">{emptyText}</p>}
    </div>
  );
}

type Draft = ToDoFields & {category: number; secret: boolean};

function draftOf(item: ToDoItem | null): Draft {
  return item
    ? {description: item.description, note: item.note, priority: item.priority, completed: item.completed, due: item.due, category: item.category, secret: item.secret}
    : {description: '', note: '', priority: 1, completed: false, due: null, category: 0, secret: false};
}

/**
 * Edit-then-apply state for the editor pane. The draft resets during render
 * when the selected item, or the stored item, changes, so typing that lands
 * right after a selection is never overwritten by a late reset.
 */
export function useToDoDraft(item: ToDoItem | null) {
  const [, model] = useApp();
  const [, rerender] = useState(0);
  const source = JSON.stringify([item?.key ?? null, draftOf(item)]);
  const ref = useRef<{source: string; draft: Draft}>({source, draft: draftOf(item)});
  if (ref.current.source !== source) ref.current = {source, draft: draftOf(item)};
  const draft = ref.current.draft;
  const dirty = JSON.stringify(draft) !== JSON.stringify(draftOf(item));
  const setDraft = (next: Draft) => {
    ref.current = {...ref.current, draft: next};
    rerender((n) => n + 1);
  };
  return {
    draft,
    dirty,
    disabled: !item,
    set: (patch: Partial<Draft>) => setDraft({...ref.current.draft, ...patch}),
    apply: () => item && model.updateToDo(item.key, draft),
    revert: () => setDraft(draftOf(item)),
  };
}

let fieldIds = 0;
export function useFieldId(prefix: string) {
  const ref = useRef<string>();
  if (!ref.current) ref.current = `${prefix}-${++fieldIds}`;
  return ref.current;
}

export function PriorityField({value, disabled, onChange, label = 'Priority'}: {value: number; disabled: boolean; onChange: (p: number) => void; label?: string}) {
  const name = useFieldId('priority');
  return (
    <fieldset class="priority" disabled={disabled}>
      <legend>{label}</legend>
      {[1, 2, 3, 4, 5].map((p) => (
        <label class="radio">
          <input type="radio" name={name} checked={value === p} onChange={() => onChange(p)} />
          <span>{p}</span>
        </label>
      ))}
    </fieldset>
  );
}

/** Field set for the editor; themes arrange these. */
export function useEditorFields(item: ToDoItem | null) {
  const [state] = useApp();
  const d = useToDoDraft(item);
  const ids = {task: useFieldId('task'), due: useFieldId('due'), cat: useFieldId('cat'), note: useFieldId('note')};
  const taskRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (item && item.pending === 'new' && !item.description) taskRef.current?.focus();
  }, [item?.key]);

  const task = (
    <div class="field">
      <label for={ids.task}>Task</label>
      <textarea id={ids.task} ref={taskRef} rows={2} disabled={d.disabled} value={d.draft.description} onInput={(e) => d.set({description: (e.target as HTMLTextAreaElement).value})} />
    </div>
  );
  const priority = <PriorityField value={d.draft.priority} disabled={d.disabled} onChange={(priority) => d.set({priority})} />;
  const due = (
    <div class="field">
      <label for={ids.due}>Due date</label>
      <input id={ids.due} type="date" disabled={d.disabled} value={d.draft.due ?? ''} onInput={(e) => d.set({due: (e.target as HTMLInputElement).value || null})} />
    </div>
  );
  const category = (
    <div class="field">
      <label for={ids.cat}>Category</label>
      <select id={ids.cat} disabled={d.disabled} value={String(d.draft.category)} onChange={(e) => d.set({category: Number((e.target as HTMLSelectElement).value)})}>
        {state.todo.categories.map((c) => (
          <option value={String(c.index)}>{c.name}</option>
        ))}
      </select>
    </div>
  );
  const secret = (
    <label class="check">
      <input type="checkbox" disabled={d.disabled} checked={d.draft.secret} onChange={(e) => d.set({secret: (e.target as HTMLInputElement).checked})} />
      <span>Private</span>
    </label>
  );
  const completed = (
    <label class="check">
      <input type="checkbox" disabled={d.disabled} checked={d.draft.completed} onChange={(e) => d.set({completed: (e.target as HTMLInputElement).checked})} />
      <span>Completed</span>
    </label>
  );
  const note = (
    <div class="field">
      <label for={ids.note}>Note</label>
      <textarea id={ids.note} rows={4} disabled={d.disabled} value={d.draft.note} onInput={(e) => d.set({note: (e.target as HTMLTextAreaElement).value})} />
    </div>
  );
  return {d, task, priority, due, category, secret, completed, note};
}

/** The default editor: one flat column of fields, Apply and Revert. */
export function ToDoEditor({item}: ToDoEditorProps) {
  const f = useEditorFields(item);
  return (
    <form
      class="todo-editor"
      onSubmit={(e) => {
        e.preventDefault();
        f.d.apply();
      }}
    >
      <h3 class="editor-title">To Do</h3>
      {f.task}
      {f.priority}
      {f.due}
      {f.category}
      <div class="checks">
        {f.secret}
        {f.completed}
      </div>
      {f.note}
      <div class="buttons">
        <button type="submit" class="default" disabled={!f.d.dirty}>
          Apply
        </button>
        <button type="button" disabled={!f.d.dirty} onClick={f.d.revert}>
          Revert
        </button>
      </div>
    </form>
  );
}

/** The default To Do view: a header with the filter, the table, the editor pane. */
export function ToDoView() {
  const [, model] = useApp();
  const {ToDoEditor: Editor} = useThemed();
  return (
    <div class="view todo-view">
      <div class="view-header">
        <h2>To Do List</h2>
        <ToDoFilter labels={{category: 'Category:', all: 'All', completed: 'Show completed'}} />
      </div>
      <div class="todo-body">
        <ToDoTable columns={{priority: '!', task: 'Task', due: 'Due', category: 'Category'}} emptyText="No to dos here. Use New To Do to add one." />
        <aside class="editor-pane">
          <Editor item={model.selectedToDo()} />
        </aside>
      </div>
    </div>
  );
}
