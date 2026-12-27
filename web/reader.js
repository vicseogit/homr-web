// The page of the reader. In a frame it answers the page around it; opened by itself it reads the pictures chosen here.
//
//   to the frame     { homr: 'start' }                    get everything ready (a read does it too)
//                    { homr: 'read', id, image }          image: an ArrayBuffer with a PNG or a JPEG
//   from the frame   { homr: 'hello', able, why }         able: false on a browser it cannot work in, why: 'browser'
//                    { homr: 'progress', loaded, total }  bytes of the models, only while they come
//                    { homr: 'ready', gpu }
//                    { homr: 'done', id, xml, ms }
//                    { homr: 'fail', id, code, message }  id null: it could not start. code: 'browser' | 'network' | 'model' |
//                                                         'no_staves' | 'bad_image' | 'memory' | 'failed'
//
// Only a page of the same origin is listened to and answered. To stop a reading, or to give the memory back, take the
// frame away: nothing is left running.
const framed = window.parent !== window;
const able = 'Suspending' in WebAssembly && typeof Worker === 'function'; // JavaScript Promise Integration: Chrome and Edge 137+
let worker = null;
const tell = (m) => (framed ? window.parent.postMessage(m, location.origin) : show(m));

function start() {
  if (worker) return;
  worker = new Worker(new URL(`worker.js${location.search}`, import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }) => tell(data);
  worker.onerror = (e) => { e.preventDefault(); tell({ homr: 'fail', id: null, code: 'failed', message: String(e.message || 'worker') }); };
  worker.postMessage({ start: true });
}
function read(id, image) {
  if (!able) return tell({ homr: 'fail', id, code: 'browser', message: 'no WebAssembly.Suspending' });
  start();
  worker.postMessage({ id, image }, [image]);
}

if (framed) {
  window.addEventListener('message', ({ origin, source, data }) => {
    if (origin !== location.origin || source !== window.parent || !data?.homr) return;
    if (data.homr === 'start' && able) start();
    if (data.homr === 'read' && data.image instanceof ArrayBuffer) read(data.id, data.image);
  });
}

// ---- opened by itself -------------------------------------------------------------------------------------------
function show(m) {
  const log = document.getElementById('log');
  if (m.homr === 'progress') { log.textContent = `Models: ${Math.round(m.loaded / 1e6)} of ${Math.round(m.total / 1e6)} MB`; return; }
  if (m.homr === 'hello' && m.able) return;
  const line = { hello: 'This browser cannot do it: Chrome or Edge 137 or newer on a computer is needed.', ready: `Ready (${m.gpu || 'no graphics card'}).`,
    done: `${m.id}: read in ${(m.ms / 1000).toFixed(1)} s`, fail: `${m.id || 'Start'}: ${m.code}. ${m.message}` }[m.homr];
  log.textContent += `\n${line}`;
  if (m.homr !== 'done') return;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([m.xml], { type: 'application/vnd.recordare.musicxml+xml' }));
  a.download = `${m.id.replace(/\.\w+$/, '')}.musicxml`; a.textContent = a.download;
  document.getElementById('out').append(a, ' ');
}
document.getElementById('file').onchange = async (e) => { for (const f of e.target.files) read(f.name, await f.arrayBuffer()); };

tell({ homr: 'hello', able, why: able ? null : 'browser' });
