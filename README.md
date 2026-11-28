# Game Night

Play with friends anywhere, with a call running in the background.

**Board & party games**

| Game | Players | Notes |
| --- | --- | --- |
| Chess | 2 | Classic black-and-white board, wooden piece sounds, the mated king crumbles to rubble, optional clocks |
| Catan | 2–6 | Rulebook beginner island with its starting settlements and roads; 5–6 players get the extension island with paired turns; trade with everyone or chosen players |
| Splendor | 2–4 | Full 90-card set and 10 nobles, printed-card layout, a different cut for every gem, your tokens and bought cards stacked by gem |
| Jaipur | 2 | Best of three, goods tokens, bonus tokens, camel bonus |
| Uno | 2–10 | Classic, **No Mercy**, **UNO Flip** (Light and Dark sides) and **Liar’s UNO** (bluff face down, call the liars) |
| Phase 10 | 2–6 | All 10 phases (or a shorter 5/7-phase game), wilds, skips, hits, auto-scoring |

**Playing cards**

| Game | Players | Notes |
| --- | --- | --- |
| Court Piece (Rang) | 4 | Partners opposite, 7 hands wins the deal, Court bonus |
| Call Break | 4 | Call your hands, spades trump; call 3 and make 5 scores 3.2 (optional Call Bridge rule: 2+ extra hands counts as a miss) |
| 3-2-5 (Teen Do Paanch) | 3 | 5-3-2 targets rotate; overmakers pull cards next deal |
| Indian Rummy | 2–6 | 13 cards, wild joker, auto-scoring with each player's best arrangement |
| Texas Hold'em | 2–9 | No-limit, play chips, side pots, rising blinds, 🃏 hand-ranking chart at the table |
| Bluff | 2–10 | Claim a rank, call the liars |
| 99 | 2–8 | King jumps to 99, J/Q are 10; optional twists (4 reverses, 9 holds, 10 subtracts) |
| Go Fish | 2–6 | Ask, fish, collect books |

What's in the box: printed cards, card dealing and dice animations, a victory celebration, sounds, profile pictures (emoji or your own photo), optional **Google sign-in with your game history**, a chat that pops up in the corner, and light or dark theme.

It's a web app: it runs in any browser, installs to the home screen, and can be wrapped into an APK.

---

## Update your site

**1. Firebase (one time, about 3 minutes, needed for Google sign-in and history)**

