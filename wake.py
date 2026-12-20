"""Optional foreground wake detector. Start explicitly with your own ONNX model."""
import argparse
import time
from pathlib import Path

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('model', type=Path)
    parser.add_argument('--threshold', type=float, default=0.65)
    parser.add_argument('--cooldown', type=float, default=4)
    parser.add_argument('--device', type=int)
    parser.add_argument('--port', type=int, default=3211)
    args = parser.parse_args()
    if not args.model.is_file() or args.model.suffix.lower() != '.onnx':
        parser.error('Provide a local openWakeWord ONNX model.')
    if not 0 < args.threshold <= 1 or args.cooldown < 1:
        parser.error('Threshold must be in (0,1], cooldown at least one second.')

    import numpy as np
    import sounddevice as sd
    from openwakeword.model import Model
    from websockets.sync.client import connect

    model = Model(wakeword_models=[str(args.model)], inference_framework='onnx')
    last = -float('inf')
    print('Wake detection active. Press Ctrl+C to stop. Audio stays in this process.')
    with sd.RawInputStream(samplerate=16000, channels=1, dtype='int16',
                           blocksize=1280, device=args.device) as mic:
        while True:
            frame, overflow = mic.read(1280)
            if overflow:
                continue
            score = max(model.predict(np.frombuffer(frame, dtype=np.int16)).values(), default=0)
            if score < args.threshold or time.monotonic() - last < args.cooldown:
                continue
            last = time.monotonic()
            try:
                with connect(f'ws://127.0.0.1:{args.port}/wake', open_timeout=2) as ws:
                    ws.send('wake')
                print('Wake sent')
            except OSError as exc:
                print('Cannot contact Nomi:', exc)

if __name__ == '__main__':
    try:
        main()
    except KeyboardInterrupt:
        print('Wake detection stopped.')
