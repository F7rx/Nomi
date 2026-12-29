# web

The page, in plain HTML, CSS and JavaScript modules. The server sends these files as they are.

| Folder | Job | Start reading at |
|---|---|---|
| `js/chat/` | The message box, messages, code and tables, files, plugins, search and saved chats | `send.js` |
| `js/voice/` | Microphone, wake words, the "Mhm", voices, interruptions and the moving wave | `call.js` |
| `js/pages/` | Settings, desks, models, library, plugins and the trace panel | the page's own file |
| `js/shared/` | State, look, sidebar, logos, animations and small helpers | `state.js` |
| `css/` | `tokens.css` holds every colour and size, `motion.css` every animation. The other files follow the parts of the page | `tokens.css` |
| `sounds/` | The recorded "Mhm" in four versions | |

`js/main.js` connects everything. `js/shared/start-look.js` runs first, so the page never flashes in the wrong colours.

Answers use the reading size that people know from ChatGPT: 16 px text with 28 px lines, in a column 768 px wide.

## Animations

Each effect has a name in the `effects` list of `js/shared/appearance.js`, for example `dots`, `beam` or `tilt`. The name becomes an attribute on the page, so CSS switches the effect off with `[data-beam=off]` and JavaScript asks `effectOn('beam')`. Durations are multiplied by `--pace`, which is how the speed setting works.

To add one: put it in `effects`, write it in `motion.css` or `motion.js`, and add its switch to the **Animations** page in `js/pages/settings.js`. A test fails if one of these is missing.
