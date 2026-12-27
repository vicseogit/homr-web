# The slow places of homr, done another way with the same result. Runs after homr is imported.
import numpy as np
import js
from pyodide.ffi import run_sync
from homr import staff_parsing, staff_dewarping
from homr.transformer import staff2score
from homr.transformer.decoder_inference import detokenize
from homr.transformer.vocabulary import EncodedSymbol

# 1. Which triangle a point is in: all the triangles at once, the first that fits, in the same 32-bit arithmetic.
def find_simplex(self, points):
    points = np.atleast_2d(points)
    if self.simplices is None or not len(self.simplices): return np.full(len(points), -1, dtype=np.int32)
    k = getattr(self, 'nc', None)
    if k is None:
        t = self.points[self.simplices]; x0, y0, x1, y1, x2, y2 = (t[:, i, j] for i in range(3) for j in range(2))
        d = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2); flat = np.abs(d) < 1e-10
        k = self.nc = (y1 - y2, x2 - x1, y2 - y0, x0 - x2, x2, y2, np.where(flat, np.float32(1), d), ~flat)
    a1, a2, b1, b2, x2, y2, d, ok = k
    out = np.empty(len(points), dtype=np.int32)
    for i, (x, y) in enumerate(points):
        dx, dy = x - x2, y - y2
        a, b = (a1 * dx + a2 * dy) / d, (b1 * dx + b2 * dy) / d; c = 1 - a - b
        hit = ok & (a >= -1e-10) & (b >= -1e-10) & (c >= -1e-10); j = int(hit.argmax()); out[i] = j if hit[j] else -1
    return out
staff_dewarping.DelaunayTriangulation.find_simplex = find_simplex

# 2. The point of a staff nearest to x: the list of x is kept, the points of a staff never move once it is made.
from homr import constants, model
def get_at(self, x):
    kept = getattr(self, 'nc', None)
    if kept is None or kept[0] is not self.grid or len(kept[1]) != len(self.grid): kept = self.nc = (self.grid, np.array([p.x for p in self.grid], dtype=np.float64))
    point = self.grid[int(np.abs(kept[1] - x).argmin())]
    return None if abs(point.x - x) > constants.staff_position_tolerance else point
model.Staff.get_at = get_at

# 3. Every staff goes to the crew as soon as it is straightened; the notes are collected afterwards, in homr's order.
prepare, regions_of, parse_all = staff_parsing.prepare_staff_image, staff_parsing.StaffRegions, staff_parsing.parse_staffs
page, ready, asked, reader = {}, {}, {}, None

def symbols(tokens, centers, config):
    out, v = [], [{i: k for k, i in d.items()} for d in (config.rhythm_vocab, config.pitch_vocab, config.lift_vocab, config.position_vocab, config.articulation_vocab, config.slur_vocab)]
    for row, center in zip(tokens, centers):
        if row[0] == config.eos_token: break
        r, p, l, pos, a, s = (detokenize(np.array([[x]]), names)[0] for x, names in zip(row, v))
        out.append(EncodedSymbol(rhythm=r, pitch=p, lift=l, articulation=a, slur=s, position=pos, coordinates=center))
    return out

class Reader:
    def __init__(self, config): self.config = config
    def ask(self, image):
        staff = js.nc.staff(_tensor(staff2score._transform(image=image).astype(np.float32)))
        asked[id(image)] = (image, staff.symbols); run_sync(staff.encoded)
    def predict(self, image):
        if id(image) not in asked: self.ask(image)
        got = run_sync(asked.pop(id(image))[1]); return symbols(_numpy(got.tokens), _numpy(got.centers), self.config)

def regions(staffs):
    r = regions_of(staffs); i = 0
    for row in staffs:
        for staff in row.staffs:
            ready[id(staff)] = done = prepare(page['debug'], i, staff, page['image'], regions=r); i += 1
            reader.ask(done[0])
    return r

def parse_staffs(debug, staffs, image, config, *rest, **named):
    global reader
    if reader is None: reader = Reader(config)
    staff_parsing_tromr.inference = reader
    page.update(debug=debug, image=image); ready.clear(); asked.clear()
    return parse_all(debug, staffs, image, config, *rest, **named)

from homr import staff_parsing_tromr, main
staff_parsing.StaffRegions = regions
staff_parsing.prepare_staff_image = lambda debug, index, staff, image, regions: ready.get(id(staff)) or prepare(debug, index, staff, image, regions=regions)
staff_parsing.parse_staffs = parse_staffs
main.parse_staffs = parse_staffs
