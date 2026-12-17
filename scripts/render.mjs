// Screenshots of the main views in every theme, from demo data, written to
// docs/renders/. Uses headless Chromium through Playwright.
//
//   npm run render
//
// Playwright needs a Chromium. It uses an installed Google Chrome if there is
// one; otherwise run `npx playwright install chromium` once.
import {mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {createServer} from 'vite';
import {chromium} from 'playwright';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'docs', 'renders');

const THEMES = ['win98', 'platinum', 'plain'];
const SHOTS = [
  {name: 'todo', query: 'view=todo&select=second'},
  {name: 'install', query: 'view=install'},
  {name: 'backups', query: 'view=backups'},
  {name: 'log', query: 'view=log'},
  {name: 'hotsync-ready', query: 'view=todo&hotsync=ready'},
  {name: 'hotsync-syncing', query: 'view=todo&hotsync=syncing'},
  {name: 'hotsync-done', query: 'view=todo&hotsync=done'},
  {name: 'preferences', query: 'view=todo&prefs'},
];

async function launch() {
  try {
    return await chromium.launch({channel: 'chrome'});
  } catch {
    return await chromium.launch();
  }
}

const server = await createServer({root, logLevel: 'error', server: {port: 0}});
await server.listen();
const address = server.httpServer.address();
const base = `http://localhost:${address.port}/`;

await mkdir(outDir, {recursive: true});
const browser = await launch();
const page = await browser.newPage({viewport: {width: 1000, height: 660}, deviceScaleFactor: 1});
page.on('pageerror', (e) => console.error('page error:', e.message));

try {
  for (const theme of THEMES) {
    for (const shot of SHOTS) {
      await page.goto(`${base}?demo&theme=${theme}&${shot.query}`);
      await page.waitForSelector('.app');
      await page.evaluate(() => document.fonts.ready);
      const file = path.join(outDir, `${theme}-${shot.name}.png`);
      await page.screenshot({path: file});
      console.log(path.relative(root, file));
    }
  }
} finally {
  await browser.close();
  await server.close();
}
