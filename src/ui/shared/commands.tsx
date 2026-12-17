import {useApp} from '../../app/context';
import {formatDateTime, plural} from './format';
import {useFilePicker} from './views';
import {useToDoStatusText} from './windows';

/** Toolbar and menu commands, shared by every theme. */
export function useCommands() {
  const [state, model] = useApp();
  const [pickFiles, fileInput] = useFilePicker();
  const selected = model.selectedToDo();
  return {
    fileInput,
    hotSync: () => model.openHotSync('full'),
    backUpNow: () => model.openHotSync('backup'),
    newToDo: () => {
      model.go('todo');
      void model.newToDo();
    },
    canDelete: state.view === 'todo' ? !!selected : state.view === 'install' ? !!state.selectedQueueId : false,
    delete: () => {
      if (state.view === 'todo' && selected) void model.deleteToDo(selected.key);
      if (state.view === 'install' && state.selectedQueueId) void model.removeQueued(state.selectedQueueId);
    },
    addFiles: () => {
      model.go('install');
      pickFiles();
    },
    preferences: () => model.openPrefs(),
  };
}

/** The status line for the current view. */
export function useStatusText(): string {
  const [state] = useApp();
  const todo = useToDoStatusText();
  switch (state.view) {
    case 'todo':
      return todo;
    case 'install':
      return state.queue.length ? `${plural(state.queue.length, 'file')} wait for the next HotSync` : 'Nothing waiting to install';
    case 'backups':
      return plural(state.backups.length, 'backup');
    case 'log':
      return state.log[0] ? `Last HotSync: ${formatDateTime(state.log[0].at, state.today)}` : 'No HotSyncs yet';
  }
}
