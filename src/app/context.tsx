import {createContext} from 'preact';
import {useContext, useEffect, useState} from 'preact/hooks';
import {AppModel, AppState} from './model';

export const AppContext = createContext<AppModel | null>(null);

export function useModel(): AppModel {
  const model = useContext(AppContext);
  if (!model) throw new Error('useModel must be used inside AppContext');
  return model;
}

/** The app state; re-renders the component when it changes. */
export function useApp(): [AppState, AppModel] {
  const model = useModel();
  const [, setTick] = useState(0);
  useEffect(() => model.subscribe(() => setTick((t) => t + 1)), [model]);
  return [model.state, model];
}
