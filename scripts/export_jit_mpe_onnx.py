#!/usr/bin/env python3
"""Export the streaming step of JIT-MPE (system S) to ONNX for the Live Notes feature.

    python scripts/export_jit_mpe_onnx.py --jit-mpe /path/to/jit-mpe [--seed 1]

Source: https://github.com/Frieve-A/jit-mpe at commit 08bbd5acbb223962895f847a86c2d47a36179896 (MIT, code and
weights; Yoshiyuki Kobayashi). Needs Python 3.10+, CPU torch, numpy, safetensors, onnx and onnxruntime. The
browser computes the frontend features itself (src/services/livePitch/dsp/jitMpeFrontend.ts); the graph holds the
network only: standardisation, the eight-layer convolution stem, the harmonic gather, the interval aggregation, one
GRU step per note and the five presence heads.

Graph contract (batch 1, one 20 ms frame per call; all float32):
  inputs   features    [1, 1, 2, 300]  asymmetric short and long window log-frequency features of the frame
           gru_state   [1, 88, 64]     GRU state per note (zeros at the start)
           stem_state0 [1, 2, 2, 300]  last two standardised input frames (zeros at the start)
           stem_state  [7, 24, 2, 300] last two input frames of stem layers 1-7 (zeros at the start)
  outputs  presence    [1, 1, 88, 5]   presence logits of the delay heads 0, 20, 40, 80, 160 ms
           gru_state_out, stem_state0_out, stem_state_out   the next state

Writes, relative to the repository root:
  src/services/livePitch/model/jit-mpe-s<k>.onnx
  src/services/livePitch/model/jitMpeCalibration.json   decision biases and the head selection per deadline
  tests/fixtures/livePitch/jitMpeParity.bin/.json       a short synthetic clip with reference features and logits
and checks onnxruntime against PyTorch's model.step on that clip and on a longer one.
"""
import argparse
import json
import sys
from pathlib import Path

import numpy as np
import torch
from torch import nn
from torch.nn import functional as F

ROOT = Path(__file__).resolve().parents[1]
MODEL_DIR = ROOT / 'src' / 'services' / 'livePitch' / 'model'
FIXTURE_DIR = ROOT / 'tests' / 'fixtures' / 'livePitch'
SOURCE_COMMIT = '08bbd5acbb223962895f847a86c2d47a36179896'
RATE, HOP = 44100, 882


def tap_sum_strided(x, weight, starts, stride, n):
    """models.tap_sum without folding the stride into the channels: out[i] = sum_k x[starts[k] + stride * i] @
    weight[k], rows outside x read as zero. Strided slices keep the graph at the size of the weights."""
    span = stride * (n - 1) + 1
    lo = max(0, -min(starts))
    hi = max(0, max(starts) + span - x.shape[0])
    x = F.pad(x, (0, 0, 0, 0, lo, hi))
    out = None
    for k, s in enumerate(starts):
        term = torch.matmul(x[s + lo:s + lo + span:stride], weight[k])
        out = term if out is None else out + term
    return out


class StreamingStep(nn.Module):
    """model.step for one frame with the streaming state as explicit tensors (HarmonicEncoder.forward with
    tap_sum_strided, then the GRU and the presence heads)."""

    def __init__(self, model):
        super().__init__()
        self.model = model

    def encode(self, features, caches):
        enc = self.model.encoder
        h = enc.affine(features).permute(0, 2, 1, 3)
        new = []
        for i, layer in enumerate(enc.layers):
            h_in = torch.cat((caches[i], h), 2)
            y = layer(h_in)
            h = F.relu(y) if i == 0 else h + F.relu(y)
            new.append(h_in[:, :, -2:])
        u = h.permute(3, 0, 2, 1).reshape(300, 1, enc.C)
        v = F.relu(tap_sum_strided(u, enc.gather_weight, enc.harmonic_bands, 3, 88) + enc.gather_bias
                   + enc.note_bias[:, None])
        m = F.relu(tap_sum_strided(v, enc.interval_weight, enc.OFFSETS, 1, 88) + enc.interval_bias)
        v = enc.norm(v + enc.interval_out(m))
        return v.reshape(88, 1, enc.D), new

    def forward(self, features, gru_state, stem_state0, stem_state):
        caches = [stem_state0] + [stem_state[i:i + 1] for i in range(stem_state.shape[0])]
        z, conv = self.encode(features, caches)
        z, h = self.model.gru(z, gru_state)
        z = z.reshape(1, 88, 1, self.model.D).transpose(1, 2)
        presence = self.model.presence(z) + self.model.presence_bias
        return presence, h, conv[0], torch.cat(conv[1:], 0)


