// homr's Python as one file for the page: node tools/bundle.mjs  ->  web/homr.json
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const walk = (at = '') => readdirSync(join(ROOT, 'homr', at)).sort().flatMap((f) => { const p = at ? `${at}/${f}` : f; return statSync(join(ROOT, 'homr', p)).isDirectory() ? walk(p) : [p]; });
const files = walk().filter((f) => /\.(py|json)$/.test(f));
writeFileSync(join(ROOT, 'web/homr.json'), JSON.stringify(Object.fromEntries(files.map((f) => [f, readFileSync(join(ROOT, 'homr', f), 'utf8')]))));
console.log(`${files.length} files`);