1. Firebase console → **Authentication** (under **Security** in the left menu) → **Sign-in method** → **Add new provider** → **Google** → **Enable**, pick your support email → **Save**.
2. Authentication → **Settings** → **Authorized domains** → **Add domain** → `anweshupss.github.io` (skip if it's already listed).
3. **Realtime Database → Rules**: replace everything with the contents of `database.rules.json` from the zip → **Publish**. (It adds a private `users/<uid>` area for each player's profile and history.)

Everything else works without these steps; only Google sign-in and saving history need them.

**2. GitHub Pages**

1. Open your repository on github.com → **Add file → Upload files**.
2. Unzip `game-night.zip` and drag **everything inside** the `gamenight` folder (including the `css`, `js`, `icons` and `tests` folders) onto the page. Files with the same name are replaced.
3. Press **Commit changes**. The site updates within a minute or two.
4. Optional tidy-up: these old files are no longer used and can be deleted: `js/games/index.js`, `js/games/clash.js`, `js/games/market.js`, `js/games/gemguild.js`, `js/games/hexlands.js`, `js/games/chess3d.js`, `tests/bluff.test.js`, `tests/clash.test.js`, `tests/gemguild.test.js`, `tests/hexlands.test.js`, `tests/market.test.js`.

**Netlify**: open the project → **Deploys** and drag the `gamenight` folder in.

Open apps pick up the new version the next time they load (close and reopen the app if it still shows the old one).

## Try it on one device

Open your site with `?demo` at the end (for example `https://<you>.github.io/?demo`) in **two separate tabs**. Each tab is a separate player and rooms live on that device only. Without `?demo` you play online through Firebase; add `?as=2` to a second tab to get a second online identity.

## Play

- **Create a room**, then **Invite** shares the link (WhatsApp or anything). Friends can also type the 5-letter code.
- **Profile**: tap your name on the home screen to change your name and picture (emoji, colour, or a photo).
- **Google sign-in (optional)**: Profile → **Sign in with Google**. Your name, picture and every finished game are saved to your account, on any device. **📜 My games** on the home screen shows your record: games, wins, win rate, per-game stats and each session (date, length, players, result). Signing in keeps the guest identity, so rooms you're in carry on.
- **Settings** (⚙️ or ⋮ → Settings): light/dark theme, card table colour, sound.
- **Seating**: the host uses ▲▼ in the lobby to set the order. In Court Piece, seats 1 & 3 and 2 & 4 are partners.
- **Call**: start a call in Meet, Zoom, WhatsApp or Discord, paste the link with **📞 Call**, and everyone gets a **Join call** button. Switch back to the game; the call keeps going.
- **Chat**: hidden until you want it. New messages pop up in the corner for a few seconds; tap one, or 💬, to open the chat, ✕ to hide it. Emoji reactions float up from your seat.
- If the host drops out, the next person who joined becomes host. The host can **⋮ → Remove a player from this game** if someone disconnects.

**Game tips**

- **Chess**: tap a piece then a square, or drag it. Legal squares light up.
- **Uno modes**: pick Classic, No Mercy, UNO Flip or Liar’s UNO in the lobby. In Liar’s UNO, cards with white corners go face down: tap one, choose what you say it is, and the others get **🤥 Liar!** / **✓ Believe** buttons.
- **Phase 10**: tap cards to select them. **✨ Lay down Phase N** finds your phase for you (or lays exactly the cards you selected). After that, select one card and tap a glowing group to hit, and select one card to discard.
- **Cards**: tap a card to lift it, tap again to play it. Cards you can't play are dimmed.
- **Catan**: with the beginner set-up everyone starts with the rulebook's settlements, roads and starting cards, so the first player just rolls. On your turn choose Road / Settlement / City to light up the legal spots. The building-cost card highlights what you can afford. **🤝 Trade** shows how many of each card you have, your harbour rates, and lets you offer to everyone or only the players you pick. With 5–6 players the player three seats on gets a paired turn after each turn (build and bank trades only). Officially Catan is 3–4 players (5–6 with the extension); 2 players is a casual duel here.
- **Rummy**: select cards and tap **Group**, or use **Auto-arrange**. Labels show which groups are valid. Declare when everything is grouped.
- **3-2-5**: if you made extra hands last deal, you pull a face-down card from someone who fell short and give one back.

**Install it like an app**: Android Chrome → menu ⋮ → **Install app**. iPhone Safari → Share → **Add to Home Screen**.

## Android APK (optional)

1. Go to **pwabuilder.com**, paste your site's address, and start.
2. **Package for stores → Android → Generate package**, keep the suggested settings.
3. Install the `.apk` from the download; keep the signing key for future updates.
4. To hide the address bar, add PWABuilder's `assetlinks.json` to your site at `.well-known/assetlinks.json` (on GitHub Pages: create the file with **Add file → Create new file**; the included `.nojekyll` makes GitHub serve it).

The APK loads your hosted site, so site updates reach every APK user automatically.

Google is rolling out developer verification for sideloaded apps (from September 2026 in a few countries, planned globally in 2027). A free limited-distribution account covers up to 20 devices. The home-screen install is not affected.

## Good to know

- **Cheating**: every device holds the full game state and the app only shows you your own cards. Someone with browser developer tools could peek. It's built for friends.
- **Free-tier limits**: if you ever exceed them, Firebase switches the database off rather than charging you.
- **Old rooms** take a few kilobytes. Delete them anytime in Realtime Database → Data (leave the `users` branch; that's everyone's history).
- **Card art**: cards and boards are original drawings in each game's layout, not copies of the published artwork.

## Troubleshooting

| What you see | Fix |
| --- | --- |
| "Anonymous sign-in is switched off" | Firebase → Authentication → Sign-in method → enable Anonymous. |
| "The database refused access" | Paste `database.rules.json` into Realtime Database → Rules and Publish. |
| Sign-in fails only on your site's address | Add the site's domain under Authentication → Settings → Authorized domains. |
| Still seeing the old version | Close the app or tab fully and reopen it. |
| "Google sign-in is switched off" | Firebase → Authentication → Sign-in method → Google → Enable. |
| Google window says the domain isn't authorised | Authentication → Settings → Authorized domains → add `anweshupss.github.io`. |
| "History not saved" / "database refused access" after signing in | Publish the new `database.rules.json` (Realtime Database → Rules). |
| Google sign-in won't open inside the installed app | Open the site in Chrome and sign in there once; the app shares Chrome's sign-in. |

## For tinkerers

```
index.html             app shell + loading dice
css/app.css            core styles (themes, table, cards)
js/config.js           Firebase settings
js/app.js              profiles, Google sign-in, history, rooms, lobby, chat, call link, game screen, celebrations
js/net.js              Firebase back end + same-device demo back end (same API)
js/ui.js, fx.js        DOM helpers, sheets; dice, confetti, sounds
js/cards.js, table.js  printed playing cards; seats, dealing and fly animations
js/avatars.js          profile pictures
js/games/catalog.js    names, options and rules for every game
js/games/<game>.js     one file per game: rules engine + view (+ trick.js shared by trick games)
tests/                 rules tests: node tests/run-all.js
```

Each game module exports `setup`, `move`, `result`, `toAct`, an optional `removePlayer`, and `view()`. Engines are pure functions of the state, so the tests run them in Node with random bots. Moves run inside a database transaction, so two players acting at once can't corrupt a game.
