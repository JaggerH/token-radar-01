// token-radar-01, a working entry: Node 22, standard library only.
// It runs with no build step and no dependencies beyond the standard library.
// The sealed snapshot is read from /input/snapshot.json unless --input
// names another file or directory. Every pre-token protocol in it is
// scored by the model in lib/model.ts, and the ranked board is written
// to /output/board.json; the same board is also written as /output/data.js
// for the static dashboard. dashboard/index.html, dashboard/app.css and
// dashboard/app.js are a page with no framework and no network calls.
// This repository's dashboard/ and screenshots/ are copied into /output,
// and /output/dossier.json is written last: the summary the judge reads,
// built with the vendored make.fun library in vendor/makefun-board.ts.
// The scorer rebuilds that dossier from /output and compares the bytes.
// The dossier is the part the judge reads first.
// The entry covers the watchlist, states the model, and gives every
// protocol a farm plan. Change the model, the page or the plan; keep the
// shape the gate expects.
// The gate's shape is the contract; the rest is free to change.
// Away from the grader's container, MAKEFUN_OUTPUT_DIR stands in for
// /output. A local run looks like this:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input input/snapshot.json

import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join as joinPath } from 'node:path';
import { fileURLToPath as urlToPath } from 'node:url';
import {
  boardIssue,
  buildRadar,
  dataScript,
  parseSnapshot,
} from './lib/model.ts';
import {
  buildDossier,
} from './vendor/makefun-board.ts';

// This file's own directory, resolved from its URL.
const repoRoot = urlToPath(new URL('./', import.meta.url));

// Caps from the scorer's own reference (reference/gate.json): only the
// text cap changes what is written; the other caps only refuse.
const DOSSIER_TEXT_BYTES = 65536;
const SHOT_LIMITS = { max: 4, max_bytes: 524288 };
const SHOT_NAME_RE = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

// Reads `--flag value` or `--flag=value` out of argv; the spaced form
// wins when both are given, and the fallback is used when neither is.
const flagValue = (flag: string, fallback: string): string => {
  const argv = process.argv;
  const spaced = argv.indexOf(`--${flag}`);
  if (spaced !== -1 && spaced + 1 < argv.length) return argv[spaced + 1]!;
  for (const item of argv) if (item.startsWith(`--${flag}=`)) return item.slice(flag.length + 3);
  return fallback;
};

// Refuses the run: the message goes to stderr, then the process ends
// with the given code.
const fail = (code: number, text: string): never => {
  process.stderr.write(text);
  process.exit(code);
};

// Copies one directory's regular files into `dst`, skipping names that
// start with a dot, and returns the names that were copied.
const copyDirFiles = (src: string, dst: string): string[] => {
  if (!existsSync(src)) return [];
  mkdirSync(dst, { recursive: true });
  const done: string[] = [];
  readdirSync(src).forEach((entry) => {
    if (entry.startsWith('.')) return;
    const source = joinPath(src, entry);
    if (!statSync(source).isFile()) return;
    copyFileSync(source, joinPath(dst, entry));
    done.push(entry);
  });
  return done;
};

const inputGiven = flagValue('input', '/input');
const snapshotPath = inputGiven.endsWith('.json') ? inputGiven : joinPath(inputGiven, 'snapshot.json');
if (!existsSync(snapshotPath)) fail(2, `token radar: no snapshot at ${snapshotPath}: pass --input <snapshot.json|directory> or mount the sealed /input\n`);
const outDir = flagValue('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

const snap = parseSnapshot(readFileSync(snapshotPath, 'utf8'));
const { board: ranked, radar: radarData } = buildRadar(snap);
const problem = boardIssue(ranked, snap);
if (problem !== null) fail(1, `token radar: the model wrote a board the gate refuses: ${problem}\n`);

mkdirSync(outDir, { recursive: true });
writeFileSync(joinPath(outDir, 'board.json'), `${JSON.stringify({ rows: ranked })}\n`);
writeFileSync(joinPath(outDir, 'data.js'), dataScript(radarData));

copyDirFiles(joinPath(repoRoot, 'dashboard'), joinPath(outDir, 'dashboard'));
const images = copyDirFiles(joinPath(repoRoot, 'screenshots'), joinPath(outDir, 'screenshots'));
if (images.length < 3) fail(1, `token radar: screenshots/ holds ${images.length} image${images.length === 1 ? '' : 's'}: hand in 3, the board, a detail view and a filtered view\n`);
for (const file of images) if (!SHOT_NAME_RE.test(file)) fail(1, `token radar: screenshots/${file}: a name is letters, digits and . _ -, 1 to 128 characters\n`);

// The dossier goes last: the scorer rebuilds it from this /output and compares bytes.
const dossierBytes = buildDossier(outDir, { text_max_bytes: DOSSIER_TEXT_BYTES, screenshots: SHOT_LIMITS, dashboard: { max_files: 400, max_bytes: 4_194_304 } });
writeFileSync(joinPath(outDir, 'dossier.json'), dossierBytes);

const summary =
  `token radar: ${snap.protocols.length} protocols, ${snap.watchlist.length} on the watchlist, ${ranked.length} rows scored (${radarData.early_size} early, ${radarData.live_size} live set aside)\n` +
  `token radar: wrote ${joinPath(outDir, 'board.json')}, ${joinPath(outDir, 'data.js')}, ${joinPath(outDir, 'dashboard')} (3 files), ${joinPath(outDir, 'screenshots')} (${images.length} images) and ${joinPath(outDir, 'dossier.json')}\n`;
process.stdout.write(summary);
