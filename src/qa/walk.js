// Progress simulation: plays the real cutscene and worldmap modules from diorama-engine, in story order.
// Needs diorama-engine with src/gameplay/cutscene.js and worldmap.js; otherwise reports one warning and skips.
import { pathToFileURL, fileURLToPath } from 'node:url';
import { join, dirname, resolve } from 'node:path';
import { existsSync } from 'node:fs';
const here = dirname(fileURLToPath(import.meta.url));
export async function loadGameplay(engineDir) {
  const d = resolve(engineDir || process.env.DIORAMA_ENGINE_DIR || join(here, '../../../diorama-engine'));
  const c = join(d, 'src/gameplay/cutscene.js'), w = join(d, 'src/gameplay/worldmap.js');
  if (!existsSync(c) || !existsSync(w)) return null;
  return { ...(await import(pathToFileURL(c))), ...(await import(pathToFileURL(w))) };
}
// Run one cutscene to its end. choice: index to pick at every choice node. Returns {flags, unlocks, emits, steps, stuck, time, skipped?}
export function runCutscene(G, script, dialogues, { choice = 0, skip = false } = {}) {
  const c = G.createCutscene(script, { dialogues }); const r = { flags: [], unlocks: [], emits: [], stuck: null, time: 0, advances: 0 };
  c.on((e) => { if (e.type === 'set') r.flags.push(e.flag); else if (e.type === 'unlock') r.unlocks.push(e.node); else if (e.type === 'emit') r.emits.push({ name: e.name, data: e.data }); });
  if (skip) { c.skip(); r.skipped = true; return r; }
  let guard = 0;
  while (!c.done && guard++ < 5000) {
    if (c.node) { const ok = c.advance(c.node.choices?.length ? Math.min(choice, c.node.choices.length - 1) : undefined); r.advances++; if (!ok) { r.stuck = 'dialogue node "' + c.node.id + '" cannot advance'; break; } }
    else { c.tick(0.1); r.time += 0.1; if (r.time > 120) { r.stuck = 'does not finish within 120s of game time (wait/camera step never completes)'; break; } }
  }
  if (!c.done && !r.stuck) r.stuck = r.advances > 400 ? 'dialogue loops forever (more than 400 lines without ending)' : 'does not finish (too many steps)';
  return r;
}
export async function checkWalk(m, { engineDir } = {}) {
  const out = []; const add = (id, level, where, msg) => out.push({ id, level, where, msg });
  const G = await loadGameplay(engineDir);
  if (!G) { add('walk-skipped', 'warn', 'diorama-engine', 'src/gameplay/cutscene.js or worldmap.js not found next to this repo: progress simulation skipped (apply the world engine patch)'); return out; }
  if (!m.nodes.size) { add('walk-world', 'error', 'world', 'no world nodes'); return out; }
  const dialogues = Object.fromEntries(Object.entries(m.data.dialogue).map(([k, v]) => [k, v]));
  const wm = G.createWorldMap(Object.values(m.data.world)[0]);
  const flags = new Set(); const fired = new Set(); const log = []; const cutsRun = new Set();
  const setFlag = (f) => { flags.add(f); wm.setFlag(f); };
  let hostDone = false, progressed = true, rounds = 0;
  const mapOf = (mid) => m.maps[mid];
  while (progressed && rounds++ < 50) {
    progressed = false;
    for (const [mid, mp] of Object.entries(m.maps)) {
      if (mp.node && wm.current !== mp.node) { if (!wm.canTravel(mp.node)) continue; wm.travel(mp.node); }
      else if (mp.node && !wm.isUnlocked(mp.node)) continue;
      for (const e of mp.events || []) {
        const key = mid + ':' + e.id; if (fired.has(key)) continue; const t = e.trigger || {};
        const ok = (t.requires_flags || []).every((f) => flags.has(f)) && (t.type !== 'flag' || flags.has(t.flag));
        if (!ok) continue;
        const script = m.cut[e.script]; if (!script) { add('walk-missing', 'error', `maps/${mid}.json event ${e.id}`, `cutscene "${e.script}" not found`); fired.add(key); continue; }
        fired.add(key); progressed = true;
        let full; try { full = runCutscene(G, script, dialogues, { choice: 0 }); } catch (err) { add('cutscene-invalid', 'error', `cutscenes/${e.script}.json`, `engine rejected it: ${err.message}`); continue; }
        const where = `cutscenes/${e.script}.json`;
        if (full.stuck) add('cutscene-stuck', 'error', where, `${full.stuck}: the player is soft-locked in this cutscene`);
        // every choice branch must also finish
        const branch = Math.max(0, ...(function* () { for (const s of script.steps) if (s.type === 'dialogue') { const d = s.dialogue ?? dialogues[s.ref]; for (const n of d?.nodes || []) yield (n.choices || []).length; } })());
        for (let ci = 1; ci < branch; ci++) { const r2 = runCutscene(G, script, dialogues, { choice: ci }); if (r2.stuck) add('cutscene-stuck', 'error', where, `choice ${ci}: ${r2.stuck}`); const lost = full.flags.filter((f) => !r2.flags.includes(f)); if (lost.length) add('cutscene-choice-flags', 'warn', where, `choice ${ci} does not set ${lost.join(',')} (choice 0 does): progress may depend on the answer`); }
        // skip must keep every progress effect
        const sk = runCutscene(G, script, dialogues, { skip: true });
        if (script.skippable !== false) {
          const miss = [...full.flags.filter((f) => !sk.flags.includes(f)), ...full.unlocks.filter((n) => !sk.unlocks.includes(n)).map((n) => 'unlock:' + n)];
          if (miss.length) add('cutscene-skip', 'error', where, `skipping loses ${miss.join(', ')}: a player who skips is soft-locked`);
          const emitMiss = full.emits.filter((x) => !sk.emits.some((y) => y.name === x.name));
          if (emitMiss.length) add('cutscene-skip', 'error', where, `skipping drops emit ${emitMiss.map((x) => x.name).join(', ')}`);
        }
        full.flags.forEach(setFlag); full.unlocks.forEach((n) => wm.unlock(n)); cutsRun.add(e.script);
        const battle = full.emits.filter((x) => ['start_battle', 'start_boss'].includes(x.name));
        if (battle.length && !hostDone) { hostDone = true; m.hostFlags.forEach(setFlag); }
        log.push(`${mid}:${e.id} -> flags [${full.flags.join(',')}]${full.unlocks.length ? ' unlock [' + full.unlocks.join(',') + ']' : ''}${battle.length ? ' battle' : ''}`);
      }
    }
  }
  log.forEach((l, i) => add('walk-log', 'info', `step ${i + 1}`, l));
  for (const id of m.nodes.keys()) if (!wm.isUnlocked(id) || !wm.hasVisited(id) && !m.mapOfNode.has(id)) add('walk-unreached', 'warn', 'world', `node "${id}" is ${wm.isUnlocked(id) ? 'unlocked but never visited (no map)' : 'still locked'} after playing every reachable event`);
  for (const [id] of Object.entries(m.cut)) if (!cutsRun.has(id)) add('walk-unplayed', 'warn', `cutscenes/${id}.json`, 'never played in the simulated run (its event never fires, or no event uses it)');
  for (const [qid, q] of Object.entries(m.data.quests)) if (q.ready_when_flag && !flags.has(q.ready_when_flag)) add('walk-quest', 'error', `quests/${qid}.json`, `ready_when_flag "${q.ready_when_flag}" was never set during the simulated run`);
  return out;
}
