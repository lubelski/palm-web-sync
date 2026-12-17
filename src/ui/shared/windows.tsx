import {useEffect} from 'preact/hooks';
import {useApp} from '../../app/context';
import {connectionSupport, preloadPalmSync} from '../../core/sync/palm-sync-session';
import {DialogProps, useTheme, useThemed} from '../theme';
import {THEMES} from '../themes/registry';
import {HandheldIcon} from './icons';
import {formatTime, plural} from './format';

/** The default window frame: a title bar with a close box, the body, a button row. */
export function Dialog({title, width, height, onClose, footer, children}: DialogProps) {
  return (
    <div class="dialog-backdrop">
      <div class="dialog" role="dialog" aria-label={title} style={{width: `${width}px`, ...(height ? {height: `${height}px`} : {})}}>
        <div class="dialog-titlebar">
          <span class="dialog-title">{title}</span>
          {onClose && (
            <button type="button" class="dialog-close" aria-label="Close" onClick={onClose}>
              ×
            </button>
          )}
        </div>
        <div class="dialog-body">{children}</div>
        {footer && <div class="dialog-footer">{footer}</div>}
      </div>
    </div>
  );
}

/** Where data is kept, in a few words. */
export function useStorageText() {
  const [state] = useApp();
  const {drive, user} = state;
  if (drive.state === 'connected') return `Google Drive: Cradle / ${user}${drive.lastSaved ? ` · saved ${formatTime(drive.lastSaved)}` : ''}`;
  if (drive.state === 'needs-sign-in') return 'Google Drive: sign in again to save there';
  if (drive.state === 'error') return 'Google Drive: could not save; kept in this browser';
  return `Saved in this browser · ${user}`;
}

export function useToDoStatusText() {
  const [state, model] = useApp();
  const items = state.todo.items.filter((i) => i.pending !== 'deleted');
  const done = items.filter((i) => i.completed).length;
  const changed = model.pendingCount();
  return `${plural(items.length, 'to do')}, ${done} done · ${changed} changed since the last HotSync`;
}

