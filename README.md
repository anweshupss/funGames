# Game Night

Play with friends anywhere:

| Game | Players | What it is |
| --- | --- | --- |
| Chess | 2 | Full rules, optional clocks |
| Color Clash | 2–10 | Uno rules; **Ruthless** mode follows Uno No Mercy (168 cards, stacking, 7-0, 25-card knockout) |
| Bluff | 2–10 | Claim a rank, call the liars |
| Texas Hold'em | 2–9 | No-limit poker with play chips, side pots, rising blinds |
| Indian Rummy | 2–6 | 13-card points rummy, wild joker, automatic scoring |
| Market Duel | 2 | Trading duel in the style of Jaipur, best of three |
| Gem Guild | 2–4 | Gem engine-builder in the style of Splendor |
| Hexlands | 2–4 | Island settling in the style of Catan |

UNO, Jaipur, Splendor and Catan are trademarks of their publishers, so their versions here use original names, card art and card sets. The rules work the same way.

Every room has a chat and a **Join call** button that opens your meeting app (Meet, Zoom, WhatsApp, Discord, Jitsi). The call keeps running in the background while you play.

It is a web app. It runs in any browser (Android, iPhone, laptop), installs to the home screen, and can be wrapped into an APK.

---

## 1. Try it on one device (2 minutes)

Rooms live on your device until online play is set up (step 2), so you can test right away.

1. Put the folder online (step 3), or run a local server in the folder: `python3 -m http.server 8000`, then open `http://localhost:8000`.
2. Open the page in **two tabs**, give each a different name, create a room in one and join it from the other.

Use two separate tabs, not a duplicated tab (a duplicate shares the same player identity).

## 2. Turn on online play with Firebase (one time, ~10 minutes, free)

Firebase is Google's backend service. Its free Spark plan covers a friend group comfortably: 100 people connected at once, 1 GB stored, 10 GB downloaded per month. No credit card needed.

