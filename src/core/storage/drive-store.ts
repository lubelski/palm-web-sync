/**
 * Keeps files in the user's Google Drive, under a folder the app creates
 * ("Cradle" by default). With the drive.file scope the app sees only files it
 * created, so it never reads anything else in the user's Drive.
 *
 * Each path segment is a Drive folder; the last segment is a file.
 */

import {FileStore} from './store';

const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';
const FOLDER = 'application/vnd.google-apps.folder';

/** Raised when the access token is missing or expired; the user must sign in again. */
export class DriveAuthError extends Error {
  constructor() {
    super('Google Drive needs you to sign in again.');
    this.name = 'DriveAuthError';
  }
}

export type TokenSource = () => string | null;
type Fetch = typeof fetch;

interface DriveFile {
  id: string;
  name: string;
  mimeType: string;
}

function quote(s: string) {
  return `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
}

export class DriveStore implements FileStore {
  private ids = new Map<string, string>();

  constructor(
    private readonly token: TokenSource,
    private readonly rootName = 'Cradle',
    private readonly fetchFn: Fetch = (...args) => fetch(...args)
  ) {}

  private async call(url: string, init: RequestInit = {}): Promise<Response> {
    const token = this.token();
    if (!token) throw new DriveAuthError();
    const res = await this.fetchFn(url, {...init, headers: {...(init.headers ?? {}), Authorization: `Bearer ${token}`}});
    if (res.status === 401) throw new DriveAuthError();
    if (!res.ok && res.status !== 404) throw new Error(`Google Drive answered ${res.status} ${res.statusText}`);
    return res;
  }

  private async children(parentId: string, name?: string): Promise<DriveFile[]> {
    const out: DriveFile[] = [];
    let pageToken = '';
    do {
      const q = [`${quote(parentId)} in parents`, 'trashed = false', ...(name ? [`name = ${quote(name)}`] : [])].join(' and ');
      const params = new URLSearchParams({q, fields: 'nextPageToken, files(id, name, mimeType)', pageSize: '1000', spaces: 'drive'});
      if (pageToken) params.set('pageToken', pageToken);
      const res = await this.call(`${API}/files?${params}`);
      const body = await res.json();
      out.push(...(body.files ?? []));
      pageToken = body.nextPageToken ?? '';
    } while (pageToken);
    return out;
  }

  private async createFolder(name: string, parentId: string | null): Promise<string> {
    const res = await this.call(`${API}/files?fields=id`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({name, mimeType: FOLDER, ...(parentId ? {parents: [parentId]} : {})}),
    });
    return (await res.json()).id;
  }

  private async rootId(): Promise<string> {
    const cached = this.ids.get('');
    if (cached) return cached;
    const params = new URLSearchParams({
      q: `name = ${quote(this.rootName)} and mimeType = '${FOLDER}' and 'root' in parents and trashed = false`,
      fields: 'files(id)',
      spaces: 'drive',
    });
    const res = await this.call(`${API}/files?${params}`);
    const found = (await res.json()).files?.[0]?.id;
    const id = found ?? (await this.createFolder(this.rootName, 'root'));
    this.ids.set('', id);
    return id;
  }

  /** The folder id for a folder path, creating folders when asked. */
  private async folderId(segments: string[], create: boolean): Promise<string | null> {
    let id = await this.rootId();
    let path = '';
    for (const seg of segments) {
      path = path ? `${path}/${seg}` : seg;
      const cached = this.ids.get(path);
      if (cached) {
        id = cached;
        continue;
      }
      const found = (await this.children(id, seg)).find((f) => f.mimeType === FOLDER);
      if (found) id = found.id;
      else if (create) id = await this.createFolder(seg, id);
      else return null;
      this.ids.set(path, id);
    }
    return id;
  }

  private split(path: string) {
    const segments = path.split('/').filter(Boolean);
    return {folders: segments.slice(0, -1), name: segments[segments.length - 1]};
  }

  private async fileId(path: string): Promise<string | null> {
    const {folders, name} = this.split(path);
    const parent = await this.folderId(folders, false);
    if (!parent) return null;
    return (await this.children(parent, name)).find((f) => f.mimeType !== FOLDER)?.id ?? null;
  }

  async read(path: string): Promise<Uint8Array | null> {
    const id = await this.fileId(path);
    if (!id) return null;
    const res = await this.call(`${API}/files/${id}?alt=media`);
    if (res.status === 404) return null;
    return new Uint8Array(await res.arrayBuffer());
  }

  async write(path: string, data: Uint8Array): Promise<void> {
    const {folders, name} = this.split(path);
    const parent = (await this.folderId(folders, true))!;
    const existing = (await this.children(parent, name)).find((f) => f.mimeType !== FOLDER);
    const body = new Blob([data as BlobPart], {type: 'application/octet-stream'});
    if (existing) {
      await this.call(`${UPLOAD}/files/${existing.id}?uploadType=media`, {method: 'PATCH', body});
      return;
    }
    const form = new FormData();
    form.append('metadata', new Blob([JSON.stringify({name, parents: [parent]})], {type: 'application/json'}));
    form.append('file', body);
    await this.call(`${UPLOAD}/files?uploadType=multipart&fields=id`, {method: 'POST', body: form});
  }

  async remove(path: string): Promise<void> {
    const id = await this.fileId(path);
    if (id) await this.call(`${API}/files/${id}`, {method: 'DELETE'});
  }

  async list(prefix: string): Promise<string[]> {
    // Walk from the deepest folder the prefix names fully.
    const segments = prefix.split('/');
    const folderSegs = segments.slice(0, -1).filter(Boolean);
    const start = await this.folderId(folderSegs, false);
    if (!start) return [];
    const out: string[] = [];
    const walk = async (id: string, base: string) => {
      for (const f of await this.children(id)) {
        const path = base ? `${base}/${f.name}` : f.name;
        if (f.mimeType === FOLDER) {
          this.ids.set(path, f.id);
          if (path.startsWith(prefix) || prefix.startsWith(path + '/')) await walk(f.id, path);
        } else if (path.startsWith(prefix)) {
          out.push(path);
        }
      }
    };
    await walk(start, folderSegs.join('/'));
    return out.sort();
  }
}
