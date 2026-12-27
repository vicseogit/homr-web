// The big files of the runtimes come from jsDelivr, by exact version and only if they are the very files named here
// (Subresource Integrity). Their scripts are kept beside this page, in vendor/. The Python packages of Pyodide come from
// the same folder of jsDelivr and are checked by Pyodide itself against vendor/pyodide-lock.json.
export const VENDOR = new URL('vendor/', import.meta.url).href;
export const PYODIDE = 'https://cdn.jsdelivr.net/pyodide/v0.29.4/full/';
export const ORT = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/';
const FILES = {
  'pyodide.asm.wasm': [PYODIDE, 'sha384-a5lWtbti0CA8KyqgVA/xfDmkS2AXbcUaRQ3YJo/UWD0fZqfs1HJZPA3JICU9WwWB'],
  'python_stdlib.zip': [PYODIDE, 'sha384-Njy8v1YoUI5VFDRgunoUG1jbPVo1PX9Co5310B9Xh4uyGHZpwMguBf/MQZpm5xjC'],
  'ort-wasm-simd-threaded.asyncify.wasm': [ORT, 'sha384-Da9/alSN2rEHI5XIgPPOp70/HfJ82/URSSpUwy1h4UmGMPkJtb6PoMwvcBHy5h8P'],
  'ort-wasm-simd-threaded.wasm': [ORT, 'sha384-bQJgW/bZhNOlc9KU45Zu0dyd0EFfNpkOZjfHyH/90dkZQSBBGkFTsAJaabSyYA4Z'],
};
const plain = self.fetch.bind(self);
self.fetch = (what, options) => {
  const url = String(what?.url || what), name = url.startsWith(VENDOR) ? url.slice(VENDOR.length) : '';
  if (!Object.hasOwn(FILES, name)) return plain(what, options);
  const [at, integrity] = FILES[name];
  return plain(at + name, { integrity, mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer' });
};
