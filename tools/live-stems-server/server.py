"""Live stems for Live Notes: splits a live sound into drums, bass, vocals and the rest while it plays.

HT-Demucs runs over a sliding window of the newest sound and only its newest part is used (streaming an
offline separator, arXiv 2609.35397). A second, small model (CED) names the instruments once per second,
from the part without drums, bass and vocals: in a full mix it hardly notices single instruments.

Protocol, ws://127.0.0.1:5566:
  client: text {"type":"start","quality":"fast"|"better"}, then binary float32 mono blocks at 44.1 kHz
  server: text {"type":"status","state":"loading"|"ready"}, {"type":"error","message"}, {"type":"instruments","scores"}
          binary float32: 8 header values (rms of drums, bass, other, vocals in the newest step, ms per pass,
          1 when the melody comes from the vocals, 2 unused), then TAIL samples of the bass and TAIL of the melody
"""
import asyncio, csv, json, logging, re, time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import websockets

HERE = Path(__file__).resolve().parent
RATE, TAIL, PORT = 44100, 22050, 5566
# Window and step in samples. Delay of the newest sample: one step plus the time of a pass.
QUALITY = {"fast": (43 * 1024, 1024), "better": (86 * 1024, 2048)}
IDLE_UNLOAD_S = 120
# Only the editor may connect: any web page can reach a port on this machine.
ORIGINS = [re.compile(r"https?://(localhost|127\.0\.0\.1)(:\d+)?")]
GROUPS = {
    "piano": ("Piano", "Electric piano", "Keyboard (musical)", "Harpsichord"),
    "guitar": ("Guitar", "Electric guitar", "Acoustic guitar", "Steel guitar, slide guitar", "Strum", "Plucked string instrument", "Bass guitar"),
    "synth": ("Synthesizer", "Sampler", "Electronic organ", "Theremin", "Organ", "Hammond organ"),
    "strings": ("Violin, fiddle", "Cello", "Double bass", "String section", "Bowed string instrument", "Pizzicato", "Harp"),
    "winds": ("Wind instrument, woodwind instrument", "Flute", "Saxophone", "Clarinet", "Brass instrument", "Trumpet", "Trombone", "French horn"),
}
SURE = 0.4  # the model rarely goes higher for an instrument in a band
log = logging.getLogger("live-stems")


class Separator:
    """Owns the GPU model. All calls come from one thread, so clients never overlap on the GPU."""

    def __init__(self):
        self.model = None

    def load(self):
        if self.model is not None:
            return
        import torch
        from fractions import Fraction
        from numpy._core.multiarray import scalar
        from demucs.htdemucs import HTDemucs
        from demucs.states import load_model
        if not torch.cuda.is_available():
            raise RuntimeError("Splitting needs an NVIDIA graphics card")
        torch.serialization.add_safe_globals([HTDemucs, Fraction, (scalar, "numpy.core.multiarray.scalar"), np.dtype,
                                              type(np.dtype("float64")), type(np.dtype("float32"))])
        package = torch.load(HERE / "models/955717e8-8726e21a.th", map_location="cpu", weights_only=True)
        model = load_model(package).float().eval().cuda()
        model.use_train_segment = False
        mask = model._mask
        model._mask = lambda z, x: mask(z, x.float())  # the inverse STFT needs fp32
        self.torch, self.model = torch, model
        for window, _ in QUALITY.values():
            for _ in range(3):
                self.split(np.zeros(window, np.float32))

    def unload(self):
        if self.model is not None:
            self.model = None
            self.torch.cuda.empty_cache()

    def split(self, window):
        """Mono window -> [drums, bass, other, vocals] x TAIL."""
        torch = self.torch
        with torch.inference_mode(), torch.autocast("cuda", torch.float16):
            x = torch.from_numpy(window).cuda().expand(1, 2, -1)
            return self.model(x)[0, :, :, -TAIL:].mean(1).float().cpu().numpy()


class Tagger:
    def __init__(self):
        import sherpa_onnx
        folder = HERE / "models/ced"
        self.tagger = sherpa_onnx.AudioTagging(sherpa_onnx.AudioTaggingConfig(
            model=sherpa_onnx.AudioTaggingModelConfig(ced=str(folder / "model.int8.onnx"), num_threads=1, provider="cpu"),
            labels=str(folder / "class_labels_indices.csv"), top_k=60))
        with open(folder / "class_labels_indices.csv", newline="") as file:
            names = {row["display_name"] for row in csv.DictReader(file)}
        missing = {label for labels in GROUPS.values() for label in labels} - names
        if missing:
            raise RuntimeError(f"Unknown instrument labels: {sorted(missing)}")

    def scores(self, audio):
        if np.sqrt(np.mean(audio ** 2)) < 1e-3:
            return {group: 0.0 for group in GROUPS}
        stream = self.tagger.create_stream()
        stream.accept_waveform(RATE, audio)
        found = {event.name: event.prob for event in self.tagger.compute(stream)}
        return {group: round(min(1.0, float(max(found.get(label, 0) for label in labels)) / SURE), 3) for group, labels in GROUPS.items()}


