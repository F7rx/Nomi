# Wake word

Say **"Hey Jarvis"** and Nomi starts to listen. The wake word uses [openWakeWord](https://github.com/dscripka/openWakeWord), a pretrained model that runs on your own computer.

## In the page

1. Click **Hey Jarvis** at the bottom of the sidebar and allow the microphone. It shows **Asleep**.
2. Say "Hey Jarvis". When it shows **Awake**, ask a question. Follow-up questions need no name, and you can talk over an answer.
3. Stay silent for about seven seconds, or say "That's all". Nomi goes back to sleep.

Click the button again, or press Escape while it sleeps, to close the microphone. The tab has to be visible.

While Nomi sleeps, each 80 ms of sound is scored inside the page and dropped. Two scores in a row above 0.5 wake it. The score must then fall, and eight seconds must pass, before it can wake again. Setup downloads the three models, about 4 MB. If the button is missing, run `node campus/models.mjs` and restart Nomi.

Nomi's older **Hey Nomi** control is in Settings. It uses a speech pack built into Chrome.

## The separate Python listener

The same models can also run outside the browser. This is optional. In **Models**, then **Voice**, turn on **Use the separate wake companion**. Use one listener at a time.

### Set up once

Use Windows x64 with Python 3.12. If it is missing, run `winget install Python.Python.3.12` and open a new terminal. From the Nomi folder, run these PowerShell commands after the normal Nomi setup. Internet access is needed for the packages and three ONNX files.

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe optional/wake.py --download
```

If an existing `.venv` reports **No Python at**, it was created with a Python that is no longer there. Run `python -m venv --upgrade .venv` to repair it.

The download command checks each model’s digest and runs inference on silence. Use `--check` to repeat the check offline. Both commands leave the microphone closed. The models live in `optional/models/` and stay outside the repository.

### Demonstrate a turn

1. Start Nomi and use a local model, not a cloud one. In **Models**, then **Voice**, choose an English listener that is on this computer. Test the microphone once and allow browser access.
2. At the bottom of the same tab, turn on **Use the separate wake companion**, then close **Models**. This permission lasts only in this tab.
3. In PowerShell, run `.\.venv\Scripts\python.exe optional/wake.py --listen`. If the chat address uses a different port, add `--port` followed by that number. The default is 13219.
4. Return to the focused chat with an empty draft. Say **“Hey Jarvis”**. Once **Listening** appears, ask **“What do I need to collect my order?”** and pause. Check the transcript, guide citation and spoken answer. The chat returns to standby automatically.
5. Try unrelated speech. It should leave the draft unchanged. After eight seconds, repeat the wake phrase and ask **“Check order 1042.”** Verify the pickup reference.

**Stop both listeners when finished.** Escape in the browser disarms the tab. Press Ctrl+C in the PowerShell listener to release the companion microphone. Closing a browser tab alone leaves the companion running while the server is active.

### What the microphone sends

The Python process scores 80 ms frames of 16 kHz mono sound in memory. Two consecutive predictions at or above 0.5 send one `wake` event to Nomi’s loopback WebSocket. No audio leaves that process. After a trigger, the score must drop below half the threshold and eight seconds must pass before another trigger. The browser ignores triggers while speaking, busy, unfocused or holding a draft.

For each accepted trigger, the browser opens its own microphone, ends the turn after about 0.9 seconds of silence and sends PCM to local Whisper. Ordinary chats can save text in local history. Choose temporary chat for a rehearsal. Nearby voices and speaker echo can cause false activations. Use a headset and fictional questions.

If detection is unreliable, try `--threshold 0.65` to reject more background sound, or `--threshold 0.4` for a quieter speaker. Run `.\.venv\Scripts\python.exe -m sounddevice` to list devices and set `--device 3` with your input index.

### Repeat the checks

The first command uses simulated scores. The second runs the same suite plus real ONNX inference against two positive Kokoro recordings and a negative print question. These checks use no microphone, browser or cloud service. The optional audio test also requires the installed campus models and Node.js.

```powershell
python -m unittest discover -s optional -v
$env:NOMI_TEST_WAKE_AUDIO = '1'
.\.venv\Scripts\python.exe -m unittest discover -s optional -v
Remove-Item Env:\NOMI_TEST_WAKE_AUDIO
```

The [openWakeWord project](https://pypi.org/project/openwakeword/0.6.0/) distributes its code under Apache 2.0 and its pretrained models under [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). The noncommercial restriction matters when adapting this classroom demonstration. See the [upstream microphone example](https://github.com/dscripka/openWakeWord/blob/main/examples/detect_from_microphone.py) and [model release](https://github.com/dscripka/openWakeWord/releases/tag/v0.5.1).
