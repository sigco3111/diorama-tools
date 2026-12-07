import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { lint } from '../src/lint.js';
import { fileURLToPath } from 'node:url';
const fx = (n) => fileURLToPath(new URL('./fixtures/' + n, import.meta.url));
const errs = (n) => lint(fx(n)).filter((i) => i.level === 'error');
test('demo fixture has no lint errors', () => assert.deepEqual(errs('demo'), []));
test('broken fixture reports every planted problem', () => {
  const m = errs('broken').map((e) => e.where + ' ' + e.msg).join('\n');
  for (const k of ['next "zz"', 'missing "en"', 'link "nowhere"', 'target "dragon"', 'toNode "ghost"', 'outside grid', 'script "no_such_script"', 'unlock node "atlantis"']) assert.ok(m.includes(k), k);
});
test('CLI exit codes: 0 clean, 1 errors, strict fails on warnings', () => {
  const run = (...a) => spawnSync('node', ['bin/lint.js', ...a], { encoding: 'utf8' }).status;
  assert.equal(run(fx('demo')), 0); assert.equal(run(fx('broken')), 1); assert.equal(run(fx('demo'), '--strict'), 1);
  assert.equal(run(fx('demo'), '--strict', '--host-flags', 'x'), 1);
});
test('preview writes html', () => {
  const r = spawnSync('node', ['bin/preview.js', fx('demo'), '/tmp/_t.html'], { encoding: 'utf8' }); assert.equal(r.status, 0);
});
test('cutscene coordinate checks', () => {
  const dir = fx('coords'); 
  const m = lint(dir).map((i) => i.msg).join('\n');
  assert.ok(m.includes('mixed position dimensions')); assert.ok(m.includes('outside grid of map "harbor"'));
});
