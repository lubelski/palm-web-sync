import {useEffect} from 'preact/hooks';
import {useApp} from '../app/context';
import {ThemeContext} from './theme';
import {themeById} from './themes/registry';
import type {ThemeComponents} from './theme';
import type {ViewId} from '../app/model';

function CurrentView({components, view}: {components: ThemeComponents; view: ViewId}) {
  const {ToDoView, InstallView, BackupsView, LogView} = components;
  switch (view) {
    case 'todo':
      return <ToDoView />;
    case 'install':
      return <InstallView />;
    case 'backups':
      return <BackupsView />;
    case 'log':
      return <LogView />;
  }
}

export function App() {
  const [state] = useApp();
  const theme = themeById(state.prefs.theme);
  const {Shell, HotSyncWindow, PreferencesWindow} = theme.components;

  useEffect(() => {
    document.documentElement.className = theme.className;
  }, [theme.className]);

  if (!state.ready) return null;
  return (
    <ThemeContext.Provider value={theme}>
      <div class={`app ${theme.className}`}>
        <Shell>
          <CurrentView components={theme.components} view={state.view} />
        </Shell>
        {state.hotsync.open && <HotSyncWindow />}
        {state.prefsOpen && <PreferencesWindow />}
      </div>
    </ThemeContext.Provider>
  );
}
