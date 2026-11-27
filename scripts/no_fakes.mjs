#!/usr/bin/env node
// Fails if app source contains patterns that usually mean faked behaviour. Run in CI, by the Kiro hooks, and before every commit.
// Usage: node scripts/no_fakes.mjs core apps   (one or more directories; exit 1 if anything is found)
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';

const EXTS = new Set(['.js', '.mjs', '.ts', '.tsx', '.jsx']);
const CHECKS = [
  [/Math\.random/, 'randomness in app code (scores must be computed)'],
  [/(confidence|probability|rul|risk)[A-Za-z_]*\s*[:=]\s*-?[0-9]/, 'numeric literal assigned to a model output'],
  [/\b(mock|fake|dummy|stub|lorem)\b/, 'mock/fake/dummy data in shipped code'],
  [/catch\s*\([^)]*\)\s*\{\s*\}/, 'empty catch (silent fallback)'],
  [/catch\s*\{\s*\}/, 'empty catch (silent fallback)'],
  [/\|\|\s*\[\]\s*;?\s*\/\/\s*fallback/, 'silent fallback to empty data'],
  [/TODO.*(real|fake|hardcode)/, 'unfinished real implementation'],
];

function* files(dir) {
  for (const name of readdirSync(dir).sort()) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* files(p);
    else if (EXTS.has(extname(name))) yield p;
  }
}

const dirs = process.argv.slice(2);
if (dirs.length === 0) { console.error('usage: node scripts/no_fakes.mjs <dir> [dir...]'); process.exit(2); }
let bad = 0;
for (const dir of dirs) {
  for (const [re, why] of CHECKS) {
    const hits = [];
    for (const f of files(dir)) {
      readFileSync(f, 'utf8').split(/\r?\n/).forEach((line, i) => { if (re.test(line)) hits.push(`${f.replaceAll('\\', '/')}:${i + 1}:${line}`); });
    }
    if (hits.length) { console.log(hits.join('\n')); console.log(`^^ ${why}`); bad = 1; }
  }
}
console.log(bad ? 'no-fakes: FAIL' : `no-fakes: clean (${dirs.join(', ')})`);
process.exit(bad);
