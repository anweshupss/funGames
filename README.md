# Game Night

| Game | Players | What it is |
| --- | --- | --- |
| Chess | 2 | Full rules, optional clocks |
| UNO | 2–10 | Uno rules; **Ruthless** mode follows Uno No Mercy (168 cards, stacking, 7-0, 25-card knockout) |
| Bluff | 2–10 | Claim a rank, call the liars |
| Texas Hold'em | 2–9 | No-limit poker with play chips, side pots, rising blinds |
| Indian Rummy | 2–6 | 13-card points rummy, wild joker, automatic scoring |
| Jaipur | 2 | Trading duel in the style of Jaipur, best of three |
| Splendor | 2–4 | Gem engine-builder in the style of Splendor |
| Catan | 3–4 | Island settling in the style of Catan |

It is a web app. It runs in any browser (Android, iPhone, laptop), installs to the home screen, and can be wrapped into an APK.

Each game module exports `meta`, `setup`, `move`, `result`, `describe`, `toAct`, an optional `removePlayer`, and the view functions `render` and `reset`. Register a new game in `js/games/index.js`.

Moves run inside a database transaction, so two players acting at the same moment can't corrupt a game. Engines are pure functions of the state, which makes them testable in Node without a browser.
