# Smaller models the weights are kept as half floats and widened when the model loads.
#   python shrink.py <homr package> <copy of it>     175 -> 111 MB, the same bars (the decoder is small already)
import glob, os, sys
import numpy as np, onnx
from onnx import TensorProto as T, helper, numpy_helper as nh
src, dst = sys.argv[1:3]
for path in glob.glob(f'{src}/**/*.onnx', recursive=True):
    m = onnx.load(path); g = m.graph; keep, cast = [], []
    for t in g.initializer:
        if t.data_type == T.FLOAT and np.prod(t.dims) >= 256:
            a = nh.to_array(t); assert np.abs(a).max() < 65000
            keep.append(nh.from_array(a.astype(np.float16), t.name + '__h')); cast.append(helper.make_node('Cast', [t.name + '__h'], [t.name], to=T.FLOAT))
        else: keep.append(t)
    nodes = list(g.node); del g.initializer[:]; del g.node[:]; g.initializer.extend(keep); g.node.extend(cast + nodes)
    out = os.path.join(dst, os.path.relpath(path, src)); os.makedirs(os.path.dirname(out), exist_ok=True); onnx.save(m, out)
    print(os.path.basename(path)[:28], os.path.getsize(path), os.path.getsize(out))
