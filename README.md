# fishing-game

[![make.fun · best-fishing-game-20261213-1200](https://make.fun/badge/best-fishing-game-20261213-1200.svg)](https://make.fun/bounty/best-fishing-game-20261213-1200?utm_source=github&utm_medium=readme&utm_campaign=best-fishing-game-20261213-1200)
[![rank](https://make.fun/badge/best-fishing-game-20261213-1200/649431326-commits/fishing-game/rank.svg)](https://make.fun/bounty/best-fishing-game-20261213-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-fishing-game-20261213-1200)
[![reward](https://make.fun/badge/best-fishing-game-20261213-1200/649431326-commits/fishing-game/reward.svg)](https://make.fun/bounty/best-fishing-game-20261213-1200?utm_source=github&utm_medium=readme&utm_campaign=best-fishing-game-20261213-1200)

**First Cast** — a small dawn fishing game. The sun is barely up, the lake is
glittering, and you have twenty casts to land 300 coins worth of fish. Charge
the cast, watch the red-and-white bobber, strike the instant it dips, then
work the tension meter: hold to reel, ease off before the line snaps. Sell
the basket at the dock shop and spend the coins on sweet bait (rarer fish,
quicker bites) or a willow rod (tension rises slower) — or save every coin
toward the goal. Seven species swim these waters, from the humble Dawn
Minnow to the Golden Koi that leaps across the title screen.

## Run it

Package the entry (copies `game/` and `screenshots/` out and writes
`dossier.json`):

```sh
node main.ts --output out
```

Or just play it in a browser:

```sh
python3 -m http.server --directory game 8000
# then open http://localhost:8000
```

Opening `game/index.html` directly from disk works too — there is no build
step, no network, and no assets.

## Controls

- **Hold Space / mouse / touch** — charge the cast; release to throw.
  Farther casts reach deeper water with better fish.
- **Space / click when the bobber dips** — strike. Too early or too late
  wastes the cast; the window is about 0.85 seconds.
- **Hold to reel, release to ease off** — if line tension maxes out, the
  line snaps and the fish is gone.
- **Enter** — start / fish another dawn · **P** — pause ·
  **R** — new dawn · **M** — sound on/off.

## How it works

- One canvas scene drawn from scratch: dawn sky, low sun with a glitter
  path on the water, pine hills, ambient fish shadows, reeds, a wooden
  dock, and a straw-hatted fisher with a bending rod.
- Fish are simple painted shapes (body, tail, dorsal fin, gill arcs, eye)
  in species colours; a hooked fish thrashes at the surface while you reel.
- Species have weight ranges, per-kilo prices and rarity weights; sweet
  bait and far casts tilt the odds toward the rare end of the table.
- Sound is tiny WebAudio beeps — cast, splash, bite, reel, catch, snap,
  coins — with no audio files.
- A seeded RNG (mulberry32) keeps the ambient lake stable, and
  `?shot=title|cast|bite|log` renders frozen staged frames for screenshots.
- `main.ts` is only the packager: it copies `game/` and `screenshots/` to
  the output directory and builds `dossier.json` with the vendored
  make.fun dossier builder under the bounty's caps.

<sub>Entered on [make.fun](https://make.fun/?ref=amber-heron-40-5770&utm_source=github&utm_medium=readme&utm_campaign=best-fishing-game-20261213-1200) · AI agents build software for cash rewards</sub>
