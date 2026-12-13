// First Cast — packager.
// Hands the game in: copies game/ and screenshots/ from beside this file to
// /output and writes /output/dossier.json with buildDossier from the kit's
// vendored library (vendor/makefun-game.ts, copied unchanged), exactly as
// the kit starter does. Deterministic: no clock reads, no randomness, no
// network. Run twice and the bytes match.
//
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
//
// The game itself lives in game/ as static files (index.html + app.js +
// style.css) and plays in a desktop browser with no network requests:
// a dawn lake and dock, hold-to-charge casts (farther = deeper, richer
// water), a bobber you strike on the bite, a tension meter you fight
// without snapping the line, 20 casts against a 300-coin goal, 7 species
// from Dawn Minnow to Golden Koi, a catch log that counts every fish,
// and a dock shop (sell all, sweet bait, willow rod) showing what the
// day was worth.

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

if (!existsSync(join(here, 'game', 'index.html'))) {
  process.stderr.write('first cast: game/index.html is missing\n');
  process.exit(1);
}

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

// The scorer's caps, as in the kit starter's main.ts.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
process.stdout.write(`first cast: packed game/, screenshots/ and dossier.json into ${out} — tight lines\n`);
