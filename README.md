# palm-web-sync

HotSync a Palm OS handheld from the browser, with era themes and Google Drive storage.

The app's working title is **Cradle**. It runs entirely in the browser: it talks
to the handheld over WebUSB or Web Serial, keeps its data in the browser
(IndexedDB), and can also keep it in a folder in the user's Google Drive. There
is no server of its own. It is built as a static site.

What it does today:

- **HotSync** with a handheld over USB or a serial port: a progress window, and a
  log of every HotSync.
- **Install queue**: drop `.prc` and `.pdb` files; they install at the next HotSync.
- **Backups**: every HotSync copies the handheld's databases, and any backup file
  can be downloaded again.
- **To Do**: the handheld's To Do list, with categories, completed items, an edit
  pane (priority 1 to 5, due date, category, private, note, completed), rows
  changed since the last HotSync marked, and a two-way merge with the handheld.
- **Themes**, picked in Preferences: Windows 98, Platinum (classic Mac OS) and
  Plain web. Calendar, Address and Memo appear as folders for a later version.

Talking to the handheld needs a Chromium browser (Chrome, Edge, Opera), which
has WebUSB and Web Serial. Other browsers can open the app and its data, but not
a handheld.

![The To Do list in the Windows 98 theme](docs/renders/win98-todo.png)

## Working in this repo

```sh
npm install
npm run dev          # http://localhost:5173, your real (empty) data
                     # http://localhost:5173/?demo  sample data and a simulated handheld
npm test             # unit tests (Vitest)
npm run typecheck
npm run build        # static site in dist/
npm run render       # screenshots of every view in every theme, to docs/renders/
```

`npm run render` uses Playwright with the installed Google Chrome, or the
Chromium from `npx playwright install chromium`.

Demo mode (`?demo`) keeps nothing; it seeds sample data in memory and offers a
"Demo Handheld" in the HotSync window. The URL can also open a theme, view or
window directly (`&theme=platinum&view=install&hotsync=syncing&prefs`), which is
how the renders are made.

Where things live:

- `src/core/`: everything that is not UI, and all the unit tests.
  - `pdb.ts`: reading and writing `.pdb` and `.prc` files.
  - `todo/`: the To Do record format (`codec.ts`), the desktop model and the
    two-way merge (`merge.ts`).
  - `sync/`: the handheld interface (`device.ts`), a HotSync run (`hotsync.ts`),
    the real handheld through palm-sync (`palm-sync-session.ts`) and an
    in-memory fake (`fake-handheld.ts`) for tests and the demo.
  - `storage/`: the one storage interface, with IndexedDB, Google Drive and the
    mirrored store that combines them; Google sign-in.
  - `desktop.ts`: the file layout per handheld user.
- `src/app/`: app state and actions (`model.ts`), demo data (`demo.ts`).
- `src/ui/`: components. `theme.tsx` defines a theme; `shared/` holds the
  components every theme starts from; `themes/<id>/` holds each theme's own
  components and stylesheet; `themes/registry.ts` lists the themes.
- `vendor/palm-sync/`: the HotSync protocol library, vendored. Its README says why
  and how to rebuild it.
- `scripts/`: the render script and the palm-sync vendoring script.

### Themes

A theme is a set of components plus a stylesheet scoped to its class. It takes
the shared components and replaces the ones its era laid out differently. The
Windows 98 theme supplies its own window shell; Platinum supplies its own shell,
To Do view, editor and window frame; Plain web supplies its own shell, To Do
view, editor and window frame. To add one, make `src/ui/themes/<id>/`, add it to
`registry.ts`, and add its id to `ThemeId` in `src/app/model.ts`.

## Google Drive

Drive is optional. Without it everything stays in the browser. To turn it on,
the owner of a deployment creates an OAuth client in Google Cloud:

1. Create or pick a Google Cloud project, and enable the **Google Drive API**.
2. Set up the **OAuth consent screen** (Google Auth Platform): user type
   External, app name "Cradle", and add the scope
   `https://www.googleapis.com/auth/drive.file`. While the app is in Testing,
   add each Google account that will use it as a test user.
3. Create credentials: **OAuth client ID**, application type **Web application**.
   - Authorized JavaScript origins: `http://localhost:5173` (and
     `http://localhost:4173` for `npm run preview`), plus the deployed origin,
     such as `https://<project>.pages.dev` and any custom domain.
   - Authorized redirect URIs: none. The app uses Google Identity Services'
     token model, which needs only the origins.
4. Put the client ID in `.env.local` (see `.env.example`) for local work, and in
   the `VITE_GOOGLE_CLIENT_ID` build variable of the deployment.

With the `drive.file` scope the app sees only the files it creates. It keeps
them in a "Cradle" folder at the top of the user's Drive. Access tokens last
about an hour and there is no refresh token without a server, so after an hour
the app asks the user to sign in again from Preferences. Changes made meanwhile
are kept in the browser and sent after sign-in.

## Deploying to Cloudflare Pages

Not deployed yet. When it is, connect the repo in Cloudflare Pages with:

- Build command: `npm run build`
- Build output directory: `dist`
- Environment variable: `VITE_GOOGLE_CLIENT_ID` (optional, see above)
- Node version: 20 or later (`NODE_VERSION=20`)

The site is static and uses relative asset paths. WebUSB and Web Serial need a
secure context, which Pages provides over HTTPS.

## Credits and licenses

Cradle is released under the MIT License, in `LICENSE`.

- [palm-sync](https://github.com/jichu4n/palm-sync) by Chuan Ji, Apache License
  2.0, vendored in `vendor/palm-sync/` with its notices.
- [Atkinson Hyperlegible Next](https://github.com/googlefonts/atkinson-hyperlegible-next)
  and [Chivo](https://github.com/Omnibus-Type/Chivo), SIL Open Font License 1.1,
  self-hosted in `src/ui/fonts/` with their licenses.
- Icons are drawn for this project.

Palm OS and HotSync are trademarks of their owners. This project is not
affiliated with them.
