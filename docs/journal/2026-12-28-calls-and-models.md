# Calls, models and the sidebar

28 December 2026

**Goal:** a voice chat that feels like a phone call, on computers other than ours.

## Decisions

| Decision | Reason | Instead of |
|---|---|---|
| One click starts a call that keeps listening | People do not press a button between sentences | A button for each question |
| Silero decides what is a voice | Loudness could not tell typing from talking | A volume threshold |
| Playback pauses at the first sound of a voice, and continues if it was an echo | Waiting for the transcript felt slow | Lowering the volume |
| Piper as the default voice | A short phrase takes about 0.2 seconds | Kokoro, which sounds better and takes longer. It is still an option |
| Setups that match the computer | Most people do not know which model fits | A list of model names |
| The wake word runs in the page | It then hears the microphone of the device in front of you, also from a laptop | A separate Python program |

## What went wrong

- Typing on a keyboard started questions: 73 of 80 recordings with the first version, none of 80 with Silero.
- Nomi asked itself questions when its own voice reached the microphone. It now compares what it hears with what it is saying.
- Two copies of Nomi fought over the same graphics card. The launcher now offers to close the other one.

## Checked

Three questions in one call, interruptions, echoes, typing, silence and "That's all", with a simulated microphone.

## Left open

The only business it knew was written into the code. Nobody else could use that part.
