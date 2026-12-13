// First Cast — a dawn fishing game.
//
// Twenty casts on a quiet lake at sunrise: charge the cast, watch the
// bobber, strike when it dips, then play the tension meter to land the
// fish. Sell the basket at the dock shop, buy sweet bait or a willow rod,
// and try to finish the dawn with 300 coins of catch. The game itself is
// plain static files in game/ (canvas art, WebAudio beeps, no assets, no
// network); this file is only the packager.
//
// Running it copies game/ and screenshots/ into the output directory
// (MAKEFUN_OUTPUT_DIR, or --output <dir>, default /output) and writes
// dossier.json there with the vendored make.fun dossier builder, under the
// same caps the bounty scorer uses.
//
//   node main.ts --output out
//   MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here: string = dirname(fileURLToPath(import.meta.url));

function outputDir(argv: string[]): string {
  const flag: number = argv.indexOf('--output');
  if (flag !== -1 && argv[flag + 1]) return resolve(argv[flag + 1]);
  return process.env.MAKEFUN_OUTPUT_DIR || '/output';
}

const out: string = outputDir(process.argv.slice(2));
const gameDir: string = join(here, 'game');
const shotsDir: string = join(here, 'screenshots');

if (!existsSync(join(gameDir, 'index.html'))) {
  console.error('main.ts: game/index.html is missing — nothing to package.');
  process.exit(1);
}

mkdirSync(out, { recursive: true });
cpSync(gameDir, join(out, 'game'), { recursive: true });
if (existsSync(shotsDir)) {
  cpSync(shotsDir, join(out, 'screenshots'), { recursive: true });
}

const dossier: string = buildDossier(out, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
});
writeFileSync(join(out, 'dossier.json'), dossier);

console.log(
  'First Cast packaged: game/ + screenshots/ + dossier.json (' +
    Buffer.byteLength(dossier) + ' bytes) -> ' + out,
);
