// The parts of the models and the list of them.
//   node tools/models.mjs <folder with the changed .onnx files> <folder with the originals> <address of the parts> [another one]
// Writes models/<file>.partN (at most 16 MB each: jsDelivr takes files up to 20 MB from GitHub) and web/models.json.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROLES, roleOf, wrong } from '../web/models.js';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'), PART = 16e6, HOMR = '1.0.0';
const [mine, theirs, ...at] = process.argv.slice(2);
const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : p.endsWith('.onnx') ? [p] : []; });
const hash = (b) => createHash('sha256').update(b).digest('hex');
const originals = Object.fromEntries(walk(theirs).map((p) => [basename(p), hash(readFileSync(p))]));
const out = join(ROOT, 'models'); rmSync(out, { recursive: true, force: true }); mkdirSync(out);
const models = {};
for (const path of walk(mine)) {
  const file = basename(path), role = roleOf(file), bytes = readFileSync(path), parts = [];
  for (let i = 0; i * PART < bytes.length; i++) { const name = `${file}.part${i + 1}`; writeFileSync(join(out, name), bytes.subarray(i * PART, (i + 1) * PART)); parts.push(name); }
  const pair = /model_(\d+)-/.exec(file)?.[1];
  models[role] = { file, version: `homr ${HOMR}`, size: bytes.length, sha256: hash(bytes), original: originals[file], at, parts, ...(pair && { pair }) };
}
const list = { license: 'CC BY-SA 4.0', credit: 'homr model weights by the homr contributors, https://github.com/liebharc/homr, licensed under CC BY-SA 4.0; changed, see README.md', models: Object.fromEntries(ROLES.map((r) => [r, models[r]])) };
const bad = wrong(list); if (bad) throw new Error(bad);
writeFileSync(join(ROOT, 'web/models.json'), `${JSON.stringify(list, null, 1)}\n`);
console.log(Object.values(models).map((m) => `${m.file} ${m.size} ${m.parts.length}`).join('\n'));
