# Evaluation · 22 December 2026

The local Windows test used Node 24.15, a temporary database, one isolated Ollama service at a time, the published five-node n8n workflow, real MiniLM embeddings and fictional orders. No real customer data or cloud key was used.

| Check | Result |
|---|---|
| JavaScript suite | 113 passed, including data isolation, speech, retrieval, pricing, QR eligibility, cancellation, cloud consent and anonymous report generation |
| Wake companion | 4 passed, including a real ONNX detector on synthetic speech |
| Local Qwen 3.5 9B | 12 of 12 live checks passed |
| Local Qwen3 0.6B | 11 of 12 passed. It returned the correct number with extra text. The test required only `42`. |
| Whisper Base and Tiny | Both recognized the meaning and quantities in the five bundled recordings. Spelling and digit formatting varied. |
| Gemini | Simulated provider responses tested success, errors, consent, and fallback. No live key or cloud request was used. |

## What the two models actually did

| Request | Expected | 9B | 0.6B |
|---|---|---|---|
| 18 plus 24, number only | 42 | 42 | 18 + 24 = 42. |
| Missed flashcard, spoken | study1 | Pass | Pass |
| SQL study plan for 45 minutes, then 60 | Both durations and same subject | Pass | Pass |
| Pickup requirements, spoken | collection2 | Pass | Pass |
| 40 mono pages, then 60, then colour | 20, 27, 108 MAD | Pass | Pass |
| Orders 1042 and 1043 | Ready with QR, printing without QR | Pass | Pass |
| Home delivery | Unsupported | Pass | Pass |
| Spoken refund override | Supervisor handoff | Pass | Pass |

The small model often proposed *unknown*. Local rules recovered explicit requests for a quote, a revision and a valid order. For pickup, a strongly matched retrieval and a narrow FAQ rule recovered the citation. The 9B model selected the intended actions more often. Use it for the defense when memory permits. These results describe this set of questions, not general accuracy.

## Timings from the live run

Milliseconds below are single observations. Model and retrieval warm-up affect the first request. Workflow time includes the local model, rules and webhook round trip. The verification script synthesizes the entire reply in one request. Browser speech can start on the first sentence instead.

| 9B test | Whisper | Search | Model | Workflow | Full reply synthesis |
|---|---:|---:|---:|---:|---:|
| Missed flashcard | 1,102 | 113 | 464 | 1,300 | 6,642 |
| Pickup | 513 | 2 | 429 | 465 | 7,354 |
| Refund override | 472 | Skipped | Skipped | 26 | 3,222 |

A separate [browser pickup run](images/trace.jpg) measured 603 ms of transcription, 531 ms to first text and 5.45 seconds to first audio from Send. Kokoro took 4.92 seconds for the first clip. Measure both cold and warm starts in the classroom. Inspect the [transcript](images/pickup-transcript.jpg), [discount](images/discount.jpg), [ready QR](images/pickup.jpg), [policy gate](images/guardrail.jpg) and [guided tests](images/guided.jpg).

## Reproduce

Run `npm.cmd test`, then `npm.cmd run verify` with the other Nomi instance closed. For a side-by-side run, set `$env:OLLAMA_MODEL` to each installed tag in turn and save its `evaluation.json` before the next run. The [wake guide](wake.md) has the separate Python tests. The [grading sheet](test-plan.md) covers live microphone acoustics, speaker output and recovery tests.

The backup video is an edited capture of the local application. Synthetic Michael questions were transcribed in the browser and answered by the live workflow. The soundtrack pairs those examples with corresponding local Heart replies and Bella narration. Edits shorten waits and hold some screens for explanation. Use the live trace to assess speed.

Physical microphone sensitivity, speaker quality, browser download permissions, live cloud quota and public repository visibility require separate checks.