def piano_tone(midi, start, duration, total, velocity=0.3, seed=0):
    """A plucked tone with 12 slightly inharmonic, decaying partials (samples at RATE)."""
    rng = np.random.default_rng(seed + midi)
    t = np.arange(total) / RATE - start
    f0 = 440 * 2 ** ((midi - 69) / 12)
    out = np.zeros(total)
    on = (t >= 0) & (t < duration)
    for k in range(1, 13):
        fk = f0 * k * np.sqrt(1 + 0.0004 * k * k)
        if fk > RATE * 0.45:
            break
        amp = velocity / k ** 1.1 * (0.8 + 0.4 * rng.random())
        decay = 1.5 + 0.6 * k
        out[on] += amp * np.sin(2 * np.pi * fk * t[on] + rng.random() * 6.28) * np.exp(-decay * t[on])
    release = (t >= duration) & (t < duration + 0.08)
    out[release] *= 0
    attack = on & (t < 0.004)
    out[attack] *= t[attack] / 0.004
    return out


def test_clip(seconds, events):
    total = int(seconds * RATE)
    audio = np.zeros(total)
    for midi, start, duration in events:
        audio += piano_tone(midi, start, duration, total)
    pcm = np.clip(np.round(audio * 32767 * 0.8), -32768, 32767).astype(np.int16)
    return pcm, pcm.astype(np.float32) / 32768


def asym_features(frontend_cls, windows, audio):
    """Frontend rows [T, 2, 300] of the two asymmetric windows (channels 2 and 3 of the full frontend)."""
    frontend = frontend_cls([windows[2], windows[3]])
    return frontend.clip(torch.from_numpy(audio)).numpy()


def torch_logits(model, features):
    state = model.init_state(1, 'cpu')
    out = []
    with torch.inference_mode():
        for t in range(len(features)):
            x = torch.zeros(1, 1, 4, 300)
            x[0, 0, 2:] = torch.from_numpy(features[t])
            presence, _, state = model.step(x, state)
            out.append(presence[0, 0].numpy())
    return np.stack(out)


def onnx_logits(session, features):
    gru = np.zeros((1, 88, 64), np.float32)
    s0 = np.zeros((1, 2, 2, 300), np.float32)
    s = np.zeros((7, 24, 2, 300), np.float32)
    out = []
    for t in range(len(features)):
        presence, gru, s0, s = session.run(None, {
            'features': features[t][None, None].astype(np.float32), 'gru_state': gru,
            'stem_state0': s0, 'stem_state': s})
        out.append(presence[0, 0])
    return np.stack(out)


