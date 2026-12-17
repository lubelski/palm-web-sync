// Builds palm-sync's browser bundle and gathers the licenses of every package
// that ends up inside it. Called by scripts/vendor-palm-sync.sh.
//
// Usage: node scripts/vendor-palm-sync-bundle.cjs <palm-sync checkout> <out dir>
'use strict';
const fs = require('fs');
const path = require('path');

const [srcDir, outDir] = process.argv.slice(2).map((p) => fs.realpathSync(path.resolve(p)));
const req = (name) => require(require.resolve(name, {paths: [srcDir]}));
const browserify = req('browserify');
const tsify = req('tsify');



const packageDirs = new Set();
function packageDirOf(file) {
  let dir = path.dirname(file);
  while (dir.startsWith(srcDir) && dir !== srcDir) {
    if (fs.existsSync(path.join(dir, 'package.json'))) return dir;
    dir = path.dirname(dir);
  }
  return null;
}

const b = browserify(path.join(srcDir, 'src/index-browser.ts'), {
  basedir: srcDir,
  debug: false,
  fullPaths: false,
  plugin: [[tsify, {forceConsistentCasingInFileNames: false}]],
  browserField: 'browserify',
  standalone: 'palm-sync',
});
b.on('file', (file) => {
  const dir = packageDirOf(file);
  if (dir) packageDirs.add(dir);
});
// Browserify's own shims (buffer, events, stream, ...) live in its
// node_modules too, so they are picked up by the same 'file' events.

const outFile = path.join(outDir, 'palm-sync.browser.js');
const out = fs.createWriteStream(outFile);
b.bundle()
  .on('error', (e) => {
    console.error(e);
    process.exit(1);
  })
  .pipe(out);

out.on('finish', () => {
  const sections = [];
  const sorted = [...packageDirs].sort();
  for (const dir of sorted) {
    const pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
    if (!pkg.name || !pkg.version) continue;
    const licenseFile = fs
      .readdirSync(dir)
      .find((f) => /^(licen[cs]e|copying)(\.|$)/i.test(f));
    const text = licenseFile
      ? fs.readFileSync(path.join(dir, licenseFile), 'utf8').trim()
      : `(No license file in the package. package.json says: ${JSON.stringify(pkg.license)})`;
    sections.push(`${pkg.name}@${pkg.version} (${JSON.stringify(pkg.license)})\n\n${text}`);
  }
  const names = new Set();
  const deduped = sections.filter((s) => {
    const key = s.split('\n')[0];
    if (names.has(key)) return false;
    names.add(key);
    return true;
  });
  fs.writeFileSync(
    path.join(outDir, 'THIRD_PARTY_LICENSES.txt'),
    'Licenses of the packages bundled into palm-sync.browser.js\n\n' +
      deduped.join('\n\n' + '-'.repeat(78) + '\n\n') +
      '\n'
  );
  const size = fs.statSync(outFile).size;
  console.log(`Wrote ${outFile} (${Math.round(size / 1024)} KB), ${deduped.length} packages`);
});
