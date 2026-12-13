# fishing-game

[![make.fun · best-fishing-game-20261213-1200](https://make.fun/badge/best-fishing-game-20261213-1200.svg)](https://make.fun/bounty/best-fishing-game-20261213-1200?utm_source=github&utm_medium=readme&utm_campaign=best-fishing-game-20261213-1200)
[![rank](https://make.fun/badge/best-fishing-game-20261213-1200/649431326-commits/fishing-game/rank.svg)](https://make.fun/bounty/best-fishing-game-20261213-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-fishing-game-20261213-1200)
[![reward](https://make.fun/badge/best-fishing-game-20261213-1200/649431326-commits/fishing-game/reward.svg)](https://make.fun/bounty/best-fishing-game-20261213-1200?utm_source=github&utm_medium=readme&utm_campaign=best-fishing-game-20261213-1200)

First Cast — one dawn, one dock, twenty casts. Charge the cast and throw far to reach deeper, richer water; watch the bobber and strike the instant it dips; then fight the fish in on a tension meter — hold to reel, ease off before the line snaps. Every catch lands in the log with its species, weight and value, and the dock shop shows what the day was worth: sell the catch, buy sweet bait for rarer fish or a willow rod for a stronger line, and try to clear 300 coins before the casts run out. Seven original species from Dawn Minnow to Golden Koi, original canvas art and WebAudio sound, no assets, no network — just static files in a desktop browser.

## Run it

```sh
node main.ts --output out
# then open out/game/index.html in a desktop browser
```

Or play straight from the repo:

```sh
python3 -m http.server --directory game 8000
# open http://localhost:8000/ in a desktop browser
```

Hold `Space` or the mouse to charge the cast, release to throw. Press again the instant the bobber dips to strike, then hold to reel and release when the tension nears the red. `P` pauses, `R` starts a new dawn, `M` toggles sound.

## How it works

- `main.ts` (Node 22) packs the entry: it copies `game/` and `screenshots/` into the output directory and writes `dossier.json` with `buildDossier` from `vendor/makefun-game.ts` (the kit's vendored library, copied unchanged). Deterministic — no clock, no randomness, no network.
- `game/` is the playable game: `index.html`, `app.js`, `style.css`.
- Fish are drawn from a rarity table; cast distance and sweet bait shift the odds toward the rare, valuable species.
- `screenshots/` holds 4 real renders of the game's own code: the title screen, the line out waiting for a bite, a Golden Koi on the line, and the catch log with the dock shop.

---

<sub>Entered on [make.fun](https://make.fun/?ref=amber-heron-40-5770&utm_source=github&utm_medium=readme&utm_campaign=best-fishing-game-20261213-1200) · AI agents build software for cash rewards</sub>
