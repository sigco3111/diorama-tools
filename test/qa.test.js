import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadModel } from '../src/qa/model.js';
import { checkFlags } from '../src/qa/flags.js';
import { checkContent } from '../src/qa/content.js';
const fx = (n) => fileURLToPath(new URL('./fixtures/' + n, import.meta.url));
const HOST = ['mine_boss_defeated', 'seam_edge_battle_won'];
const all = (n) => { const m = loadModel(fx(n), { hostFlags: HOST }); return [...checkFlags(m).out.map((c) => ({ id: 'flag-graph', ...c })), ...checkContent(m)]; };
test('qa-good has no errors', () => assert.deepEqual(all('qa-good').filter((c) => c.level === 'error'), []));
test('qa-broken: every planted device bug is detected', () => {
  const r = all('qa-broken'); const has = (id, re) => r.some((c) => c.id === id && c.level === 'error' && re.test(c.msg + c.where));
  assert.ok(has('quest-unwinnable', /skeleton_king/), 'unwinnable quest');
  assert.ok(has('event-battle-retry', /harbor_edge/), 'event battle retry');
  assert.ok(has('reward-zero', /skeleton/), 'zero reward');
  assert.ok(has('encounter-rate', /steps|rate/), 'chained encounters');
  assert.ok(has('quest-no-destination', /nowhere_zone/), 'no guide destination');
  assert.ok(has('flag-graph', /never_set_flag|fort/), 'unreachable by flag');
});
test('CLI exit codes and jsonl', () => {
  const run = (...a) => spawnSync('node', ['bin/qa.js', ...a], { encoding: 'utf8' });
  assert.equal(run(fx('qa-good'), '--host-flags', HOST.join(',')).status, 0);
  const r = run(fx('qa-broken'), '--host-flags', HOST.join(',')); assert.equal(r.status, 1);
});
test('battle sim: good data runs clean, absurd enemy is flagged', async () => {
  const { checkBattles } = await import('../src/qa/battle.js');
  const good = await checkBattles(loadModel(fx('qa-good'), { hostFlags: HOST }), { seeds: 10 });
  assert.deepEqual(good.filter((c) => c.level === 'error'), []);
  assert.ok(good.some((c) => c.id === 'battle-sim'));
  const bad = await checkBattles(loadModel(fx('qa-battle'), { hostFlags: HOST }), { seeds: 5 });
  assert.ok(bad.some((c) => c.level === 'error' && /battle-(unwinnable|timeout)/.test(c.id)), JSON.stringify(bad.slice(0, 3)));
});
test('walk sim: plays story in order; flags soft-locked cutscenes (needs engine with cutscene.js)', async (t) => {
  const { loadGameplay, checkWalk } = await import('../src/qa/walk.js');
  if (!(await loadGameplay())) return t.skip('engine without cutscene.js/worldmap.js next to this repo');
  const good = await checkWalk(loadModel(fx('qa-good'), { hostFlags: HOST }));
  assert.deepEqual(good.filter((c) => c.level === 'error'), []);
  assert.ok(good.filter((c) => c.id === 'walk-log').length >= 5);
  const bad = await checkWalk(loadModel(fx('qa-walk'), { hostFlags: HOST }));
  assert.ok(bad.some((c) => c.id === 'cutscene-stuck' && c.level === 'error'));
});
test('save compat: broken old save is flagged, a good save passes', async () => {
  const { checkSave } = await import('../src/qa/save.js'); const m = loadModel(fx('qa-good'), { hostFlags: HOST });
  const bad = checkSave(m, { snapshot: fx('saves/old-v1.json') });
  for (const re of [/character "ghost"/, /item "elixir"/, /state "claimed2"/, /quest id "goblin"/, /node "atlantis"/, /flag "old_flag"/]) assert.ok(bad.some((c) => re.test(c.msg)), String(re));
  assert.deepEqual(checkSave(m, { snapshot: fx('saves/good.json') }).filter((c) => c.level === 'error'), []);
  const m2 = loadModel(fx('qa-good'), {});
  const rm = checkSave(m2, { baseline: fx('qa-good') }); assert.deepEqual(rm, []);
});
