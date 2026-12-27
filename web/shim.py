# onnxruntime as homr calls it, over onnxruntime-web: the sessions and the tensors stay in JavaScript.
# run_sync waits for the promise (JavaScript Promise Integration: Chrome 137+).
import sys, types
import numpy as np
import js
from pyodide.ffi import run_sync, to_js

_NP = {'float32': np.float32, 'int64': np.int64}

def _tensor(a):
    a = np.ascontiguousarray(a)
    return js.nc.tensor(str(a.dtype), to_js(a.reshape(-1).view(np.uint8)), to_js(list(a.shape)))

def _numpy(t):
    data = run_sync(js.nc.data(t))
    return np.frombuffer(data.to_bytes(), dtype=_NP[t.type]).reshape(tuple(t.dims.to_py())).copy()

class OrtValue:
    def __init__(self, tensor): self.tensor = tensor
    def numpy(self): return _numpy(self.tensor)
    @staticmethod
    def ortvalue_from_numpy(a, device='cpu', device_id=0): return OrtValue(_tensor(a))

class IOBinding:
    def __init__(self, session): self.session, self.feeds, self.names, self.out = session, js.Object.new(), [], []
    def bind_cpu_input(self, name, a): setattr(self.feeds, name, _tensor(a))
    def bind_ortvalue_input(self, name, value): setattr(self.feeds, name, value.tensor)
    def bind_output(self, name, device='cpu', device_id=0):
        if name not in self.names: self.names.append(name)
    def get_outputs(self): return self.out

class InferenceSession:
    def __init__(self, path, providers=None):
        self.name = path.replace('\\', '/').split('/')[-1]
        run_sync(js.nc.create(self.name))
    def io_binding(self): return IOBinding(self)
    def get_providers(self): return ['CPUExecutionProvider']
    def run_with_iobinding(self, iobinding):
        b = iobinding
        res = run_sync(js.nc.run(self.name, b.feeds, to_js(b.names)))
        b.out = [OrtValue(t) for t in res]
    def run(self, names, inputs):
        feeds = js.Object.new()
        for k, v in inputs.items(): setattr(feeds, k, _tensor(v))
        return [_numpy(t) for t in run_sync(js.nc.run(self.name, feeds, None))]

ort = types.ModuleType('onnxruntime')
ort.InferenceSession, ort.OrtValue = InferenceSession, OrtValue
ort.get_available_providers = lambda: ['CPUExecutionProvider']
ort.set_default_logger_severity = lambda n: None
sys.modules['onnxruntime'] = ort
# not used on this path: the title (OCR), downloads, PDF, the cache on disk
for name, attrs in {'rapidocr': ['RapidOCR'], 'rapidocr.utils': [], 'rapidocr.utils.output': ['RapidOCROutput'], 'requests': [], 'pypdfium2': [], 'lzma': []}.items():
    m = types.ModuleType(name)
    for a in attrs: setattr(m, a, type(a, (), {}))
    sys.modules[name] = m