export function HotSyncWindow() {
  const [state, model] = useApp();
  const theme = useTheme();
  const {Dialog: Frame} = useThemed();
  const {hotsync} = state;
  const destination = state.drive.state === 'connected' ? `Google Drive: Cradle / ${state.user}` : 'this browser';
  const support = connectionSupport();
  const canConnect = support.usb || support.serial;

  useEffect(() => {
    if (canConnect) void preloadPalmSync().catch(() => {});
  }, [canConnect]);

  const title = hotsync.phase === 'ready' || !state.user ? 'Cradle: HotSync' : `Cradle: HotSync (User: ${state.user})`;
  const p = hotsync.progress;
  const pct = p && p.total ? Math.round((p.done / p.total) * 100) : 0;

  let heading = '';
  let body = null;
  switch (hotsync.phase) {
    case 'ready':
      heading = hotsync.mode === 'backup' ? 'Back up the handheld.' : 'Waiting for a handheld.';
      body = canConnect ? (
        <>
          <p>Put the handheld in its cradle, choose how it connects, then press the HotSync button on the cradle.</p>
          <div class="connect-buttons">
            <button type="button" disabled={!support.usb} onClick={() => model.startHotSync('usb')}>
              Choose Handheld…
            </button>
            <button type="button" disabled={!support.serial} onClick={() => model.startHotSync('serial')}>
              Serial Port…
            </button>
            {state.demo && (
              <button type="button" onClick={() => model.startHotSync('demo')}>
                Demo Handheld
              </button>
            )}
          </div>
        </>
      ) : (
        <>
          <p>This browser cannot reach a handheld. Open Cradle in Chrome or Edge on a computer, which can talk to USB and serial devices.</p>
          {state.demo && (
            <div class="connect-buttons">
              <button type="button" onClick={() => model.startHotSync('demo')}>
                Demo Handheld
              </button>
            </div>
          )}
        </>
      );
      break;
    case 'waiting':
      heading = 'Press the HotSync button on the cradle.';
      body = <p>{hotsync.connection === 'serial' ? 'Listening on the serial port.' : 'Listening for the handheld on USB.'} The sync starts when the handheld answers.</p>;
      break;
    case 'syncing':
      heading = p?.activity ?? 'Connecting';
      body = (
        <>
          <div class="progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
            <div class="progress-fill" style={{width: `${pct}%`}} />
          </div>
          <p class="progress-detail">{p ? `${p.done + 1 > p.total ? p.total : p.done + 1} of ${p.total} · ${p.item}` : ' '}</p>
          <p class="progress-next">{p?.next || ' '}</p>
        </>
      );
      break;
    case 'done':
      if (hotsync.error) {
        heading = 'The HotSync did not finish.';
        body = <p>{hotsync.error}</p>;
      } else {
        heading = hotsync.result?.ok ? 'HotSync complete' : 'HotSync finished with problems';
        body = <p>{hotsync.result?.summary}{hotsync.result?.ok ? '.' : '. See the log for details.'}</p>;
      }
      break;
  }

  const left =
    hotsync.phase === 'done' ? (
      <button type="button" onClick={() => {
        model.closeHotSync();
        model.go('log');
      }}>
        {theme.text.viewLog}
      </button>
    ) : hotsync.phase === 'ready' ? (
      <button type="button" onClick={() => model.openPrefs()}>
        Settings…
      </button>
    ) : (
      <button type="button" disabled>
        {theme.text.viewLog}
      </button>
    );
  const right =
    hotsync.phase === 'waiting' ? (
      <button type="button" onClick={() => model.cancelHotSync()}>
        {theme.text.cancel}
      </button>
    ) : hotsync.phase === 'syncing' ? (
      <button type="button" disabled title="A HotSync in progress finishes before it can stop.">
        {theme.text.cancel}
      </button>
    ) : (
      <button type="button" class="default" onClick={() => model.closeHotSync()}>
        {hotsync.phase === 'done' ? theme.text.done : theme.text.close}
      </button>
    );

  return (
    <Frame title={title} width={500} height={232} onClose={() => model.closeHotSync()} footer={<>{left}{right}</>}>
      <div class={`hotsync hotsync-${hotsync.phase}`}>
        <HandheldIcon size={40} class="hotsync-icon" />
        <div class="hotsync-text">
          <p class="hotsync-heading">{heading}</p>
          {body}
          <p class="hotsync-storage">{hotsync.phase === 'ready' ? `Backups go to ${destination}.` : ' '}</p>
        </div>
      </div>
    </Frame>
  );
}

export function PreferencesWindow() {
  const [state, model] = useApp();
  const {Dialog: Frame} = useThemed();
  const {drive} = state;
  const close = () => model.openPrefs(false);
  return (
    <Frame title="Preferences" width={460} onClose={close} footer={<button type="button" class="default" onClick={close}>OK</button>}>
      <div class="prefs">
        <fieldset>
          <legend>Theme</legend>
          {THEMES.map((t) => (
            <label class="radio theme-choice">
              <input type="radio" name="theme" checked={state.prefs.theme === t.id} onChange={() => model.setPrefs({theme: t.id})} />
              <span>
                <strong>{t.label}</strong>
                <span class="hint">{t.description}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <fieldset>
          <legend>HotSync</legend>
          <label class="check">
            <input type="checkbox" checked={state.prefs.backupEachSync} onChange={(e) => model.setPrefs({backupEachSync: (e.target as HTMLInputElement).checked})} />
            <span>Back up the handheld at every HotSync</span>
          </label>
        </fieldset>
        <fieldset>
          <legend>Google Drive</legend>
          {!drive.configured ? (
            <p class="hint">This copy of Cradle has no Google sign-in set up, so everything stays in this browser.</p>
          ) : drive.state === 'connected' ? (
            <div class="drive-row">
              <span>Saving to the Cradle folder in your Google Drive.</span>
              <button type="button" onClick={() => model.signOut()}>
                Sign Out
              </button>
            </div>
          ) : (
            <div class="drive-row">
              <span>{drive.state === 'needs-sign-in' ? 'Signed out after an hour, as Google requires. Sign in to send what changed since.' : 'Keep backups and your To Do list in a Cradle folder in your Google Drive.'}</span>
              <button type="button" onClick={() => model.signIn()}>
                Sign In…
              </button>
            </div>
          )}
          {drive.error && <p class="error">{drive.error}</p>}
        </fieldset>
      </div>
    </Frame>
  );
}
