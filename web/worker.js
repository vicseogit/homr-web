// homr itself (its Python in Pyodide), its models in onnxruntime-web. One page at a time, everything on this computer.
// The page and its staves go to the video card here (the processor without one), the notes are written by the crew (crew.js).
//   ?nogpu  everything on the processor    ?crew=N  that many helpers    ?list=<address>  another models.json of this site
import { VENDOR, PYODIDE } from './cdn.js';
import { ROLES, Refused, openList, roleOf } from './models.js';

const P = new URL(location.href).searchParams;
const where = { segment: 'webgpu', encoder: 'webgpu', decoder: 'crew', numbers: 'wasm', relations: 'wasm', pieces: 'wasm' };
const say = (homr, data) => postMessage({ homr, ...data });
const now = () => performance.now();
let ort, py, open, hands; // hands: how many helpers; each keeps its own models in memory
const sessions = {};

// ---- the crew ---------------------------------------------------------------------------------------------------
const crew = [], queue = [], waiting = new Map(); let count = 0;
function next() {
  while (queue.length) {
    const free = crew.find((w) => !w.busy); if (!free) return;
    const job = queue.shift(); free.busy = true; waiting.set(job.id, { ...job, worker: free });
    free.postMessage({ id: job.id, role: job.role, feeds: job.feeds }, Object.values(job.feeds).map((v) => v.data.buffer));
  }
}
const ask = (role, feeds) => new Promise((done, fail) => { queue.push({ id: ++count, role, feeds, done, fail }); next(); });
const plain = (t) => ({ type: t.type, dims: [...t.dims], data: t.data.slice() });
const tensorOf = (v) => new ort.Tensor(v.type, v.data, v.dims);
async function hire(roles) { // each helper opens its own copy of the models it needs
  const shared = []; for (const role of roles) shared.push([role, await open(role)]);
  await Promise.all(Array.from({ length: hands }, async () => {
    const w = new Worker(new URL('crew.js', import.meta.url), { type: 'module' });
    w.onmessage = ({ data }) => {
      const job = waiting.get(data.id); waiting.delete(data.id);
      if (job.worker) { w.busy = false; next(); }
      if (data.error) job.fail(new Error(data.error)); else job.done(data);
    };
    w.onerror = (e) => { for (const [id, job] of waiting) { waiting.delete(id); job.fail(new Error(e.message || 'crew')); } };
    for (const [role, bytes] of shared) await new Promise((done, fail) => { waiting.set(++count, { done, fail }); w.postMessage({ id: count, open: role, bytes }); });
    crew.push(w);
  }));
}

// ---- what shim.py and fast.py call --------------------------------------------------------------------------------
self.nc = {
  tensor(type, bytes, dims) {
    const copy = bytes.slice();
    const data = type === 'int64' ? new BigInt64Array(copy.buffer) : new Float32Array(copy.buffer);
    return new ort.Tensor(type, data, [...dims]);
  },
  async data(t) { const d = await t.getData(); return new Uint8Array(d.buffer, d.byteOffset, d.byteLength); },
  async create(name) { await session(roleOf(name)); },
  run: (name, feeds, names) => run(roleOf(name), feeds, names),
  // one staff: its picture -> all its symbols at once. `encoded` is what the page waits for before it goes on to the next staff:
  // the video card, which works only while Python waits; the crew needs a moment to be handed the work.
  staff(picture) {
    const seen = run('encoder', { input: picture });
    return { encoded: where.encoder === 'crew' ? new Promise((ok) => setTimeout(ok)) : seen.then(() => 0), symbols: seen.then(([context]) => symbols(context)) };
  },
};
async function session(role) {
  if (sessions[role] || where[role] === 'crew') return;
  sessions[role] = await ort.InferenceSession.create(await open(role), { executionProviders: [where[role]], graphOptimizationLevel: 'all', logSeverityLevel: 3 });
}
async function run(role, feeds, names) {
  if (where[role] === 'crew') { // a batch is cut into its pictures, one a helper
    const [key, all] = Object.entries(feeds)[0], n = all.dims[0], size = all.data.length / n;
    const parts = await Promise.all(Array.from({ length: n }, (_, i) => ask(role, { [key]: { type: all.type, dims: [1, ...all.dims.slice(1)], data: all.data.slice(i * size, (i + 1) * size) } })));
    const first = Object.values(parts[0].out)[0], data = new Float32Array(first.data.length * n);
    parts.forEach((p, i) => data.set(Object.values(p.out)[0].data, i * first.data.length));
    return [new ort.Tensor('float32', data, [n, ...first.dims.slice(1)])];
  }
  const s = sessions[role], res = await s.run(feeds, names ? [...names] : s.outputNames);
  return (names ? [...names] : s.outputNames).map((n) => res[n]);
}
async function symbols(context) {
  const { out } = await ask('decoder', { context: plain(context) });
  return { tokens: tensorOf(out.tokens), centers: tensorOf(out.centers) };
}

