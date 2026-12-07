// Save compatibility. Two checks:
//  1) --snapshot save.json   a real save (shard-isles-save-v1 shape {gil,exp,lv,party,inv,quest,gear} plus optional
//     world {current,unlocked,visited,flags} / quests / events) is checked against the current data.
//  2) --baseline oldDataDir  ids that existed in the old data and are gone/renamed in the new data (anything a save may still point to).
import { readFileSync, existsSync } from 'node:fs';
import { loadData } from '../lint.js';
const STATES = ['none', 'active', 'ready', 'claimed'];
export function checkSave(m, { snapshot, baseline } = {}) {
  const out = []; const add = (id, level, where, msg) => out.push({ id, level, where, msg });
  const ids = (d) => new Set(Object.keys(m.data[d] || {}));
  if (baseline) {
    if (!existsSync(baseline)) add('save-baseline', 'error', baseline, 'baseline data dir not found');
    else {
      const old = loadData(baseline).data;
      for (const d of ['characters', 'items', 'skills', 'enemies', 'dialogue', 'maps', 'cutscenes', 'quests']) for (const id of Object.keys(old[d] || {})) if (!(id in (m.data[d] || {}))) add('save-id-removed', d === 'characters' || d === 'items' || d === 'quests' ? 'error' : 'warn', `${d}/${id}.json`, `id "${id}" existed in the baseline but is gone: saves that store it (party, inventory, quest, flags) break unless the game migrates it`);
      const wOld = new Set(Object.values(old.world || {}).flatMap((w) => (w.nodes || []).map((n) => n.id))), wNew = new Set([...m.nodes.keys()]);
      for (const n of wOld) if (!wNew.has(n)) add('save-id-removed', 'error', 'world', `world node "${n}" existed in the baseline but is gone: a save standing on or having visited it breaks`);
      for (const [id, q] of Object.entries(old.quests || {})) { const nq = m.data.quests[id]; if (nq && JSON.stringify(nq.steps) !== JSON.stringify(q.steps)) add('save-quest-changed', 'warn', `quests/${id}.json`, 'quest steps changed since the baseline: saved progress (have/need) may no longer match'); }
    }
  }
  if (snapshot) {
    let sv; try { sv = JSON.parse(readFileSync(snapshot, 'utf8')); } catch (e) { add('save-parse', 'error', snapshot, 'not valid JSON: ' + e.message); return out; }
    if (sv.save) sv = sv.save; const w = (k) => `${snapshot} ${k}`;
    for (const k of ['gil', 'exp', 'lv']) if (!Number.isFinite(sv[k]) || sv[k] < 0) add('save-field', 'error', w(k), `${k} is ${JSON.stringify(sv[k])}: must be a number >= 0`);
    for (const c of Object.keys(sv.party || {})) if (!m.data.characters[c]) add('save-id-missing', 'error', w('party'), `character "${c}" no longer exists`);
    for (const [it, n] of Object.entries(sv.inv || {})) { if (!m.data.items[it]) add('save-id-missing', 'error', w('inv'), `item "${it}" no longer exists (count ${n})`); if (!Number.isInteger(n) || n < 0) add('save-field', 'error', w('inv'), `item "${it}" count ${n} is invalid`); }
    for (const it of Object.keys(m.data.items)) if (sv.inv && !(it in sv.inv)) add('save-new-id', 'info', w('inv'), `new item "${it}" is absent in this save: the loader must default it (v1 loader starts it at its data count)`);
    const qs = sv.quests ? Object.entries(sv.quests).map(([id, q]) => ({ id, ...q })) : sv.quest ? [sv.quest] : [];
    for (const q of qs) {
      if (!STATES.includes(q.state)) add('save-field', 'error', w('quest'), `quest "${q.id}" state "${q.state}" is not one of ${STATES.join('/')}`);
      const def = m.data.quests[q.id];
      if (!def) add('save-quest-id', Object.keys(m.data.quests).length ? 'warn' : 'info', w('quest'), `saved quest id "${q.id}" is not in data/quests${Object.keys(m.data.quests).length ? ': the host needs a migration (e.g. old hard-coded "goblin" -> ch1_goblin_cull) or the player loses quest progress' : ' (host-defined quest)'}`);
      else { const need = (def.steps || []).reduce((a, s) => a + (s.need || 0), 0); if (q.need !== undefined && def.steps?.length === 1 && q.need !== need) add('save-quest-changed', 'warn', w('quest'), `saved need ${q.need} differs from data need ${need}`); }
      if (q.have > q.need) add('save-field', 'warn', w('quest'), `have ${q.have} > need ${q.need}`);
    }
    const W = sv.world;
    if (W) {
      if (W.current !== undefined && !m.nodes.has(W.current)) add('save-id-missing', 'error', w('world.current'), `node "${W.current}" no longer exists`);
      for (const n of [...(W.unlocked || []), ...(W.visited || [])]) if (!m.nodes.has(n)) add('save-id-missing', 'error', w('world'), `node "${n}" no longer exists`);
      const known = new Set(); for (const c of Object.keys(m.cut)) m.setsOf(c).forEach((f) => known.add(f));
      for (const mp of Object.values(m.maps)) for (const p of mp.props || []) if (p.flag) known.add(p.flag); m.hostFlags.forEach((f) => known.add(f));
      for (const n of m.nodes.values()) for (const l of n.links || []) if (typeof l === 'object' && l.flag) known.add(l.flag);
      for (const f of W.flags || []) if (!known.has(f)) add('save-flag-unknown', 'warn', w('world.flags'), `saved flag "${f}" is not set by any current cutscene/prop/host flag (renamed?)`);
    }
  }
  return out;
}
