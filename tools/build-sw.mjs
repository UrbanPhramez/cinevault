// Erzeugt sw.js mit aktueller Dateiliste und Inhalts-Hash als Version.
// Aufruf nach jeder Änderung an App-Dateien: node tools/build-sw.mjs
import { readdirSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { createHash } from 'node:crypto';
const root = new URL('..', import.meta.url).pathname;
const include = ['index.html', 'manifest.webmanifest', 'css', 'js', 'vendor', 'data', 'icons'];
const skip = p => p.includes('vendor/ocr') || p.includes('icons/splash') || p.endsWith('source-icon.png') || p.endsWith('icon-1024.png') || p.endsWith('.DS_Store');
const files = [];
const walk = p => {
  const full = join(root, p);
  if (statSync(full).isDirectory()) for (const f of readdirSync(full).sort()) walk(join(p, f));
  else if (!skip(p)) files.push(p);
};
include.forEach(walk);
const hash = createHash('sha256');
for (const f of files) hash.update(f).update(readFileSync(join(root, f)));
hash.update(readFileSync(join(root, 'sw.template.js')));
const version = hash.digest('hex').slice(0, 12);
const list = ['./', ...files.map(f => './' + relative(root, join(root, f)))];
const tpl = readFileSync(join(root, 'sw.template.js'), 'utf8');
writeFileSync(join(root, 'sw.js'), tpl.replace('__VERSION__', version).replace('__PRECACHE__', JSON.stringify(list, null, 2)));
console.log(`sw.js: Version ${version}, ${list.length} Dateien`);
