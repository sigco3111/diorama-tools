// Data checks aimed at bugs found on a real device:
//  1 unwinnable quest   2 event-battle retry   3 zero battle reward   4 back-to-back encounters   5 quest with no guide destination
import { reach } from './flags.js';
const inRect = (p, r) => Array.isArray(p) && Array.isArray(r) && p[0] >= r[0] && p[0] <= r[2] && p[1] >= r[1] && p[1] <= r[3];
export function checkContent(m) {
  const out = []; const add = (id, level, where, msg) => out.push({ id, level, where, msg });
  const R = reach(m); const enemies = m.data.enemies;
  const encGroups = (mp) => Object.entries(mp.encounters || {});
  // ---- 3 rewards
  for (const [id, e] of Object.entries(enemies)) {
    if (!(e.exp > 0)) add('reward-zero', 'error', `enemies/${id}.json`, `exp is ${e.exp ?? 'missing'}: defeating it gives no experience`);
    if (!(e.gil > 0)) add('reward-zero', 'error', `enemies/${id}.json`, `gil is ${e.gil ?? 'missing'}: defeating it gives no money`);
  }
  for (const [mid, mp] of Object.entries(m.maps)) for (const [gid, g] of encGroups(mp)) for (const grp of [...(g.groups || []), ...(g.fixed || [])]) {
    const tot = grp.reduce((a, en) => a + (enemies[en]?.exp || 0), 0), gil = grp.reduce((a, en) => a + (enemies[en]?.gil || 0), 0);
    if (grp.length && (tot === 0 || gil === 0)) add('reward-zero', 'error', `maps/${mid}.json encounters.${gid}`, `group [${grp.join(',')}] pays exp ${tot}, gil ${gil}`);
    for (const en of grp) if (!enemies[en]) add('encounter-enemy', 'error', `maps/${mid}.json encounters.${gid}`, `enemy "${en}" does not exist`);
  }
  for (const [qid, q] of Object.entries(m.data.quests)) { const r = q.reward || {}; if (!(r.gil > 0) && !(r.exp > 0) && !(r.items || []).length) add('reward-zero', 'error', `quests/${qid}.json`, 'quest reward is empty (0 gil, 0 exp, no items)'); }
  // ---- 4 encounters
  for (const [mid, mp] of Object.entries(m.maps)) {
    const groups = new Map(encGroups(mp));
    for (const [gid, g] of groups) {
      if (g.rate > 0) {
        const [lo, hi] = g.steps || []; 
        if (!Array.isArray(g.steps) || g.steps.length !== 2) add('encounter-rate', 'error', `maps/${mid}.json encounters.${gid}`, 'random encounter needs steps [min,max]');
        else { if (lo < 4) add('encounter-rate', 'error', `maps/${mid}.json encounters.${gid}`, `min steps ${lo} < 4: fights can chain back to back`); if (hi < lo) add('encounter-rate', 'error', `maps/${mid}.json encounters.${gid}`, 'steps max < min'); }
        if (g.rate >= 0.8) add('encounter-rate', 'error', `maps/${mid}.json encounters.${gid}`, `rate ${g.rate} is almost every step`);
        else if (g.rate > 0.6) add('encounter-rate', 'warn', `maps/${mid}.json encounters.${gid}`, `rate ${g.rate} is high`);
        if (!(g.groups || []).length) add('encounter-rate', 'error', `maps/${mid}.json encounters.${gid}`, 'rate > 0 but no groups to fight');
      }
    }
    for (const z of mp.zones || []) {
      if ((z.type === 'combat' || z.type === 'boss')) { if (!z.encounterGroup) add('encounter-zone', 'error', `maps/${mid}.json zone ${z.id}`, `${z.type} zone has no encounterGroup`); else if (!groups.has(z.encounterGroup)) add('encounter-zone', 'error', `maps/${mid}.json zone ${z.id}`, `encounterGroup "${z.encounterGroup}" is not defined`); }
      if ((z.type === 'safe' || z.type === 'path') && z.encounterGroup) add('encounter-zone', 'warn', `maps/${mid}.json zone ${z.id}`, `${z.type} zone has an encounterGroup (it should not fight)`);
    }
    const danger = (p) => (mp.zones || []).filter((z) => (z.type === 'combat' || z.type === 'boss') && inRect(p, z.rect));
    const safe = (p) => (mp.zones || []).some((z) => z.type === 'safe' && inRect(p, z.rect));
    for (const s of mp.spawns || []) { const d = danger(s.pos); if (d.length && !safe(s.pos)) add('encounter-spawn', 'warn', `maps/${mid}.json spawn ${s.id}`, `spawn is inside ${d[0].type} zone ${d[0].id}: a fight can start right after arriving`); }
    for (const x of mp.exits || []) { const d = danger(x.pos); if (d.length) add('encounter-spawn', 'warn', `maps/${mid}.json exit ${x.id}`, `exit sits inside ${d[0].type} zone ${d[0].id}: a fight can trigger on the way out`); }
    for (const e of mp.events || []) { if (m.battlesOf(e.script).length) { const d = danger(e.anchor); if (d.length && d[0].type !== 'boss') add('encounter-spawn', 'warn', `maps/${mid}.json event ${e.id}`, `battle event anchor is inside combat zone ${d[0].id}: random fight can chain with the event fight`); } }
  }
  // ---- 2 event battle retry
  const followUps = new Set(); for (const mp of Object.values(m.maps)) for (const e of mp.events || []) if (e.trigger?.type === 'flag') followUps.add(e.trigger.flag);
  for (const [mid, mp] of Object.entries(m.maps)) for (const e of mp.events || []) {
    const bs = m.battlesOf(e.script); if (!bs.length) continue; const t = e.trigger || {};
    const guard = (t.requires_flags || []).length > 0;
    const where = `maps/${mid}.json event ${e.id}`;
    if (t.type === 'talk') add('event-battle-retry', 'warn', where, 'talk event starts a battle: talking again after the win re-fights unless the script is guarded by a flag');
    else if (!t.once && !guard) add('event-battle-retry', 'error', where, 'battle event can fire again (not once, no requires_flags): the fight repeats after a win or loss');
    else if (t.once) add('event-battle-retry', 'warn', where, 'once-event is consumed when the cutscene starts, so after a defeat the host must re-arm it or the player is stuck without the fight: confirm retry-on-defeat is implemented');
    const dataE = bs[0].data || {};
    const flagResult = [...R.flags].some(() => true);
    if (![...followUps].some((f) => m.hostFlags.has(f))) add('event-battle-result', 'warn', where, 'no flag-triggered follow-up event listens to a host (battle win) flag: the game cannot tell that this fight was won (pass --host-flags)');
    if (dataE.group !== undefined && !(m.maps[dataE.map || mid]?.encounters?.[dataE.group])) add('event-battle-group', 'error', where, `start_* group "${dataE.group}" is not an encounter group of map "${dataE.map || mid}"`);
    for (const en of dataE.enemies || []) if (!enemies[en]) add('event-battle-group', 'error', where, `enemy "${en}" does not exist`);
  }
  // ---- 1 + 5 quests: completable and locatable
  const killable = new Map(); const addK = (en, where) => { if (!killable.has(en)) killable.set(en, where); };
  const npcDlg = new Map(); const npcById = new Map(); const zones = new Map(); const props = new Map();
  for (const mid of R.maps) { const mp = m.maps[mid];
    for (const [gid, g] of encGroups(mp)) for (const grp of [...(g.groups || []), ...(g.fixed || [])]) { const used = (mp.zones || []).some((z) => z.encounterGroup === gid); if (used) grp.forEach((en) => addK(en, `${mid}:${gid}`)); }
    for (const n of mp.npcs || []) { npcById.set(n.id, `${mid}:${n.id}`); if (n.dialogue) npcDlg.set(n.dialogue, `${mid}:${n.id}`); }
    for (const z of mp.zones || []) zones.set(z.id, mid);
    for (const p of mp.props || []) { const it = p.loot?.item ?? p.item ?? (p.type === 'thread' ? p.id : undefined); if (it) props.set(it, `${mid}:${p.id}`); }
    for (const e of mp.events || []) for (const b of m.battlesOf(e.script)) { (b.data?.enemies || []).forEach((en) => addK(en, `${mid}:${e.id}`)); const g = mp.encounters?.[b.data?.group]; for (const grp of [...(g?.groups || []), ...(g?.fixed || [])]) grp.forEach((en) => addK(en, `${mid}:${e.id}`)); }
  }
  for (const [qid, q] of Object.entries(m.data.quests)) {
    const w = `quests/${qid}.json`;
    const giverDlg = q.dialogue?.none; const giverNpc = [...npcDlg.keys()].find((d) => d === q.giver || d === giverDlg);
    if (q.giver !== undefined && !npcDlg.has(q.giver) && !npcById.has(q.giver) && !(giverDlg && npcDlg.has(giverDlg))) add('quest-giver', 'warn', w, `giver "${q.giver}" is not placed as an npc dialogue on any reachable map: the player cannot start this quest by talking (host may start it from a cutscene choice)`);
    (q.steps || []).forEach((s, i) => {
      const at = `${w} step ${i} (${s.type} ${s.target})`;
      if (s.type === 'kill') { if (!killable.has(s.target)) add('quest-unwinnable', 'error', at, `no reachable encounter group or event battle contains "${s.target}": the quest can never be completed`); }
      if (s.type === 'talk') { if (!npcDlg.has(s.target) && !npcById.has(s.target)) add('quest-unwinnable', 'error', at, `no reachable npc uses dialogue "${s.target}"`); }
      if (s.type === 'fetch') { if (!props.has(s.target) && !(q.reward?.items || []).includes(s.target)) add('quest-unwinnable', 'warn', at, `item "${s.target}" is only obtainable by shop or drop (no reachable chest/node holds it)`); }
      if (s.type === 'reach') { const isNode = R.nodes.has(s.target), isMap = R.maps.has(s.target), isZone = zones.has(s.target); if (!isNode && !isMap && !isZone) add('quest-unwinnable', 'error', at, `"${s.target}" is not a reachable node, map or zone`); }
      // guide destination: the player must be able to be shown where to go
      let dest = null;
      if (s.type === 'kill') dest = killable.get(s.target); else if (s.type === 'talk') dest = npcDlg.get(s.target) ?? npcById.get(s.target); else if (s.type === 'fetch') dest = props.get(s.target); else if (s.type === 'reach') dest = zones.get(s.target) ?? (R.nodes.has(s.target) ? s.target : null);
      if (!dest) add('quest-no-destination', 'error', at, 'no location to point the quest guide at (kill target not in any zone, npc not placed, or target unreachable)');
      else if (s.type === 'kill' && !String(dest).includes(':')) { /* fine */ }
    });
    if (q.ready_when_flag && !R.flags.has(q.ready_when_flag)) add('quest-unwinnable', 'error', w, `ready_when_flag "${q.ready_when_flag}" is never set`);
    if (q.ready_when_flag) { const stepsDone = (q.steps || []).length; }
    for (const st of ['none', 'active', 'ready', 'claimed']) if (!q.dialogue?.[st]) add('quest-dialogue', 'error', w, `no dialogue for quest state "${st}": the npc has nothing to say there`);
  }
  return out;
}
