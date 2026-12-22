"""Local, opt-in openWakeWord listener. No microphone is opened during setup or checks."""

import argparse
from hashlib import sha256
from pathlib import Path
from time import monotonic
from urllib.request import urlopen

RATE = 16_000
BLOCK = 1_280  # openWakeWord accepts multiples of 80 ms.
COOLDOWN = 8
MODELS = Path(__file__).resolve().parent / "models"
FILES = {
    "hey_jarvis_v0.1.onnx": "94a13cfe60075b132f6a472e7e462e8123ee70861bc3fb58434a73712ee0d2cb",
    "melspectrogram.onnx": "ba2b0e0f8b7b875369a2c89cb13360ff53bac436f2895cced9f479fa65eb176f",
    "embedding_model.onnx": "70d164290c1d095d1d4ee149bc5e00543250a7316b59f31d056cff7bd3075c1f",
}
RELEASE = "https://github.com/dscripka/openWakeWord/releases/download/v0.5.1/"


class WakeGate:
    """Require two consecutive positive frames and a release between detections."""

    def __init__(self, threshold=0.5):
        self.threshold = threshold
        self.hits = 0
        self.sleep_until = 0.0
        self.released = True

    def update(self, score, now):
        if score < self.threshold / 2:
            self.released = True
        if now < self.sleep_until or not self.released or not self.threshold <= score <= 1:
            self.hits = 0
            return False
        self.hits += 1
        if self.hits < 2:
            return False
        self.hits = 0
        self.released = False
        self.sleep_until = now + COOLDOWN
        return True


def download():
    MODELS.mkdir(exist_ok=True)
    for name, digest in FILES.items():
        print("Downloading", name)
        with urlopen(RELEASE + name, timeout=60) as response:
            data = response.read()
        if sha256(data).hexdigest() != digest:
            raise ValueError(f"Unexpected model contents for {name}")
        (MODELS / name).write_bytes(data)


def detector():
    from openwakeword.model import Model

    wake, mel, embedding = [MODELS / name for name in FILES]
    if not all(p.is_file() for p in (wake, mel, embedding)):
        raise FileNotFoundError("Run optional/wake.py --download first.")
    return Model(wakeword_models=[str(wake)], inference_framework="onnx",
                 melspec_model_path=str(mel), embedding_model_path=str(embedding))


def process_frame(model, gate, frame, now, send):
    score = float(model.predict(frame)["hey_jarvis_v0.1"])
    if gate.update(score, now):
        send("wake")
        return True
    return False


def listen(model, args):
    import sounddevice as sd
    from websockets.sync.client import connect
    from websockets.protocol import State

    gate = WakeGate(args.threshold)
    # Connect before opening the mic. A closed server socket also ends capture.
    host = f"127.0.0.1:{args.port}"
    with connect(f"ws://{host}/wake", origin=f"http://{host}", proxy=None,
                 open_timeout=5, close_timeout=2) as socket:
        with sd.InputStream(channels=1, dtype="int16", samplerate=RATE,
                            blocksize=BLOCK, device=args.device) as mic:
            print('Listening locally for "Hey Jarvis". Ctrl+C stops the microphone.')
            while socket.state is State.OPEN:
                frames, overflow = mic.read(BLOCK)
                if overflow:
                    print("Microphone overflow. Repeat the wake phrase.")
                    continue
                if process_frame(model, gate, frames[:, 0], monotonic(), socket.send):
                    print("Wake sent. Wait for Listening before your question.")
    print("Nomi disconnected. Microphone stopped.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--download", action="store_true", help="Fetch the three ONNX files once.")
    mode.add_argument("--check", action="store_true", help="Run local inference on silence.")
    mode.add_argument("--listen", action="store_true", help="Start local microphone capture.")
    parser.add_argument("--port", type=int, default=13219, help="Nomi's localhost port")
    parser.add_argument("--device", type=int, help="Input index from python -m sounddevice")
    parser.add_argument("--threshold", type=float, default=.5)
    args = parser.parse_args()
    if not 0 < args.threshold <= 1 or not 1 <= args.port <= 65535:
        parser.error("Use a threshold above zero through 1 and a valid localhost port.")
    if args.download:
        download()
    model = detector()
    if args.listen:
        return listen(model, args)
    import numpy as np
    gate = WakeGate()
    detections = []
    for i in range(25):
        process_frame(model, gate, np.zeros(BLOCK, dtype=np.int16), i * .08, detections.append)
    if detections:
        raise RuntimeError("Unexpected wake on silence.")
    print("Hey Jarvis ONNX model ready. No microphone or browser was used.")


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print("Listener stopped.")
    except Exception as error:
        raise SystemExit(f"Wake listener stopped: {error}") from error
