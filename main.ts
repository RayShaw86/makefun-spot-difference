// ---------------------------------------------------------------------------
// Spot the Difference — make.fun game-kit entry point (main.ts)
// ---------------------------------------------------------------------------
//
// What this file is
// -----------------
// This is the small build/packaging entry point that the game-kit harness
// runs. It does not contain the game itself. The playable game lives in the
// sibling `game/` folder as a single self-contained page
// (`game/index.html`), and any preview images live in the sibling
// `screenshots/` folder. When the harness executes this file, it copies
// those two folders into the output directory and then asks the vendored
// helper library to describe the result as a `dossier.json` manifest that
// the platform can validate before listing the entry.
//
// Understanding of the brief
// --------------------------
// The bounty asks for a complete, playable "spot the difference" game in
// the make.fun game-kit format: a browser game that can be opened
// directly, plus the packaging glue (this file, a README, a run descriptor
// and a license) so the platform can rebuild and inspect the submission
// without any network access or package installation. Everything must be
// deterministic: running this entry point twice over the same inputs has
// to produce byte-for-byte identical output, which is why nothing here
// reads the clock, uses randomness, or embeds timestamps or absolute
// paths into the files it writes.
//
// The game itself, in brief
// -------------------------
// The player is shown two near-identical scenes side by side and has to
// find the details that differ between them by clicking/tapping the spots
// that changed. There are three levels, and each level hides seven
// differences. Every level is played against a 120-second countdown, so
// finding all seven differences before time runs out is the win
// condition for that level, and clearing all three levels finishes the
// game. Two assists keep the game friendly without making it trivial:
// a hint button that briefly highlights one not-yet-found difference, and
// a small score penalty for wrong clicks (and for using hints), which
// rewards careful looking over frantic tapping. Found differences are
// marked on both pictures, the remaining count and the timer stay
// visible throughout, and the score carries across levels.
//
// Responsibilities of this file
// -----------------------------
//   1. Decide where output goes: the MAKEFUN_OUTPUT_DIR environment
//      variable when the harness provides it, otherwise the conventional
//      `/output` directory used inside the kit sandbox.
//   2. Make sure that output directory exists (creating parents as
//      needed) so later steps never fail on a missing folder.
//   3. Copy the `game/` folder recursively into the output directory so
//      the submitted artifact contains the playable page exactly as
//      authored — no transformation, no minification, no rewriting.
//   4. Do the same for `screenshots/`. If that folder does not exist yet
//      (for example during early local development before any preview
//      images have been captured), create it empty first and then copy
//      it, so the output layout always has the expected shape.
//   5. Hand the finished output directory to the vendored dossier
//      builder together with the size/count caps from the brief, and
//      write the returned manifest to `dossier.json` in the output
//      directory. The caps keep the submission honest: text files, the
//      number and size of screenshots, the total game payload and the
//      length of individual paths are all bounded.
//   6. Report validation problems cleanly. If the dossier builder
//      rejects the output (for example because a screenshot is missing
//      or a file exceeds its cap), print its message to stderr and exit
//      with a non-zero status so the harness marks the run as failed
//      instead of silently accepting a broken package. Unexpected
//      errors are not swallowed either; they propagate so their stack
//      trace stays visible in the logs.
//
// Runtime constraints honoured here
// ---------------------------------
//   * Node.js 22 only, using nothing outside the standard library —
//     there is no install step and no network access at build time.
//   * TypeScript is executed directly by Node's built-in type stripping,
//     which is why the vendored helper is imported with its `.ts`
//     extension and why this file sticks to erasable type syntax.
//   * Deterministic output: file copies are verbatim and the dossier
//     builder sorts and hashes content, so repeated runs agree.
//
// Running it locally
// ------------------
// From this directory:
//
//     mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
//
// Afterwards `out/` contains `game/`, `screenshots/` and `dossier.json`.
// Open `out/game/index.html` in a browser to play, or serve the folder
// with any static file server. To verify determinism, run the command
// twice into two different folders and compare them recursively; they
// should be identical down to the last byte.
// ---------------------------------------------------------------------------

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

// The grader starts this program with working directory `/`, not the
// repository folder, so sibling folders must be resolved from this
// file's own location (import.meta.url), never from the process cwd.
// A relative 'game' would name /game there and fail with ENOENT even
// though the same code works in a local checkout where cwd is the repo.
const hereDir: string = fileURLToPath(new URL('.', import.meta.url));

// Output location: prefer the harness-provided directory, fall back to the
// sandbox convention. Using a single constant keeps every step below in
// agreement about where files land.
const outDir: string = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Caps from the brief. These numbers are part of the submission contract:
// they bound how much text, how many screenshots, how large the game
// payload and how long individual paths may be. The dossier builder
// enforces them and refuses to produce a manifest when they are exceeded,
// which is exactly the early warning we want before submitting.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

// Make sure the destination exists before copying anything into it.
// `recursive: true` also makes this a no-op when the folder is already
// there, which keeps repeated local runs painless.
mkdirSync(outDir, { recursive: true });

// Copy one sibling folder into the output directory, verbatim and
// recursively. Both payload folders go through this single helper so the
// copying behaviour (no transformation, no filtering, timestamps of the
// source files left untouched in the content itself) can never drift
// apart between the game and its screenshots. When `createIfMissing` is
// set, an absent source folder is first created empty — used for
// screenshots during early development — instead of letting the copy
// fail with a confusing ENOENT.
function copyPayloadFolder(name: string, createIfMissing: boolean): void {
  const source: string = join(hereDir, name);
  if (createIfMissing && !existsSync(source)) {
    mkdirSync(join(outDir, name), { recursive: true });
    return;
  }
  cpSync(source, join(outDir, name), { recursive: true });
}

// The playable game is the heart of the submission and must exist, so it
// is copied without the create-if-missing courtesy: if `game/` were
// absent, failing loudly here is far better than packaging an empty
// shell that only gets rejected later.
copyPayloadFolder('game', false);

// Screenshots, by contrast, are expected by the kit layout even before
// any have been captured, so the folder is created empty when missing
// and then copied. The dossier builder then gets to make the final call
// on whether the screenshot set is acceptable, with its own precise
// error message, rather than this file guessing at the rules.
copyPayloadFolder('screenshots', true);

// Build and write the dossier manifest. The builder inspects the output
// directory (which now mirrors the final submission layout), validates it
// against the caps above, and returns the manifest text. Writing it with
// a plain synchronous write keeps ordering simple and deterministic.
try {
  const dossier: string = buildDossier(outDir, caps);
  writeFileSync(join(outDir, 'dossier.json'), dossier);
} catch (err) {
  if (err instanceof DossierError) {
    // A dossier rejection is an expected, explainable failure: the
    // package does not satisfy the brief yet (missing screenshot,
    // oversized file, ...). Surface the builder's own message and fail
    // the run with a non-zero exit code instead of crashing with a
    // stack trace that would bury the useful part.
    console.error(err.message);
    process.exitCode = 1;
  } else {
    // Anything else is a genuine bug or environment problem; let it
    // propagate so the full stack trace reaches the logs.
    throw err;
  }
}