separator, tagger = Separator(), None
gpu, cpu = ThreadPoolExecutor(1), ThreadPoolExecutor(1)
clients, unload_timer = 0, None


class Session:
    def __init__(self, socket, quality):
        self.socket = socket
        self.window, self.step = QUALITY[quality]
        self.audio = np.zeros(self.window, np.float32)
        self.rest = np.zeros(3 * RATE, np.float32)
        self.fresh, self.heard = 0, 0
        self.arrived = asyncio.Event()
        self.from_vocals = False

    def push(self, block):
        block = block[-len(self.audio):]
        if not len(block):
            return
        self.audio = np.concatenate((self.audio[len(block):], block))
        self.fresh += len(block)
        self.heard += len(block)
        if self.fresh >= self.step:
            self.arrived.set()

    async def separate(self):
        loop = asyncio.get_running_loop()
        while True:
            await self.arrived.wait()
            self.arrived.clear()
            # Behind? Then the next pass takes the newest sound and skips what was missed.
            size, self.fresh = min(self.fresh, TAIL), 0
            start = time.perf_counter()
            stems = await loop.run_in_executor(gpu, separator.split, self.audio[-self.window:].copy())
            passed = (time.perf_counter() - start) * 1000
            self.rest = np.concatenate((self.rest[size:], stems[2, -size:]))
            drums, bass, other, vocals = np.sqrt(np.mean(stems[:, -size:] ** 2, axis=1))
            recent = np.sqrt(np.mean(stems[2:, -8820:] ** 2, axis=1))
            self.from_vocals = bool(recent[1] > recent[0] * (0.4 if self.from_vocals else 0.7))
            header = np.array([drums, bass, other, vocals, passed, self.from_vocals, 0, 0], np.float32)
            await self.socket.send(np.concatenate((header, stems[1], stems[3 if self.from_vocals else 2])).astype("<f4").tobytes())
            if self.fresh >= self.step:
                self.arrived.set()

    async def name_instruments(self):
        loop = asyncio.get_running_loop()
        smooth = None
        while True:
            await asyncio.sleep(1)
            if self.heard < RATE:
                continue
            scores = await loop.run_in_executor(cpu, tagger.scores, self.rest.copy())
            smooth = scores if smooth is None else {key: round(0.5 * smooth[key] + 0.5 * value, 3) for key, value in scores.items()}
            await self.socket.send(json.dumps({"type": "instruments", "scores": smooth}))


def load_all():
    global tagger
    separator.load()
    tagger = tagger or Tagger()


async def serve(socket):
    global clients, unload_timer
    loop = asyncio.get_running_loop()
    clients += 1
    if unload_timer:
        unload_timer.cancel()
        unload_timer = None
    tasks = []
    try:
        start = json.loads(await socket.recv())
        await socket.send(json.dumps({"type": "status", "state": "loading"}))
        began = time.perf_counter()
        await loop.run_in_executor(gpu, load_all)
        log.info("ready after %.1f s", time.perf_counter() - began)
        session = Session(socket, start.get("quality") if start.get("quality") in QUALITY else "fast")
        await socket.send(json.dumps({"type": "status", "state": "ready"}))
        tasks = [asyncio.create_task(session.separate()), asyncio.create_task(session.name_instruments())]

        async def receive():
            async for message in socket:
                if isinstance(message, bytes):
                    session.push(np.frombuffer(message, "<f4"))
        tasks.append(asyncio.create_task(receive()))
        done, _ = await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
        for task in done:
            task.result()
    except websockets.ConnectionClosed:
        pass
    except Exception as error:
        log.exception("session failed")
        try:
            await socket.send(json.dumps({"type": "error", "message": str(error)}))
        except websockets.ConnectionClosed:
            pass
    finally:
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)
        clients -= 1
        if clients == 0:  # give the graphics memory back when nobody listens
            unload_timer = loop.call_later(IDLE_UNLOAD_S, lambda: gpu.submit(separator.unload))


async def main():
    logging.basicConfig(level=logging.INFO, format="[live-stems] %(message)s")
    async with websockets.serve(serve, "127.0.0.1", PORT, origins=ORIGINS, max_size=2 ** 20, compression=None):
        log.info("listening on ws://127.0.0.1:%d", PORT)
        await asyncio.Future()


if __name__ == "__main__":
    asyncio.run(main())
