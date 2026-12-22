"""Run python -m unittest discover -s optional. No packages or microphone required."""

import os
from pathlib import Path
import subprocess
import unittest
from unittest.mock import Mock
from wake import BLOCK, RATE, WakeGate, detector, process_frame


class WakeGateTests(unittest.TestCase):
    def test_only_local_wake_event_is_emitted(self):
        model = Mock()
        model.predict.side_effect = [{"hey_jarvis_v0.1": value}
                                     for value in (0, .9, .12, .9, .86, .93, .84)]
        sent = []
        gate = WakeGate()
        for i in range(7):
            process_frame(model, gate, b"private sample", i * .08, sent.append)
        self.assertEqual(sent, ["wake"])

    def test_sustained_sound_cannot_retrigger_until_release_and_cooldown(self):
        gate = WakeGate()
        self.assertFalse(gate.update(.98, 1))
        self.assertTrue(gate.update(.96, 1.08))
        self.assertFalse(gate.update(.94, 10))
        self.assertFalse(gate.update(.94, 10.08))
        self.assertFalse(gate.update(.02, 10.16))
        self.assertFalse(gate.update(.91, 10.24))
        self.assertTrue(gate.update(.92, 10.32))
        self.assertFalse(gate.update(.02, 10.40))
        self.assertFalse(gate.update(.91, 14))
        self.assertFalse(gate.update(.94, 14.08))
        self.assertFalse(gate.update(.93, 18.4))
        self.assertTrue(gate.update(.91, 18.48))

    def test_invalid_or_low_predictions_do_not_wake(self):
        gate = WakeGate(.8)
        for score in (.79, .79, float('nan'), 1.2, .99, -1, .97):
            self.assertFalse(gate.update(score, 0))

    @unittest.skipUnless(os.getenv('NOMI_TEST_WAKE_AUDIO') == '1', 'optional local model test')
    def test_kokoro_audio_through_real_onnx_detector(self):
        """Exercise positive and negative examples without a microphone or a live tab."""
        import numpy as np
        script = """
          import {speak} from './campus/ai.mjs'
          import {micInput} from './campus/test/audio.mjs'
          for(const [voice,text] of [['am_michael','Hey Jarvis!'],['af_heart','Hey Jarvis!'],
                                     ['af_bella','How much for forty pages?']]){
            const pcm=micInput(await speak(text,voice))
            const clip=Buffer.alloc(32000*4)
            clip.set(Buffer.from(pcm.buffer,pcm.byteOffset,pcm.byteLength),28000)
            process.stdout.write(clip)
          }
        """
        raw = subprocess.check_output(['node', '--input-type=module', '-e', script],
                                      cwd=Path(__file__).resolve().parents[1], timeout=120)
        model = detector()
        for clip, expected in zip(np.frombuffer(raw, dtype=np.int16).reshape(3, -1), [1, 1, 0]):
            gate, sent = WakeGate(), []
            for n, frame in enumerate(clip.reshape(-1, BLOCK)):
                process_frame(model, gate, frame, n * BLOCK / RATE, sent.append)
            self.assertEqual(sent, ['wake'] * expected)


if __name__ == "__main__":
    unittest.main()