1. Go to **console.firebase.google.com**, sign in with a Google account, and **create a project** (Google Analytics is not needed).
2. Open **Realtime Database** (left menu, or type it in the console's search bar) → **Create database**. Pick the location closest to most of your friends, start in **locked mode**.
3. In the database's **Rules** tab, replace everything with the contents of `database.rules.json` from this folder and press **Publish**.
4. Open **Authentication** → **Get started** → **Sign-in method** → **Anonymous** → **Enable** → **Save**. Players never see a login screen; each device gets a private ID.
5. Open **Project settings** (gear icon) → **General** → **Your apps** → the **web** icon `</>`. Give it any nickname, skip Firebase Hosting, and register.
6. Copy the `firebaseConfig` values it shows into `js/config.js`. Check that `databaseURL` is filled in. If the snippet doesn't have it, copy the URL shown at the top of the Realtime Database **Data** tab.

The `apiKey` in a Firebase web config is not a secret. Access is controlled by the rules (step 3) and anonymous sign-in (step 4).

## 3. Put the site online (free)

Pick one.

**Netlify Drop (easiest, no tools)**

1. Open **app.netlify.com/drop** and drag the whole `gamenight` folder onto the page.
2. Sign up or log in when asked, so the site is yours and stays up.
3. New free Netlify sites start **private**. Open the project and use **Make public**, or your friends will see an access page.
4. To update later, open the project → **Deploys** and drag the folder in again.

**GitHub Pages**

1. Create a free GitHub account and a **public** repository.
2. **Add file → Upload files**, drag in everything inside the `gamenight` folder, commit.
3. **Settings → Pages** → deploy from the `main` branch, `/ (root)` folder.
4. Your site appears at `https://<username>.github.io/<repository>/` within a minute or two.

If you want the APK to open without a browser address bar (section 5), name the repository `<username>.github.io` so the site sits at the domain root.

## 4. Play

- **Create a room**, then **Invite friends** sends the link through WhatsApp or any app. Friends can also type the 5-letter code.
- Everyone taps **I'm playing the next game** (on by default). The host picks the game and options and presses **Start**.
- **Join call**: the host adds a meeting link once per room. Everyone taps **Join call**, joins in their meeting app, and switches back to the game. Audio keeps going.
- If the host drops out, the next person who joined becomes host automatically.
- If someone disconnects mid-game, the host can **Menu → Remove a player from this game** so the rest can continue.
- **Hexlands**: during setup the board glows where you can build; tap a corner for a settlement, then an edge for its road. On your turn use Road / Settlement / City to light up the legal spots.
- **Rummy**: tap cards and **Group** to arrange your hand; the label under each group says whether it's a valid sequence or set. Your arrangement is saved on your device. At the end of a round the app scores everyone using their best possible arrangement, so nobody needs to submit cards.

**Install it like an app** (no APK needed):

- Android, Chrome: menu ⋮ → **Add to Home screen** / **Install app**.
- iPhone, Safari: Share → **Add to Home Screen**. iPhones can't install APKs, so this is how iPhone friends get the app.

## 5. Make an Android APK (optional)

1. Your site must be online (step 3).
2. Go to **pwabuilder.com**, paste your site's address, and start. It checks the app manifest and service worker; both are already included.
3. Choose **Package for stores → Android → Generate package**. Keep the suggested settings and let it create a new signing key.
4. The download contains an **.apk** you can install directly. It also has an `.aab` (only for the Play Store, ignore it), an `assetlinks.json` and your **signing key**. Keep the key safe. You need it to make updated APKs that install over the old one.
5. Copy `assetlinks.json` into the `gamenight` folder (next to `index.html`) and redeploy. The included `_redirects` file makes Netlify serve it at `/.well-known/assetlinks.json`, where Android looks for it. (On GitHub Pages, put it in a `.well-known` folder instead.) Without it the app still works but shows a small browser address bar at the top.
6. Send the `.apk` to friends. Android asks them to allow installs from the app they opened it in (WhatsApp, Files, Chrome).

The APK loads your hosted site, so **updates to the site reach every APK user automatically**. You only build a new APK if you change the app's name or icon.

**Heads-up on sideloading.** Google is rolling out developer verification for apps installed outside the Play Store. It started in September 2026 in Brazil, Indonesia, Singapore and Thailand and is planned to go global in 2027. A free "limited distribution" developer account covers sharing with up to 20 devices, and Google has announced an advanced flow that lets users install unverified apps. The home-screen install above is not affected at all.

## Updating the app

Edit files, then redeploy (drag the folder into Netlify again, or upload changed files to GitHub). Open apps pick up the new version on their next load.

## Good to know

- **Cheating**: the game state is shared between all players' devices and the app only *shows* you your own cards. Someone with developer tools open in a browser could peek. It's built for friends, not strangers.
- **Free-tier limits**: if you ever exceed them, Firebase switches the database off instead of charging you.
- **Old rooms** take a few kilobytes each. You can delete them anytime in the Realtime Database **Data** tab.

## Troubleshooting

| What you see | Fix |
| --- | --- |
| "Anonymous sign-in is switched off" | Step 2.4: enable Anonymous in Authentication → Sign-in method. |
| "The database refused access" | Step 2.3: paste `database.rules.json` into the Rules tab and Publish. |
| "databaseURL is missing" | Step 2.6: copy the URL from the Realtime Database Data tab into `js/config.js`. |
| Friends see a Netlify access page | Step 3: use **Make public** on the Netlify project. |
| Sign-in fails only on your site's address | Add the site's domain under Authentication → Settings → Authorized domains. |
| Still in demo mode after adding config | Make sure `apiKey`, `projectId` and `databaseURL` are all filled in, then reload. |

## For tinkerers

```
index.html            app shell
css/app.css           all styles (carrom-board theme)
js/config.js          Firebase settings ← you edit this
js/app.js             rooms, lobby, chat, call link, game screen
js/net.js             Firebase back end + demo back end (same API)
js/ui.js, cards.js    DOM helpers, playing-card rendering
js/games/*.js         one file per game: rules engine + view
tests/                rules tests (node tests/run-all.js)
```

Each game module exports `meta`, `setup`, `move`, `result`, `describe`, `toAct`, an optional `removePlayer`, and the view functions `render` and `reset`. Register a new game in `js/games/index.js`.

Moves run inside a database transaction, so two players acting at the same moment can't corrupt a game. Engines are pure functions of the state, which makes them testable in Node without a browser.
