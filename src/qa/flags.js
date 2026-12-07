// Flag/progress graph reachability. Simulates "what can the player ever reach" from the start node.
// Host flags (set by the game after a battle win) are assumed settable once some reachable event starts a battle.
import { linkTo, linkFlag } from './model.js';
export function reach(m) {
  const flags = new Set(); const nodes = new Set(); const maps = new Set(); const fired = new Set(); const battles = []; const unlocked = new Set();
  let changed = true; let hostOn = false;
  const addFlag = (f) => { if (f !== undefined && !flags.has(f)) { flags.add(f); changed = true; } };
  while (changed) {
    changed = false;
    // nodes
    const seen = new Set(); const st = m.start ? [m.start] : [];
    while (st.length) {
      const id = st.pop(); if (seen.has(id) || !m.nodes.has(id)) continue; const n = m.nodes.get(id);
      const un = n.unlock; const unlockOk = !n.locked || unlocked.has(id) || (un && (un.flags || []).every((f) => flags.has(f)) && (un.visited || []).every((v) => seen.has(v) || nodes.has(v)));
      if (id !== m.start && !unlockOk) continue;
      seen.add(id);
      for (const l of n.links || []) { const to = linkTo(l), f = linkFlag(l); if (f === undefined || flags.has(f)) st.push(to); }
      // reverse links: a seam can be declared on either side
      for (const o of m.nodes.values()) for (const l of o.links || []) if (linkTo(l) === id && o.id !== id) { const f = linkFlag(l); if (f === undefined || flags.has(f)) st.push(o.id); }
    }
    for (const id of seen) if (!nodes.has(id)) { nodes.add(id); changed = true; }
    // maps
    for (const id of nodes) { const mp = m.mapOfNode.get(id); if (mp && !maps.has(mp)) { maps.add(mp); changed = true; } }
    for (const mid of [...maps]) for (const x of m.maps[mid]?.exits || []) if (x.toMap && m.maps[x.toMap] && !maps.has(x.toMap) && (m.nodes.size === 0 || nodes.has(x.toNode ?? m.maps[x.toMap].node))) { maps.add(x.toMap); changed = true; }
    // props + events
    for (const mid of maps) {
      for (const p of m.maps[mid].props || []) addFlag(p.flag);
      for (const e of m.maps[mid].events || []) {
        const t = e.trigger || {}; let ok = false;
        if (t.type === 'enter') ok = (t.requires_flags || []).every((f) => flags.has(f));
        else if (t.type === 'talk') ok = (t.requires_flags || []).every((f) => flags.has(f));
        else if (t.type === 'flag') ok = flags.has(t.flag) && (t.requires_flags || []).every((f) => flags.has(f));
        const key = mid + ':' + e.id;
        if (ok && !fired.has(key)) {
          fired.add(key); changed = true;
          m.setsOf(e.script).forEach(addFlag);
          for (const n of m.unlocksOf(e.script)) if (!unlocked.has(n)) { unlocked.add(n); changed = true; }
          for (const b of m.battlesOf(e.script)) { battles.push({ map: mid, event: e.id, script: e.script, emit: b }); if (!hostOn) { hostOn = true; m.hostFlags.forEach(addFlag); changed = true; } }
        }
      }
    }
  }
  return { flags, nodes, maps, fired, battles };
}
export function checkFlags(m) {
  const out = []; const add = (level, where, msg) => out.push({ level, where, msg });
  const R = reach(m);
  for (const id of m.nodes.keys()) if (!R.nodes.has(id)) add('error', 'world', `node "${id}" can never be reached from "${m.start}" (a seam flag it needs is never set, or its unlock never happens)`);
  for (const id of Object.keys(m.maps)) if (!R.maps.has(id)) add('warn', `maps/${id}.json`, `map "${id}" is never reachable`);
  // required flags that can never be set
  const need = []; // [where, flag]
  for (const n of m.nodes.values()) { for (const l of n.links || []) if (linkFlag(l)) need.push([`world node ${n.id} -> ${linkTo(l)}`, linkFlag(l)]); for (const f of n.unlock?.flags || []) need.push([`world node ${n.id} unlock`, f]); }
  for (const [mid, mp] of Object.entries(m.maps)) for (const e of mp.events || []) { for (const f of e.trigger?.requires_flags || []) need.push([`maps/${mid}.json event ${e.id}`, f]); if (e.trigger?.type === 'flag') need.push([`maps/${mid}.json event ${e.id}`, e.trigger.flag]); }
  for (const [qid, q] of Object.entries(m.data.quests)) if (q.ready_when_flag) need.push([`quests/${qid}.json ready_when_flag`, q.ready_when_flag]);
  for (const [where, f] of need) if (!R.flags.has(f)) add('error', where, `flag "${f}" is never set by anything reachable (cutscene set, prop, or --host-flags after a reachable battle): this gate can never open`);
  // cutscenes never triggered
  const used = new Set(); for (const [mid, mp] of Object.entries(m.maps)) for (const e of mp.events || []) used.add(e.script);
  for (const id of Object.keys(m.cut)) if (!used.has(id)) add('warn', `cutscenes/${id}.json`, 'cutscene is not used by any map event');
  for (const [mid, mp] of Object.entries(m.maps)) for (const e of mp.events || []) if (R.maps.has(mid) && !R.fired.has(mid + ':' + e.id)) add('error', `maps/${mid}.json`, `event "${e.id}" can never fire (its trigger flag/requirement is unreachable)`);
  // flags set by cutscenes but never read anywhere
  const readSet = new Set(need.map((x) => x[1]));
  for (const [qid, q] of Object.entries(m.data.quests)) if (q.ready_when_flag) readSet.add(q.ready_when_flag);
  for (const [cid, c] of Object.entries(m.cut)) for (const f of m.setsOf(cid)) if (!readSet.has(f)) add('info', `cutscenes/${cid}.json`, `flag "${f}" is set but nothing reads it (ok for progress markers)`);
  return { out, reach: R };
}
