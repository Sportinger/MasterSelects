"""Export Beat This! Live (github.com/CPJKU/beat_this_live, MIT) as a streaming ONNX step.

The reference runs over whole clips. Here the step takes FRAMES new mel frames, the
last WINDOW keys and values of every time attention, and the last two inputs of every
causal convolution, and returns what the caller has to store. Keys are stored with
their rotary phase, so the cache is a ring: the order of its entries does not matter.

    python scripts/export_beat_this_live_onnx.py --checkpoint beat_this_live.ckpt \
        --out src/services/livePitch/model/beat-this-live.onnx --fixture tests/fixtures/livePitch

Needs torch, onnx, onnxruntime and numpy. The network is rebuilt here from the state
dict, so neither the beat_this package nor unpickled code of the checkpoint runs. The
script checks the step against a whole-clip pass of the same weights and the file
against PyTorch, and writes a fixture for tests/unit/liveBeatModel.test.ts.
"""

import argparse
import json
from pathlib import Path

import numpy as np
import torch
import torch.nn.functional as F

HEAD = 32
LAYERS = 6
FRAMES = 4
MELS = 128


class IgnoredPath:
    """Stands in for the pathlib paths among the saved training options."""

    def __init__(self, *_parts):
        pass


def rotary(positions: torch.Tensor) -> tuple[torch.Tensor, torch.Tensor]:
    """cos/sin per position, [n, 32], every frequency twice."""
    freqs = 1.0 / (10000 ** (torch.arange(0, HEAD, 2).double() / HEAD))
    angles = (positions.double()[:, None] * freqs[None]).repeat_interleave(2, dim=1)
    return angles.cos().float(), angles.sin().float()


