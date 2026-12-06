import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const engine = process.env.DIORAMA_ENGINE_DIR || new URL('../../diorama-engine', import.meta.url).pathname;
const run = (data) => spawnSync('node', ['bin/validate.js', data, engine], { encoding: 'utf8' });
test('valid data passes, broken data fails', () => {
  const d = mkdtempSync(join(tmpdir(), 'dio-')); mkdirSync(join(d, 'characters'));
  writeFileSync(join(d, 'characters/a.json'), JSON.stringify({ id: 'a', since: 0, name: 'A', stats: { hp: 1, atk: 0, def: 0, spd: 1 } }));
  assert.equal(run(d).status, 0);
  writeFileSync(join(d, 'characters/b.json'), JSON.stringify({ id: 'B!', since: 0, name: 'B', stats: {} }));
  assert.equal(run(d).status, 1);
});