// ---- getting ready --------------------------------------------------------------------------------------------------
// The first run on a video card builds its programs: a white page and a white staff before the visitor's.
async function warm() {
  const white = (dims) => new ort.Tensor('float32', new Float32Array(dims.reduce((a, b) => a * b)).fill(1), dims);
  if (where.segment === 'webgpu') await run('segment', { input: white([8, 3, 320, 320]) });
  if (where.encoder === 'webgpu') await run('encoder', { input: white([1, 1, 256, 1280]) });
}
async function get(file) {
  const res = await fetch(new URL(file, import.meta.url)).catch(() => null);
  if (!res?.ok) throw new Refused('network', file);
  return res;
}
async function python() {
  const { loadPyodide } = await import('./vendor/pyodide.mjs');
  const p = await loadPyodide({ indexURL: VENDOR, packageBaseUrl: PYODIDE });
  const got = await p.loadPackage(['numpy', 'opencv-python', 'pillow', 'typing-extensions'], { messageCallback() {}, errorCallback() {} });
  if (got.length < 4) throw new Refused('network', 'the Python packages');
  for (const [path, text] of Object.entries(await (await get('homr.json')).json())) {
    const full = `/lib/homr/${path}`; p.FS.mkdirTree(full.slice(0, full.lastIndexOf('/'))); p.FS.writeFile(full, text);
  }
  p.runPython(await (await get('shim.py')).text());
  await p.runPythonAsync(`
import sys, os, js
sys.path.insert(0, '/lib')
from homr.main import process_image, ProcessingConfig
from homr.music_xml_generator import XmlGeneratorArguments
from homr import staff_relations, number_recognition
for p in (staff_relations.model_path, staff_relations.horizontal_model_path, number_recognition.model_path):
    os.makedirs(os.path.dirname(p), exist_ok=True); open(p, 'wb').close()  # homr asks whether the file is there; the bytes are in JavaScript
${await (await get('fast.py')).text()}
def read(path):
    return process_image(path, ProcessingConfig(False, False, False, False, -1, False, False, False, False), XmlGeneratorArguments(None, None, None))
`);
  return p;
}
async function start() {
  const gpu = self.navigator.gpu && !P.has('nogpu') ? await navigator.gpu.requestAdapter().catch(() => null) : null;
  if (!gpu) where.segment = where.encoder = 'crew'; // no WebGPU: everything on the processor
  hands = Number(P.get('crew') || Math.min(gpu ? 2 : 4, Math.max(1, (navigator.hardwareConcurrency || 4) >> 1)));
  const list = new URL(P.get('list') || 'models.json', import.meta.url);
  if (list.origin !== location.origin) throw new Refused('model', 'a list of another site');
  open = await openList(list, (loaded, total) => say('progress', { loaded, total }));
  ort = await import('./vendor/ort.webgpu.min.mjs');
  ort.env.wasm.wasmPaths = VENDOR; ort.env.wasm.numThreads = 1;
  const models = async () => { await hire(ROLES.filter((r) => where[r] === 'crew')); for (const r of ROLES) await session(r); };
  [py] = await Promise.all([python(), models()]);
  await warm();
  say('ready', { gpu: gpu ? `${gpu.info?.vendor} ${gpu.info?.architecture}`.trim() : null });
}

// ---- reading ------------------------------------------------------------------------------------------------------
function codeOf(e) {
  const text = String(e?.message || e);
  if (e instanceof Refused) return e.code;
  if (/NoStaffDetectedError/.test(text)) return 'no_staves';
  if (/Failed to read|UnidentifiedImage|file format is not supported/.test(text)) return 'bad_image';
  if (/MemoryError|out of memory|Array buffer allocation|memory access/i.test(text)) return 'memory';
  if (/Failed to fetch|NetworkError|dynamically imported/.test(text)) return 'network';
  return 'failed';
}
const last = (e) => String(e?.message || e).trim().split('\n').pop().slice(0, 300);

let opened = null, turn = Promise.resolve();
const ready = () => (opened ||= start().catch((e) => { say('fail', { id: null, code: codeOf(e), message: last(e) }); throw e; }));
async function read({ id, image }) {
  await ready();
  const t = now();
  try {
    py.FS.writeFile('/page.png', new Uint8Array(image)); // a JPEG too: the kind is seen in the bytes
    await py.runPythonAsync(`read('/page.png')`);
    say('done', { id, xml: py.FS.readFile('/page.musicxml', { encoding: 'utf8' }), ms: Math.round(now() - t) });
  } catch (e) { say('fail', { id, code: codeOf(e), message: last(e) }); }
  try { py.FS.unlink('/page.musicxml'); } catch { /* it was not written */ }
}
self.onmessage = ({ data }) => {
  if (data.start) ready().catch(() => {});
  else turn = turn.then(() => read(data)).catch(() => {});
};
