// Headless battle simulation using diorama-engine's ATB core and auto-battle policy. Seeded, deterministic.
// Limits: no level-ups or gear are modelled (party uses base stats of characters with since<=0), so results are "fresh party" numbers.
import { pathToFileURL } from 'node:url';
import { join, dirname, resolve } from 'node:path';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
let engine;
async function loadEngine(dir) {
  const d = resolve(dir || process.env.DIORAMA_ENGINE_DIR || join(here, '../../../diorama-engine'));
  if (!existsSync(join(d, 'src/index.js'))) throw new Error('diorama-engine not found at ' + d);
  return (engine ??= await import(pathToFileURL(join(d, 'src/battle/atb.js'))).then(async (a) => ({ ...a, ...(await import(pathToFileURL(join(d, 'src/battle/auto.js')))) })));
}
export const expNeed = (lv) => 40 * lv * (lv + 1) / 2; // cumulative exp to leave level lv (same curve as shard-isles main.js)
export const levelAt = (exp) => { let lv = 1; while (exp >= expNeed(lv)) lv++; return lv; };
const scale = (stats, lv) => { const k = 1 + 0.12 * (lv - 1); const o = { ...stats }; for (const key of ['hp', 'mp', 'atk', 'def', 'mag', 'mdef']) if (o[key]) o[key] = Math.round(o[key] * k); return o; };
export function buildUnits(m, group, { party, lv = 1 } = {}) {
  const chars = party ?? Object.values(m.data.characters).filter((c) => (c.since ?? 0) <= 0);
  const units = chars.map((c) => ({ id: c.id, side: 'ally', name: c.id, stats: scale(c.stats, lv), skills: [...(c.skills || [])], ...(c.limit ? { limitSkill: { id: 'limit', name: c.limit.name, kind: c.limit.kind, power: c.limit.power, target: c.limit.target, mp: 0 } } : {}) }));
  group.forEach((en, i) => { const e = m.data.enemies[en]; if (e) units.push({ id: `${en}#${i}`, side: 'foe', name: en, stats: { mp: 0, ...e.stats }, skills: e.skills || [], exp: e.exp, gil: e.gil, elem: e.elem }); });
  return units;
}
export async function simulate(m, group, { seeds = 40, policy = 'balanced', engineDir, party, lv = 1 } = {}) {
  const E = await loadEngine(engineDir); const skills = Object.fromEntries(Object.values(m.data.skills).map((s) => [s.id, s]));
  const res = { win: 0, lose: 0, timeout: 0, time: 0, zeroReward: 0, hpLeft: 0 };
  for (let s = 1; s <= seeds; s++) {
    const items = Object.fromEntries(Object.values(m.data.items).map((i) => [i.id, { ...i }]));
    const b = E.createBattle({ units: buildUnits(m, group, { party, lv }), skills, items, rng: E.mulberry32(s * 7919), wait: true });
    const pol = E.mergePolicy(E.PRESETS[policy]); let t = 0;
    while (!b.over && t < 600) { E.autoStep(b, pol, { skills, items }); b.tick(0.1); t += 0.1; }
    if (b.over === 'victory') { res.win++; const r = b.rewards(); if (!(r.exp > 0) || !(r.gil > 0)) res.zeroReward++; const al = b.units.filter((u) => u.side === 'ally'); res.hpLeft += al.reduce((a, u) => a + u.hp, 0) / al.reduce((a, u) => a + u.maxHp, 0); }
    else if (b.over === 'defeat') res.lose++; else res.timeout++;
    res.time += t;
  }
  return { ...res, seeds, winRate: res.win / seeds, avgTime: res.time / seeds, avgHpLeft: res.win ? res.hpLeft / res.win : 0 };
}
// A run of consecutive fights without healing (the player walks a combat zone): party hp/mp carry over.
export async function simulateChain(m, groups, { seeds = 40, length = 4, engineDir, party, lv = 1 } = {}) {
  const E = await loadEngine(engineDir); const skills = Object.fromEntries(Object.values(m.data.skills).map((s) => [s.id, s]));
  let survived = 0;
  for (let s = 1; s <= seeds; s++) {
    const items = Object.fromEntries(Object.values(m.data.items).map((i) => [i.id, { ...i }])); const rng = E.mulberry32(s * 104729); let carry = null; let ok = true;
    for (let k = 0; k < length && ok; k++) {
      const g = groups[Math.floor(rng() * groups.length)];
      const b = E.createBattle({ units: buildUnits(m, g, { party, lv }), skills, items, rng: E.mulberry32(s * 31 + k), wait: true });
      if (carry) for (const u of b.units) if (u.side === 'ally' && carry[u.id]) { u.hp = Math.max(1, carry[u.id].hp); u.mp = carry[u.id].mp; }
      const pol = E.mergePolicy(E.PRESETS.balanced); let t = 0;
      while (!b.over && t < 600) { E.autoStep(b, pol, { skills, items }); b.tick(0.1); t += 0.1; }
      if (b.over !== 'victory') ok = false; else carry = Object.fromEntries(b.units.filter((u) => u.side === 'ally').map((u) => [u.id, { hp: u.hp, mp: u.mp }]));
    }
    if (ok) survived++;
  }
  return { survived: survived / seeds, length, seeds };
}
// Expected progression model (ASSUMPTIONS, tunable): maps are played in order of the highest enemy "since" in them;
// the player fights `fights` random encounters per map plus its boss, wins all of them, and gains exactly their exp.
export async function checkBattles(m, { seeds = 30, engineDir, fights = 8, partySize = 4, target = 0.7, margin = 4 } = {}) {
  const out = []; const add = (id, level, where, msg) => out.push({ id, level, where, msg });
  const chars = Object.values(m.data.characters).sort((a, b) => (a.since ?? 0) - (b.since ?? 0));
  if (!chars.some((c) => (c.since ?? 0) <= 0)) { add('battle-party', 'error', 'characters', 'no character with since 0: the game starts with an empty party'); return out; }
  const chapterOf = (mp) => Math.max(0, ...Object.values(mp.encounters || {}).flatMap((g) => [...(g.groups || []), ...(g.fixed || [])].flat()).map((en) => m.data.enemies[en]?.since ?? 0));
  const order = Object.entries(m.maps).map(([id, mp]) => ({ id, mp, ch: chapterOf(mp) })).sort((a, b) => a.ch - b.ch || a.id.localeCompare(b.id));
  const avgExp = (mp) => { const gs = Object.values(mp.encounters || {}).filter((g) => g.rate > 0).flatMap((g) => g.groups || []); const e = gs.map((grp) => grp.reduce((a, en) => a + (m.data.enemies[en]?.exp || 0), 0)); const bosses = Object.values(mp.encounters || {}).flatMap((g) => g.fixed || []).map((grp) => grp.reduce((a, en) => a + (m.data.enemies[en]?.exp || 0), 0)); return (e.length ? e.reduce((a, b) => a + b, 0) / e.length * fights : 0) + bosses.reduce((a, b) => a + b, 0); };
  let exp = 0; const levelLog = [];
  for (const { id: mid, mp, ch } of order) {
    const lvExp = levelAt(exp); const party = chars.filter((c) => (c.since ?? 0) <= Math.max(ch, 0)).slice(0, partySize);
    for (const [gid, g] of Object.entries(mp.encounters || {})) {
      const groups = [...(g.groups || []), ...(g.fixed || [])]; const boss = !!g.fixed; const where = `maps/${mid}.json encounters.${gid}`;
      for (const grp of groups) {
        const bad = grp.filter((en) => !m.data.enemies[en]); if (bad.length) { add('battle-group', 'warn', where, `unknown enemy ${bad.join(',')} (pending content?): not simulated`); continue; }
        const at = await simulate(m, grp, { seeds, engineDir, party, lv: lvExp });
        const tag = `[${grp.join(',')}] vs ${party.length} heroes at expected Lv ${lvExp}: win ${(at.winRate * 100).toFixed(0)}%, hp left ${(at.avgHpLeft * 100).toFixed(0)}%`;
        if (at.timeout) add('battle-timeout', 'error', where, `${tag}: ${at.timeout}/${seeds} fights never ended (stalemate, 600s cap)`);
        if (at.zeroReward) add('reward-zero', 'error', where, `${tag}: a won fight paid 0 exp or 0 gil`);
        let need = null; for (let lv = 1; lv <= 80; lv++) { const r = await simulate(m, grp, { seeds: Math.min(seeds, 20), engineDir, party, lv }); if (r.winRate >= target) { need = lv; break; } }
        if (need === null) add('battle-unwinnable', 'error', where, `${tag}: not winnable even at Lv 80 (stats or skills are broken for this fight)`);
        else if (need > lvExp + margin) add('battle-too-hard', 'warn', where, `${tag}: needs about Lv ${need} for ${(target * 100).toFixed(0)}% wins, ${need - lvExp} above the expected level (grinding or gear needed; gear is not modelled)`);
        else if (at.winRate === 1 && at.avgHpLeft > (boss ? 0.9 : 0.98)) add('battle-trivial', 'warn', where, `${tag}: the party takes almost no damage${boss ? ' (boss fight should threaten the party)' : ''}`);
        else add('battle-sim', 'info', where, `${tag}; needs about Lv ${need}`);
      }
      if (g.rate > 0 && !boss && groups.length && (mp.zones || []).some((z) => z.encounterGroup === gid)) {
        const ok = groups.every((grp) => grp.every((en) => m.data.enemies[en]));
        if (ok) { const c = await simulateChain(m, groups, { seeds, length: 4, engineDir, party, lv: lvExp }); add(c.survived < 0.3 ? 'battle-attrition' : 'battle-sim', c.survived < 0.3 ? 'warn' : 'info', where, `4 fights in a row without healing at Lv ${lvExp}: ${(c.survived * 100).toFixed(0)}% of runs survive`); }
      }
    }
    exp += avgExp(mp); levelLog.push(`${mid}(ch${ch}) lv ${lvExp}`);
  }
  add('battle-progression', 'info', 'model', `assumed levels on entry: ${levelLog.join(', ')} (assumes ${fights} fights per map, all won, no gear, party size ${partySize})`);
  return out;
}
