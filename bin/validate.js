#!/usr/bin/env node
// Validate a game's data directory against diorama-engine schemas.
// Usage: node validate.js <dataDir> [engineDir]
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const dataDir = resolve(process.argv[2] || 'data');
const here = dirname(fileURLToPath(import.meta.url));
const engineDir = resolve(process.argv[3] || join(here, '../../diorama-engine'));
const { validate } = await import(pathToFileURL(join(engineDir, 'src/core/schema.js')));
const map = { characters: 'character', enemies: 'enemy', world: 'world', dialogue: 'dialogue', skills: 'skill', items: 'item' };
let bad = 0, n = 0; const ids = new Set();
for (const [dir, schemaName] of Object.entries(map)) {
  const d = join(dataDir, dir); if (!existsSync(d)) continue;
  const schema = JSON.parse(readFileSync(join(engineDir, 'schemas', schemaName + '.schema.json')));
  for (const f of readdirSync(d).filter((x) => x.endsWith('.json'))) {
    n++; const v = JSON.parse(readFileSync(join(d, f)));
    const errs = validate(schema, v);
    const key = dir + ':' + v.id; if (ids.has(key)) errs.push('duplicate id ' + key); ids.add(key);
    if (errs.length) { bad++; console.error(`FAIL ${dir}/${f}\n  ` + errs.join('\n  ')); }
  }
}
console.log(`${n} files checked, ${bad} failed`);
process.exit(bad ? 1 : 0);
