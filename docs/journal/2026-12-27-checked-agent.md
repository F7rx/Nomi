# An agent that is checked

27 December 2026

**Goal:** let a model decide which tool to use, without trusting what it says.

## Decisions

| Decision | Reason | Instead of |
|---|---|---|
| An AI agent node in n8n with memory and tools | The steps are visible on a canvas and each run can be opened | Fixed branches |
| Code checks every answer before it is spoken | A second model can be wrong in the same way as the first | A model that judges the model |
| Code does all arithmetic | A wrong price costs somebody money | Letting the model multiply |
| Refunds and complaints go to staff before the model sees them | No wording can talk a rule out of doing its job | A sentence in the prompt |
| Guides split at headings | Each passage answers one question | Pieces of 500 tokens |
| New questions, written after tuning | A score on known questions says little | One fixed list |

## What went wrong

- Prices with decimals were cut short. 27.90 was spoken as 90.
- The script that scored the answers compared tool results and not the spoken words, so it hid that mistake. It now reads what a person would hear.
- "One more page" was refused, because the check did not know that it changed the last price.

## Checked

Three sets of unseen questions in a row. Their first scores were 15 of 19, 15 of 20 and 17 of 21. Each set then joined the regular questions.

## Left open

Voice felt like sending messages, not like talking.
