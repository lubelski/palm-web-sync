import {ComponentChildren} from 'preact';
import {useRef, useState} from 'preact/hooks';
import {useApp, useModel} from '../../app/context';
import {InstallIcon} from './icons';
import {formatDateTime, formatSize, plural} from './format';

/** Reads dropped or picked files and adds them to the install queue. */
export function useAddFiles() {
  const model = useModel();
  return async (files: FileList | File[] | null) => {
    if (!files) return;
    const list = await Promise.all([...files].map(async (f) => ({name: f.name, bytes: new Uint8Array(await f.arrayBuffer())})));
    await model.addFiles(list);
  };
}

/** A hidden file input; the returned function opens the file picker. */
export function useFilePicker(): [() => void, ComponentChildren] {
  const ref = useRef<HTMLInputElement>(null);
  const add = useAddFiles();
  const input = (
    <input
      ref={ref}
      type="file"
      accept=".prc,.pdb,.pqa"
      multiple
      hidden
      onChange={async (e) => {
        const el = e.target as HTMLInputElement;
        await add(el.files);
        el.value = '';
      }}
    />
  );
  return [() => ref.current?.click(), input];
}

export function DropZone({children}: {children: ComponentChildren}) {
  const add = useAddFiles();
  const [over, setOver] = useState(false);
  return (
    <div
      class={`drop-zone ${over ? 'over' : ''}`}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        void add(e.dataTransfer?.files ?? null);
      }}
    >
      {children}
    </div>
  );
}

export function InstallTable() {
  const [state, model] = useApp();
  return (
    <div class="table-wrap">
      <table class="grid install-table">
        <thead>
          <tr>
            <th>Name</th>
            <th>Kind</th>
            <th>Size</th>
            <th>From</th>
          </tr>
        </thead>
        <tbody>
          {state.queue.map((e) => (
            <tr key={e.id} class={e.id === state.selectedQueueId ? 'selected' : ''} onClick={() => model.selectQueued(e.id)}>
              <td>{e.name}</td>
              <td>
                {e.kind} (.{e.extension})
              </td>
              <td>{formatSize(e.size)}</td>
              <td>{e.fileName}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** The default install view: the queue, then a drop area. */
export function InstallView() {
  const [state, model] = useApp();
  const [pick, input] = useFilePicker();
  return (
    <div class="view install-view">
      <div class="view-header">
        <h2>Install Queue</h2>
        <span class="view-note">Goes to the handheld at the next HotSync</span>
      </div>
      <DropZone>
        <InstallTable />
        <div class="drop-hint">
          <InstallIcon size={36} />
          <p>
            Drop .prc or .pdb files here, or{' '}
            <button type="button" class="link" onClick={pick}>
              choose files
            </button>
            .
          </p>
          <p class="error" role="status">
            {state.queueError ?? ' '}
          </p>
          <div class="buttons">
            <button type="button" disabled={!state.selectedQueueId} onClick={() => state.selectedQueueId && model.removeQueued(state.selectedQueueId)}>
              Remove from Queue
            </button>
          </div>
        </div>
        {input}
      </DropZone>
    </div>
  );
}

function download(name: string, bytes: Uint8Array) {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], {type: 'application/octet-stream'}));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function BackupsView() {
  const [state, model] = useApp();
  const selected = state.backups.find((b) => b.at === state.selectedBackup) ?? state.backups[0] ?? null;
  const where = state.drive.state === 'connected' ? 'In this browser and Google Drive' : 'In this browser';
  return (
    <div class="view backups-view">
      <div class="view-header">
        <h2>Backups</h2>
        <span class="view-note">{where}</span>
      </div>
      <div class="split">
        <div class="table-wrap">
          <table class="grid">
            <thead>
              <tr>
                <th>Taken</th>
                <th>Databases</th>
                <th>Size</th>
              </tr>
            </thead>
            <tbody>
              {state.backups.map((b) => (
                <tr key={b.at} class={b.at === selected?.at ? 'selected' : ''} onClick={() => model.selectBackup(b.at)}>
                  <td>{formatDateTime(b.at, state.today)}</td>
                  <td>{b.databases.length}</td>
                  <td>{formatSize(b.databases.reduce((n, d) => n + d.size, 0))}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {state.backups.length === 0 && <p class="empty-note">No backups yet. Each HotSync backs up the handheld.</p>}
        </div>
        <div class="table-wrap">
          <table class="grid">
            <thead>
              <tr>
                <th>Database</th>
                <th>Size</th>
                <th aria-label="Download" />
              </tr>
            </thead>
            <tbody>
              {selected?.databases.map((d) => (
                <tr key={d.file}>
                  <td>{d.name}</td>
                  <td>{formatSize(d.size)}</td>
                  <td>
                    <button
                      type="button"
                      class="link"
                      onClick={async () => {
                        const bytes = await model.backupFile(selected, d.file);
                        if (bytes) download(d.file, bytes);
                      }}
                    >
                      Download
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export function LogView() {
  const [state] = useApp();
  return (
    <div class="view log-view">
      <div class="view-header">
        <h2>HotSync Log</h2>
        <span class="view-note">{plural(state.log.length, 'HotSync')}</span>
      </div>
      <div class="log-list">
        {state.log.length === 0 && <p class="empty-note">No HotSyncs yet.</p>}
        {state.log.map((entry) => (
          <section class={`log-entry ${entry.ok ? '' : 'failed'}`} key={entry.at}>
            <h3>
              {formatDateTime(entry.at, state.today)} · {entry.title}
            </h3>
            <ul>
              {entry.lines.map((l) => (
                <li>{l}</li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
