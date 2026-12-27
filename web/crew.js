// One helper of the crew: onnxruntime on the processor, one thread, so no shared memory and no special headers.
// The staves of a page do not depend on each other, so each helper reads one; without WebGPU it also takes the pieces of the page.
import { VENDOR } from './cdn.js';
let ort; const sessions = {};
self.onmessage = async ({ data: d }) => {
  try {
    if (d.open) {
      if (!ort) { ort = await import('./vendor/ort.wasm.min.mjs'); ort.env.wasm.wasmPaths = VENDOR; ort.env.wasm.numThreads = 1; }
      sessions[d.open] = await ort.InferenceSession.create(d.bytes, { executionProviders: ['wasm'], graphOptimizationLevel: 'all', logSeverityLevel: 3 });
      return postMessage({ id: d.id });
    }
    const t = performance.now(), feeds = {};
    for (const [k, v] of Object.entries(d.feeds)) feeds[k] = new ort.Tensor(v.type, v.data, v.dims);
    const got = await sessions[d.role].run(feeds), out = {};
    for (const k in got) out[k] = { type: got[k].type, dims: [...got[k].dims], data: got[k].data.slice() };
    postMessage({ id: d.id, out, ms: performance.now() - t }, Object.values(out).map((v) => v.data.buffer));
  } catch (e) { postMessage({ id: d.id, error: String(e?.message || e) }); }
};
