import {describe, expect, it} from 'vitest';
import {MirroredStore} from '../storage/mirrored-store';
import {FileStore, MemoryStore} from '../storage/store';
import {DriveAuthError} from '../storage/drive-store';

const bytes = (s: string) => new TextEncoder().encode(s);

class FlakyStore extends MemoryStore implements FileStore {
  failing = false;
  override async write(path: string, data: Uint8Array) {
    if (this.failing) throw new DriveAuthError();
    return super.write(path, data);
  }
}

describe('MirroredStore', () => {
  it('works with no remote', async () => {
    const store = new MirroredStore(new MemoryStore());
    await store.write('a.json', bytes('1'));
    expect(await store.read('a.json')).toEqual(bytes('1'));
    expect(await store.list('')).toEqual(['a.json']);
  });

  it('uploads earlier local writes when a remote is attached', async () => {
    const store = new MirroredStore(new MemoryStore());
    await store.write('users/x/todo.json', bytes('1'));
    const remote = new MemoryStore();
    await store.attach(remote);
    expect(await remote.read('users/x/todo.json')).toEqual(bytes('1'));
  });

  it('downloads files only the remote has', async () => {
    const remote = new MemoryStore();
    await remote.write('users/x/backups/b/manifest.json', bytes('{}'));
    const store = new MirroredStore(new MemoryStore());
    await store.attach(remote);
    expect(await store.read('users/x/backups/b/manifest.json')).toEqual(bytes('{}'));
  });

  it('remembers writes made while the token was expired and sends them later', async () => {
    const remote = new FlakyStore();
    const store = new MirroredStore(new MemoryStore());
    await store.attach(remote);
    remote.failing = true;
    await store.write('a.json', bytes('2'));
    expect(store.state).toBe('needs-sign-in');
    expect(await remote.read('a.json')).toBeNull();
    remote.failing = false;
    await store.attach(remote);
    expect(await remote.read('a.json')).toEqual(bytes('2'));
    expect(store.state).toBe('connected');
  });
});