def main():
    parser = argparse.ArgumentParser(description=__doc__.split('\n\n')[0])
    parser.add_argument('--jit-mpe', required=True, type=Path, help='checkout of github.com/Frieve-A/jit-mpe')
    parser.add_argument('--seed', type=int, default=1, choices=(1, 3, 5))
    args = parser.parse_args()
    sys.path.insert(0, str(args.jit_mpe.resolve()))
    import onnx
    import onnxruntime
    from jit_mpe.frontend import WINDOWS, Frontend
    from jit_mpe.weights import WEIGHTS, load

    torch.set_num_threads(1)
    system = load('S', args.seed)
    model = system.model.eval()
    assert model.delays == (0, 1, 2, 4, 8) and tuple(model.channels) == (2, 3)
    step = StreamingStep(model).eval()
    with torch.inference_mode():   # the export wrapper must equal model.step before it is traced
        x = torch.randn(3, 1, 1, 2, 300)
        state = model.init_state(1, 'cpu')
        gru, s0, s = state['h'], state['conv'][0], torch.cat(state['conv'][1:], 0)
        for t in range(3):
            full = torch.zeros(1, 1, 4, 300)
            full[:, :, 2:] = x[t]
            ref, _, state = model.step(full, state)
            got, gru, s0, s = step(x[t], gru, s0, s)
            assert float((ref - got).abs().max()) < 1e-4, 'export wrapper differs from model.step'

    MODEL_DIR.mkdir(parents=True, exist_ok=True)
    onnx_path = MODEL_DIR / f'jit-mpe-s{args.seed}.onnx'
    dummy = (torch.zeros(1, 1, 2, 300), torch.zeros(1, 88, 64), torch.zeros(1, 2, 2, 300), torch.zeros(7, 24, 2, 300))
    with torch.inference_mode():
        torch.onnx.export(
            step, dummy, str(onnx_path), opset_version=17, dynamo=False, do_constant_folding=True,
            input_names=['features', 'gru_state', 'stem_state0', 'stem_state'],
            output_names=['presence', 'gru_state_out', 'stem_state0_out', 'stem_state_out'])
    proto = onnx.load(str(onnx_path))
    onnx.checker.check_model(proto)
    proto.doc_string = (f'JIT-MPE system S seed {args.seed}, streaming step (github.com/Frieve-A/jit-mpe '
                        f'{SOURCE_COMMIT}, MIT, (c) 2026 Yoshiyuki Kobayashi)')
    onnx.save(proto, str(onnx_path))
    print(f'wrote {onnx_path.relative_to(ROOT)} ({onnx_path.stat().st_size} bytes)')

    calibration = json.loads((WEIGHTS / f'S-s{args.seed}.calibration.json').read_text())
    selection = json.loads((WEIGHTS / f'head-selection-s{args.seed}.json').read_text())['systems']['S']
    meta = {
        'generatedBy': 'scripts/export_jit_mpe_onnx.py',
        'source': f'https://github.com/Frieve-A/jit-mpe/tree/{SOURCE_COMMIT}',
        'license': 'MIT, (c) 2026 Yoshiyuki Kobayashi (Frieve-A)',
        'system': 'S', 'seed': args.seed, 'delays': calibration['delays'],
        'global': calibration['global'], 'registers': calibration['registers'],
        'headByDeadlineMs': selection['scheduled_stale_hold'],
    }
    (MODEL_DIR / 'jitMpeCalibration.json').write_text(json.dumps(meta, indent=2) + '\n')

    session = onnxruntime.InferenceSession(str(onnx_path), providers=['CPUExecutionProvider'])
    # Parity on a longer clip: chords, a bass line and a repeated note.
    _, long_audio = test_clip(4.0, [(60, 0.1, 1.2), (64, 0.1, 1.2), (67, 0.1, 1.2), (45, 0.8, 1.5),
                                    (72, 1.6, 0.3), (72, 2.1, 0.3), (36, 2.2, 1.5), (84, 2.6, 0.8)])
    features = asym_features(Frontend, WINDOWS, long_audio)
    ref, got = torch_logits(model, features), onnx_logits(session, features)
    diff = float(np.abs(ref - got).max())
    active_ref = (ref.astype(np.float64) + system.bias.numpy() >= 0)
    active_got = (got.astype(np.float64) + system.bias.numpy() >= 0)
    flips = int((active_ref != active_got).sum())
    print(f'parity long clip: {len(features)} frames, max |logit diff| {diff:.2e}, decision flips {flips}')
    assert diff < 1e-3 and flips == 0

    # Fixture for the TypeScript tests: 0.9 s clip, features and logits at a few frames.
    pcm, audio = test_clip(0.9, [(60, 0.05, 0.8), (64, 0.05, 0.8), (67, 0.05, 0.8), (45, 0.45, 0.4)])
    features = asym_features(Frontend, WINDOWS, audio)
    logits = torch_logits(model, features)
    frames = [5, 12, 20, 30, 40, len(features) - 1]
    FIXTURE_DIR.mkdir(parents=True, exist_ok=True)
    blob = pcm.tobytes() + features[frames].astype(np.float32).tobytes() + logits[frames].astype(np.float32).tobytes()
    (FIXTURE_DIR / 'jitMpeParity.bin').write_bytes(blob)
    (FIXTURE_DIR / 'jitMpeParity.json').write_text(json.dumps({
        'generatedBy': 'scripts/export_jit_mpe_onnx.py', 'sampleRate': RATE, 'samples': int(len(pcm)),
        'frameCount': int(len(features)), 'frames': frames,
        'layout': 'int16 pcm [samples], float32 features [frames, 2, 300], float32 logits [frames, 88, 5]',
        'notes': [60, 64, 67, 45],
    }, indent=2) + '\n')
    print(f'wrote fixture: {len(pcm)} samples, frames {frames}, {len(blob)} bytes')


if __name__ == '__main__':
    main()
