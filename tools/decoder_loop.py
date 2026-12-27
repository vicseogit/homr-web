# homr's decoder with its loop inside the model: one run a staff instead of one a symbol.
#   python decoder_loop.py <decoder.onnx> <out.onnx>
# The model as published is run symbol by symbol, and each run takes and gives back 32 caches; the 16 of the picture
# (1 x 8 x 1280 x 64) are the same all along. Here the picture's keys and values are made once, outside the Loop, and
# the body holds the rest: the symbol, the argmax of its six heads, the caches of the symbols before it.
# in: context 1 x 1280 x 512; out: tokens (steps x 6: rhythm, pitch, lift, position, articulation, slur), centers (steps x 2).
# The last step is the end sign, if there was room for it. (The published one also adds the picture's first place to the
# caches again at every step; here it stands once.)
import sys
import numpy as np, onnx
from onnx import TensorProto as T, helper as h, numpy_helper as nh

MAX, HEADS, SIZE, EOS = 608, 8, 64, 2
src, dst = sys.argv[1:3]
m = onnx.load(src); g = m.graph
IN = ['rhythms', 'pitchs', 'lifts', 'articulations', 'slurs']
OUT = ['out_rhythms', 'out_pitchs', 'out_lifts', 'out_positions', 'out_articulations', 'out_slurs']

known, outer, body = {'context'}, [], []      # what hangs on the picture alone goes outside
inits = {t.name for t in g.initializer}
for n in g.node:
    on = [i for i in n.input if i and i not in inits]
    if on and all(i in known for i in on): outer.append(n); known |= set(n.output)
    else: body.append(n)

const = lambda a, name: nh.from_array(np.array(a, dtype=np.int64), name)
g.initializer.extend([const([1, 1280, HEADS, SIZE], 'nc_split'), const(MAX, 'nc_max'), const([1], 'nc_one'), const(EOS, 'nc_eos'), const([1, 1], 'nc_11'), const([-1], 'nc_flat'),
    const([[1]], 'nc_bos'), const([[0]], 'nc_none'), nh.from_array(np.array(True), 'nc_true'), nh.from_array(np.zeros((1, HEADS, 0, SIZE), np.float32), 'nc_empty')])
self_caches, renamed = [], {}
for n in body:
    if n.op_type != 'MultiHeadAttention': continue
    k = int(n.input[6].removeprefix('cache_in'))
    if n.input[1] in known:                   # attention to the picture
        for slot, i in ((1, k), (2, k + 1)):
            name = f'nc_picture{i}'
            outer.append(h.make_node('Reshape', [n.input[slot], 'nc_split'], [name + '_r'])); outer.append(h.make_node('Transpose', [name + '_r'], [name], perm=[0, 2, 1, 3]))
            n.input[slot] = name; renamed[f'cache_out{i}'] = name
        del n.input[3:]; del n.output[1:]
    else: self_caches += [k, k + 1]
for n in body:
    for j, i in enumerate(n.input):
        if i in renamed: n.input[j] = renamed[i]

body.insert(0, h.make_node('Reshape', ['nc_i', 'nc_one'], ['cache_len']))
flat = []
for o in OUT:
    body.append(h.make_node('ArgMax', [o], [o + '_1'], axis=-1, keepdims=0)); body.append(h.make_node('Reshape', [o + '_1', 'nc_flat'], [o + '_f'])); flat.append(o + '_f')
body.append(h.make_node('Concat', flat, ['nc_tokens_one'], axis=0))
fed = dict(zip(IN, ['out_rhythms', 'out_pitchs', 'out_lifts', 'out_articulations', 'out_slurs']))
body += [h.make_node('Reshape', [fed[i] + '_f', 'nc_11'], [i + '_next']) for i in IN]
body += [h.make_node('Squeeze', ['out_rhythms_f'], ['nc_r']), h.make_node('Equal', ['nc_r', 'nc_eos'], ['nc_end']), h.make_node('Not', ['nc_end'], ['nc_go'])]
vi, cache = h.make_tensor_value_info, [1, HEADS, None, SIZE]
loop = h.make_graph(body, 'symbols',
    [vi('nc_i', T.INT64, []), vi('nc_cond', T.BOOL, [])] + [vi(i, T.INT64, [1, 1]) for i in IN] + [vi(f'cache_in{k}', T.FLOAT, cache) for k in self_caches],
    [vi('nc_go', T.BOOL, [])] + [vi(i + '_next', T.INT64, [1, 1]) for i in IN] + [vi(f'cache_out{k}', T.FLOAT, cache) for k in self_caches] + [vi('nc_tokens_one', T.INT64, [6]), vi('attention', T.FLOAT, [2])])
outer.append(h.make_node('Loop', ['nc_max', 'nc_true', 'nc_bos'] + ['nc_none'] * 4 + ['nc_empty'] * len(self_caches),
    [f'nc_last{i}' for i in range(len(IN) + len(self_caches))] + ['tokens', 'centers'], body=loop))
del g.node[:]; g.node.extend(outer)
keep = [i for i in g.input if i.name == 'context']; del g.input[:]; g.input.extend(keep); g.input[0].type.tensor_type.shape.dim[1].ClearField('dim_param'); g.input[0].type.tensor_type.shape.dim[1].dim_value = 1280
del g.output[:]; g.output.extend([vi('tokens', T.INT64, [None, 6]), vi('centers', T.FLOAT, [None, 2])]); del g.value_info[:]
m.ir_version = max(m.ir_version, 8); onnx.save(m, dst)
print(len(outer) - 1, 'nodes outside,', len(body), 'inside,', len(self_caches), 'caches carried')
