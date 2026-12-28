# Plugins

A plugin adds a command to the message box. Type `/` to see the list, or open **Plugins** in the sidebar to switch them on and off.

| Command | What it does | Answered by |
|---|---|---|
| `/calc (40 * 0.5) * 0.9` | Exact arithmetic | Code |
| `/convert 12 km to miles` | Length, weight, volume, time, speed, data and temperature | Code |
| `/date 2027-01-15` | The weekday and how many days are left | Code |
| `/count` | Words, characters and reading time of a text or an attached file | Code |
| `/translate to Spanish: …` | Translation, into French if you name no language | Chat model |
| `/simplify` | A hard text in plain words | Chat model |
| `/quiz` | Three questions with answers. Off at first | Chat model |
| `/email` | A short, polite email. Off at first | Chat model |

## Make your own

Choose **Make a plugin**, give it a name and a command, and write what the model should do. `{text}` is replaced by the message. **Share** saves it as a file that someone else can **Import**:

```json
{
  "name": "Summary",
  "command": "summary",
  "about": "Shortens a text to three points",
  "prompt": "Summarize the text below in three bullet points.\n\n{text}"
}
```

Plugins are kept in the browser you made them in.

## Why imported plugins are safe to open

An imported plugin is text only. Nomi reads the four fields above, ignores everything else and never runs code from the file. It shows you the instruction before you add it. A plugin message goes to general chat, never to the print desk, so it cannot change a price, a rule or an order. A bad instruction can still make the model write a bad answer, so read it first.

The tools are part of Nomi, in [plugins.js](../public/plugins.js). The calculator has its own small parser and does not use `eval`.
