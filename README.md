# homr-web

[homr](https://github.com/liebharc/homr), the optical music recognition program by Christian Liebhardt and the homr
contributors, run whole inside a browser tab. A picture of a page of piano music goes in, MusicXML comes out. The picture
stays on the computer: only the program and its models are downloaded.

This is not an official homr project. Please report problems with the browser version here, not to homr.

## What is here

| Folder | What it is |
|---|---|
| `homr/` | the Python source of homr 1.0.0 ([a48efea](https://github.com/liebharc/homr/tree/a48efead7d740e536288f41edeeaaa7280d42273/homr)), unchanged |
| `web/` | the page: Python runs in [Pyodide](https://pyodide.org), the models in [ONNX Runtime Web](https://onnxruntime.ai) |
| `models/` | the six models of homr 1.0.0 made smaller, cut into parts of at most 16 MB |
| `tools/` | the scripts that made the models and the page, a local server, a run in headless Chrome |

## What is changed

homr's own files are not edited. Two files replace some of its functions while it runs:

- `web/shim.py` stands in for `onnxruntime` and hands the models' work to the browser. Title reading (RapidOCR), PDF input and
  downloads are off.
- `web/fast.py` does the slow places another way with the same result: the triangle a point is in, the staff point
  nearest to x, and all staves read side by side instead of one after another.

The models are changed in two ways. On our 22 test pages (477 bars, both hands of the piano) homr itself reads 467 bars
right and this version 468:

- `tools/shrink.py` keeps the weights as 16-bit numbers; they are widened to 32 bits when a model loads. 175 MB become 111 MB.
- `tools/decoder_loop.py` puts the loop over the symbols inside the decoder, so a staff takes one call instead of hundreds.

`web/models.json` names each file, its SHA-256, and the SHA-256 of the original it was made from (`original`).

## Use

It needs a computer with Chrome or Edge 137 or newer (WebAssembly JavaScript Promise Integration) and 2 to 3 GB of free memory.
With a graphics card (WebGPU) it is about twice as fast. Phones, Safari and Firefox were not tried.

```bash
node tools/server.mjs        # http://localhost:8795/?list=local.json takes the models from this folder
```

To put it on a site, copy `web/` and give it the policy in `tools/server.mjs`. In a frame it talks by messages;
the list of them is at the top of `web/reader.js`. A spoiled or replaced model file is refused by its SHA-256. The first visit downloads about 128 MB; the models stay in the browser.

To make the files again (Python with `onnx` and `numpy`):

```bash
pip install "homr[cpu]==1.0.0" && homr --init
python tools/shrink.py <installed homr> <out>
python tools/decoder_loop.py <installed homr>/transformer/decoder_….onnx <out>/transformer/decoder_….onnx
node tools/models.mjs <out> <installed homr> <address of the parts>   # one model alone: put its file in place and edit its entry in web/models.json
node tools/bundle.mjs
```

## Licenses

- **Code** (`homr/`, `web/` except `web/vendor/`, `tools/`): [AGPL-3.0](LICENSE). homr's
  [app permission](LICENSE_EXCEPTION.md) stays in force for `homr/`, and we give the same permission for our changes in `web/`.
- **Models** (`models/`): [CC BY-SA 4.0](LICENSE_WEIGHTS.md). Credit: homr model weights by the homr contributors,
  https://github.com/liebharc/homr, licensed under CC BY-SA 4.0; changed as described above. Our changed files are under the
  same license.
- **`web/vendor/`**: Pyodide 0.29.4, [MPL-2.0](web/vendor/LICENSE.pyodide)
  ([source](https://github.com/pyodide/pyodide/tree/0.29.4)); ONNX Runtime Web 1.31.1, [MIT](web/vendor/LICENSE.onnxruntime).
- **Loaded from jsDelivr, not kept here:** NumPy, Pillow, typing_extensions and OpenCV as built by Pyodide. That OpenCV build
  contains FFmpeg (LGPL-2.1 or later, [recipe](https://github.com/pyodide/pyodide-recipes/tree/main/packages/libffmpeg)); this
  page does not use it.

homr says that its license cannot give more rights than the training data allows, and lists the datasets in its
[license FAQ](LICENSE_FAQ.md#model-weights).
