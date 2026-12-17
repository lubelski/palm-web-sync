/**
 * Google sign-in for Drive, with Google Identity Services' token model. There
 * is no backend, so there is no refresh token: an access token lasts about an
 * hour, and after that the user signs in again from the app. Writes made in
 * the meantime are kept locally and sent after sign-in (see MirroredStore).
 *
 * The OAuth client ID comes from VITE_GOOGLE_CLIENT_ID at build time. Without
 * it, Drive is unavailable and the app keeps everything in the browser.
 */

export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const GIS_SRC = 'https://accounts.google.com/gsi/client';

interface TokenResponse {
  access_token?: string;
  expires_in?: number | string;
  error?: string;
  error_description?: string;
}

interface TokenClient {
  requestAccessToken(opts?: {prompt?: string}): void;
}

declare global {
  interface Window {
    google?: {
      accounts: {
        oauth2: {
          initTokenClient(config: {
            client_id: string;
            scope: string;
            callback: (r: TokenResponse) => void;
            error_callback?: (e: {type: string; message?: string}) => void;
          }): TokenClient;
          revoke(token: string, done?: () => void): void;
        };
      };
    };
  }
}

export function googleClientId(): string | null {
  const id = (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined)?.trim();
  return id ? id : null;
}

let scriptPromise: Promise<void> | null = null;
function loadScript(): Promise<void> {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  if (!scriptPromise) {
    scriptPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = GIS_SRC;
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => {
        scriptPromise = null;
        reject(new Error('Could not load Google sign-in. Check your connection.'));
      };
      document.head.appendChild(s);
    });
  }
  return scriptPromise;
}

export class GoogleAuth {
  private token: string | null = null;
  private expiresAt = 0;
  private client: TokenClient | null = null;
  private pending: {resolve: () => void; reject: (e: Error) => void} | null = null;

  constructor(readonly clientId: string) {}

  /** Load the sign-in library ahead of time so the sign-in click opens the popup directly. */
  prepare(): Promise<void> {
    return loadScript().then(() => {
      if (this.client) return;
      this.client = window.google!.accounts.oauth2.initTokenClient({
        client_id: this.clientId,
        scope: DRIVE_SCOPE,
        callback: (r) => {
          const p = this.pending;
          this.pending = null;
          if (r.error || !r.access_token) {
            p?.reject(new Error(r.error_description || r.error || 'Sign-in did not finish.'));
            return;
          }
          this.token = r.access_token;
          // Treat the token as expired a minute early.
          this.expiresAt = Date.now() + (Number(r.expires_in ?? 3600) - 60) * 1000;
          p?.resolve();
        },
        error_callback: (e) => {
          const p = this.pending;
          this.pending = null;
          p?.reject(new Error(e.message || (e.type === 'popup_closed' ? 'The sign-in window was closed.' : 'Sign-in did not finish.')));
        },
      });
    });
  }

  /** Must be called from a click. Opens Google's consent or account popup. */
  async signIn(): Promise<void> {
    await this.prepare();
    return new Promise((resolve, reject) => {
      this.pending = {resolve, reject};
      this.client!.requestAccessToken({prompt: this.token ? '' : 'consent'});
    });
  }

  signOut() {
    if (this.token) window.google?.accounts.oauth2.revoke(this.token);
    this.token = null;
    this.expiresAt = 0;
  }

  /** The current token, or null when there is none or it has expired. */
  currentToken = (): string | null => (this.token && Date.now() < this.expiresAt ? this.token : null);

  get signedIn() {
    return this.currentToken() !== null;
  }
}
