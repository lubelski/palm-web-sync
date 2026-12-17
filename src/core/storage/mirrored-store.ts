/**
 * The store the app uses. Every write lands in the local store first, so the
 * app works offline and with no sign-in. When a remote store (Google Drive)
 * is attached, writes are copied to it too. A write the remote missed, for
 * example because the access token expired, is remembered and sent at the
 * next flush.
 */

import {FileStore, readJson, writeJson} from './store';

const PENDING_PATH = '.pending-uploads.json';

export type RemoteState = 'none' | 'connected' | 'needs-sign-in' | 'error';

export class MirroredStore implements FileStore {
  private remote: FileStore | null = null;
  private listeners = new Set<() => void>();
  state: RemoteState = 'none';
  lastError: string | null = null;
  lastSaved: Date | null = null;

  constructor(readonly local: FileStore) {}

  onChange(fn: () => void) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit() {
    for (const fn of this.listeners) fn();
  }

  /** Attaches or detaches the remote store, and brings the two up to date. */
  async attach(remote: FileStore | null): Promise<void> {
    this.remote = remote;
    this.state = remote ? 'connected' : 'none';
    this.lastError = null;
    this.emit();
    if (remote) await this.reconcile();
  }

  private async pending(): Promise<string[]> {
    return readJson<string[]>(this.local, PENDING_PATH, []);
  }

  private async setPending(paths: string[]) {
    await writeJson(this.local, PENDING_PATH, [...new Set(paths)].sort());
  }

  private failed(e: unknown) {
    const message = e instanceof Error ? e.message : String(e);
    this.state = e instanceof Error && e.name === 'DriveAuthError' ? 'needs-sign-in' : 'error';
    this.lastError = message;
    this.emit();
  }

  private async push(path: string): Promise<boolean> {
    if (!this.remote || this.state !== 'connected') return false;
    try {
      const data = await this.local.read(path);
      if (data) await this.remote.write(path, data);
      else await this.remote.remove(path);
      this.lastSaved = new Date();
      this.emit();
      return true;
    } catch (e) {
      this.failed(e);
      return false;
    }
  }

  /**
   * Copies files that exist only in the remote down, then sends every write
   * the remote has not seen yet.
   */
  async reconcile(): Promise<void> {
    if (!this.remote) return;
    try {
      const [remotePaths, localPaths] = await Promise.all([this.remote.list(''), this.local.list('')]);
      const localSet = new Set(localPaths);
      for (const path of remotePaths) {
        if (!localSet.has(path) && path !== PENDING_PATH) {
          const data = await this.remote.read(path);
          if (data) await this.local.write(path, data);
        }
      }
      const remoteSet = new Set(remotePaths);
      const missing = localPaths.filter((p) => p !== PENDING_PATH && !remoteSet.has(p));
      await this.setPending([...(await this.pending()), ...missing]);
    } catch (e) {
      this.failed(e);
      return;
    }
    await this.flush();
  }

  /** Sends writes the remote missed. Returns how many are still waiting. */
  async flush(): Promise<number> {
    const waiting = await this.pending();
    const left: string[] = [];
    for (const path of waiting) {
      if (!(await this.push(path))) left.push(path);
    }
    await this.setPending(left);
    return left.length;
  }

  async read(path: string): Promise<Uint8Array | null> {
    return this.local.read(path);
  }

  async write(path: string, data: Uint8Array): Promise<void> {
    await this.local.write(path, data);
    if (!(await this.push(path))) {
      await this.setPending([...(await this.pending()), path]);
    }
  }

  async remove(path: string): Promise<void> {
    await this.local.remove(path);
    if (!(await this.push(path))) {
      await this.setPending([...(await this.pending()), path]);
    }
  }

  async list(prefix: string): Promise<string[]> {
    return (await this.local.list(prefix)).filter((p) => p !== PENDING_PATH);
  }
}
