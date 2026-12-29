# Wake word

Say the phrase, hear "Mhm?", and ask. Everything described here runs on your own computer.

## Use it

1. Choose the phrase under **Settings**, then **Voice**.
2. Click the phrase at the bottom of the sidebar and allow the microphone. It shows **Asleep**.
3. Say the phrase. When Nomi answers, ask your question. Follow-up questions need no name, and you can talk over an answer.
4. Stay silent for about seven seconds, or say "That's all". Nomi goes back to sleep.

You can also ask in one breath with "Hey Nomi" or your own phrase: "Hey Nomi, what time do you open?"

Click the button again, or press Escape while Nomi sleeps, to close the microphone. The tab has to be visible.

## Two ways to listen

| | "Hey Jarvis" | "Hey Nomi" and your own phrase |
|---|---|---|
| Recognized by | [openWakeWord](https://github.com/dscripka/openWakeWord), trained for this phrase | Whisper Tiny, which reads each short remark |
| Before that | Nothing. It scores every 80 ms of sound | Silero waits for a voice and a pause of 0.4 seconds |
| Work for the computer | About 3 ms for each 80 ms of sound | Nothing while it is quiet, about 0.3 seconds after each remark |
| Mistakes | Very few | More, because it depends on how a name is written |

Whisper writes names the way they sound. "Hey Nomi" may become "Hey, Naomi" or "Hey know me". Nomi therefore compares sounds and not letters, in [phrase.js](../web/js/voice/phrase.js). That is also why "Hey Naomi" wakes it.

In a test with four computer voices and light noise, Nomi heard "Hey Nomi" 22 of 24 times, "Hey Luna" 16 of 16 and "Okay computer" 8 of 8. Of 48 other sentences, only the four that began with "Hey Naomi" woke it.

## Choose a good phrase

- Two to four words, starting with "Hey" or "Okay"
- A name with at least two syllables and clear consonants. "Hey Luna" works better than "Hey Bo"
- Nothing that people around you say anyway

Nomi explains what is wrong when a phrase is too short.

## The "Mhm"

It is a recording, not a computer voice. A speech model reads "Mhm" as three letters, so Nomi never sends it one. The four recordings are in `web/sounds/`, and the [README](../README.md#credits-and-licenses) names the people. **A different one each time** never repeats the same recording twice in a row.

To add your own, save a mono WAV of under one second as `web/sounds/mhm-<name>.wav` and add the name to [greeting.js](../web/js/voice/greeting.js).

## Privacy

Until the phrase is heard, sound is checked in short pieces and dropped. Nothing is saved or shown. With "Hey Nomi", remarks of up to nine seconds go to Whisper on this computer, and the text is dropped after the check.

## License

The code of openWakeWord is under Apache 2.0. Its pretrained models are under [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/), so "Hey Jarvis" is for noncommercial use only. The other phrases do not use these models.