def rotate(x: torch.Tensor, cos: torch.Tensor, sin: torch.Tensor) -> torch.Tensor:
    pairs = x.reshape(*x.shape[:-1], HEAD // 2, 2)
    half = torch.stack((-pairs[..., 1], pairs[..., 0]), dim=-1).reshape(x.shape)
    return x * cos + half * sin


class StreamingBeatThis(torch.nn.Module):
    def __init__(self, weights: dict[str, torch.Tensor]):
        super().__init__()
        self.names = {}
        for name, value in weights.items():
            if value.dtype.is_floating_point:
                key = name.replace(".", "__")
                self.register_buffer(key, value.clone().float())
                self.names[name] = key
        cos, sin = rotary(torch.arange(32))
        self.register_buffer("freq_cos", cos)
        self.register_buffer("freq_sin", sin)

    def w(self, name: str) -> torch.Tensor:
        return getattr(self, self.names[name])

    def rms(self, x, name):
        # F.normalize * sqrt(dim) * gamma
        norm = torch.sqrt((x * x).sum(-1, keepdim=True)).clamp(min=1e-12)
        return x / norm * (x.shape[-1] ** 0.5) * self.w(name)

    def ff(self, x, name):
        x = self.rms(x, f"{name}.net.0.gamma")
        x = F.gelu(F.linear(x, self.w(f"{name}.net.1.weight"), self.w(f"{name}.net.1.bias")))
        return F.linear(x, self.w(f"{name}.net.4.weight"), self.w(f"{name}.net.4.bias"))

    def attention(self, x, name, cos, sin, mask=None, past=None):
        """x [rows, n, dim]; past (k, v) [rows, heads, window, 32]. Returns output, new k, new v."""
        rows, n, dim = x.shape
        heads = dim // HEAD
        x = self.rms(x, f"{name}.norm.gamma")
        qkv = F.linear(x, self.w(f"{name}.to_qkv.weight")).reshape(rows, n, 3, heads, HEAD).permute(2, 0, 3, 1, 4)
        q, k, v = rotate(qkv[0], cos, sin), rotate(qkv[1], cos, sin), qkv[2]
        all_k, all_v = (k, v) if past is None else (torch.cat((past[0], k), 2), torch.cat((past[1], v), 2))
        scores = torch.matmul(q, all_k.transpose(-1, -2)) * HEAD**-0.5
        if mask is not None:
            scores = scores + mask
        out = torch.matmul(scores.softmax(-1), all_v)
        gates = F.linear(x, self.w(f"{name}.to_gates.weight"), self.w(f"{name}.to_gates.bias"))
        out = out * gates.sigmoid().transpose(1, 2)[..., None]
        out = out.transpose(1, 2).reshape(rows, n, dim)
        return F.linear(out, self.w(f"{name}.to_out.0.weight")), k, v

    def bn(self, x, name):
        shape = (1, -1) + (1,) * (x.dim() - 2)
        scale = self.w(f"{name}.weight") / torch.sqrt(self.w(f"{name}.running_var") + 1e-5)
        bias = self.w(f"{name}.bias") - self.w(f"{name}.running_mean") * scale
        return x * scale.reshape(shape) + bias.reshape(shape)

    def conv(self, x, cache, name, stride):
        joined = torch.cat((cache, x), -1)
        return F.conv2d(joined, self.w(f"{name}.conv.weight"), stride=(stride, 1)), joined[..., -2:]

    def forward(self, mel, cos, sin, mask, c0, c1, c2, c3, k0, v0, k1, v1, k2, v2, kt, vt):
        """mel [T, 128]; cos/sin [T, 32] of the frame positions; mask [T, window + T] (0 or -1e9)."""
        frames = mel.shape[0]
        x = self.bn(mel.T[None], "frontend.stem.bn1d")[:, None]
        x, c0 = self.conv(x, c0, "frontend.stem.conv2d", 4)
        x = F.gelu(self.bn(x, "frontend.stem.bn2d"))
        caches, keys, values = [c0], [], []
        for i, (conv_cache, past) in enumerate(((c1, (k0, v0)), (c2, (k1, v1)), (c3, (k2, v2)))):
            name = f"frontend.blocks.{i}"
            dim, bins = 32 * 2**i, 32 // 2**i
            x = x[0].permute(2, 1, 0)  # t f c
            x = x + self.attention(x, f"{name}.partial.attnF", self.freq_cos[:bins], self.freq_sin[:bins])[0]
            x = x + self.ff(x, f"{name}.partial.ffF")
            x = x.transpose(0, 1)  # f t c
            out, k, v = self.attention(x, f"{name}.partial.attnT", cos, sin, mask, past)
            x = x + out
            x = x + self.ff(x, f"{name}.partial.ffT")
            x = x.permute(2, 0, 1)[None]
            x, cache = self.conv(x, conv_cache, f"{name}.conv2d", 2)
            x = F.gelu(self.bn(x, f"{name}.norm"))
            caches.append(cache)
            keys.append(k)
            values.append(v)
        x = x[0].permute(2, 0, 1).reshape(1, frames, 1024)
        x = F.linear(x, self.w("frontend.linear.weight"), self.w("frontend.linear.bias"))
        layer_k, layer_v = [], []
        for i in range(LAYERS):
            out, k, v = self.attention(x, f"transformer_blocks.layers.{i}.0", cos, sin, mask, (kt[i : i + 1], vt[i : i + 1]))
            x = x + out
            x = x + self.ff(x, f"transformer_blocks.layers.{i}.1")
            layer_k.append(k)
            layer_v.append(v)
        x = self.rms(x, "transformer_blocks.norm.gamma")
        both = F.linear(x[0], self.w("task_heads.beat_downbeat_lin.weight"), self.w("task_heads.beat_downbeat_lin.bias"))
        logits = torch.stack((both[:, 0] + both[:, 1], both[:, 1]), 1)
        return (logits, *caches, keys[0], values[0], keys[1], values[1], keys[2], values[2],
                torch.cat(layer_k), torch.cat(layer_v))


CONV_SHAPES = [(1, 1, 128, 2), (1, 32, 32, 2), (1, 64, 16, 2), (1, 128, 8, 2)]
CACHE_SHAPES = [(32, 1), (16, 2), (8, 4), (LAYERS, 4)]
INPUTS = ["mel", "cos", "sin", "mask", "c0", "c1", "c2", "c3", "k0", "v0", "k1", "v1", "k2", "v2", "kt", "vt"]
OUTPUTS = ["logits"] + [f"{name}_new" for name in INPUTS[4:]]


def store_half_precision(path: str) -> None:
    """Keep the large weights as float16 in the file; the runtime widens them once when it loads."""
    import onnx
    from onnx import helper, numpy_helper

    model = onnx.load(path)
    casts = []
    for tensor in model.graph.initializer:
        if tensor.data_type == onnx.TensorProto.FLOAT and np.prod(tensor.dims) >= 1024:
            name, half = tensor.name, numpy_helper.to_array(tensor).astype(np.float16)
            tensor.CopyFrom(numpy_helper.from_array(half, f"{name}_half"))
            casts.append(helper.make_node("Cast", [f"{name}_half"], [name], to=onnx.TensorProto.FLOAT))
    nodes = [*casts, *model.graph.node]
    del model.graph.node[:]
    model.graph.node.extend(nodes)
    onnx.checker.check_model(model)
    onnx.save(model, path)


def stream(run, mel: np.ndarray, window: int) -> np.ndarray:
    """Run a step function over a clip with a ring cache, the way the browser does."""
    conv = [np.zeros(shape, np.float32) for shape in CONV_SHAPES]
    cache = [np.zeros((rows, heads, window, HEAD), np.float32) for rows, heads in CACHE_SHAPES for _ in "kv"]
    out = []
    for start in range(0, len(mel) - FRAMES + 1, FRAMES):
        cos, sin = rotary(torch.arange(start, start + FRAMES))
        mask = np.zeros((FRAMES, window + FRAMES), np.float32)
        mask[:, min(window, start) : window] = -1e9
        mask[:, window:] = np.triu(np.full((FRAMES, FRAMES), -1e9, np.float32), 1)
        result = run([mel[start : start + FRAMES], cos.numpy(), sin.numpy(), mask, *conv, *cache])
        out.append(result[0])
        conv = result[1:5]
        for store, new in zip(cache, result[5:]):
            store[:, :, np.arange(start, start + FRAMES) % window] = new
    return np.concatenate(out)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--checkpoint", required=True)
    parser.add_argument("--out", required=True)
    parser.add_argument("--fixture")
    parser.add_argument("--window", type=int)
    args = parser.parse_args()
    with torch.serialization.safe_globals([(IgnoredPath, "pathlib.PosixPath")]):
        checkpoint = torch.load(args.checkpoint, map_location="cpu", weights_only=True)
    params = checkpoint["hyper_parameters"]
    window = args.window or int(params["sw_attention_window_size"])
    print({key: params.get(key) for key in ("transformer_dim", "sw_attention_window_size", "label_shift", "sum_head")})
    weights = {name.replace("_orig_mod.", "").removeprefix("model."): value for name, value in checkpoint["state_dict"].items()}
    model = StreamingBeatThis(weights).eval()

    zero = [torch.zeros(shape) for shape in CONV_SHAPES]
    past = lambda length: [torch.zeros(rows, heads, length, HEAD) for rows, heads in CACHE_SHAPES for _ in "kv"]
    rng = np.random.default_rng(1)
    clip = 1200
    # Pulses of broadband energy over a noise floor, as log mel values.
    mel = np.clip(rng.normal(1.5, 0.4, (clip, MELS)), 0, None).astype(np.float32)
    for beat in range(0, clip, 25):
        mel[beat : beat + 3, : 40 if beat % 50 else MELS] += 2.5
    with torch.inference_mode():
        # Whole clip in one call, as the reference does: every frame sees itself and `window` frames before.
        cos, sin = rotary(torch.arange(clip))
        age = torch.arange(clip)[:, None] - torch.arange(clip)[None]
        whole = model(torch.from_numpy(mel), cos, sin, torch.where((age >= 0) & (age <= window), 0.0, -1e9), *zero, *past(0))[0].numpy()
        run_torch = lambda values: [t.numpy() for t in model(*(torch.from_numpy(np.ascontiguousarray(v)) for v in values))]
        streamed = stream(run_torch, mel, window)
    print("step against whole clip, largest logit difference:", np.abs(streamed - whole[: len(streamed)]).max())
    # A block of four shares one ring: its last frames look back three frames less.
    assert np.abs(streamed - whole[: len(streamed)])[:window].max() < 2e-3

    example = (torch.zeros(FRAMES, MELS), *rotary(torch.arange(FRAMES)), torch.zeros(FRAMES, window + FRAMES), *zero, *past(window))
    Path(args.out).parent.mkdir(parents=True, exist_ok=True)
    torch.onnx.export(model, example, args.out, input_names=INPUTS, output_names=OUTPUTS, opset_version=17, dynamo=False)
    store_half_precision(args.out)
    import onnxruntime

    session = onnxruntime.InferenceSession(args.out, providers=["CPUExecutionProvider"])
    from_file = stream(lambda values: session.run(None, dict(zip(INPUTS, values))), mel, window)
    difference = float(np.abs(from_file - streamed).max())
    print("ONNX against PyTorch, largest logit difference:", difference, "size", Path(args.out).stat().st_size)
    assert difference < 2e-2
    if args.fixture:
        count = 160
        folder = Path(args.fixture)
        (folder / "beatThisLive.bin").write_bytes(mel[:count].tobytes() + whole[:count].astype(np.float32).tobytes())
        (folder / "beatThisLive.json").write_text(json.dumps({"frames": count, "mels": MELS, "window": window}) + "\n")


if __name__ == "__main__":
    main()
