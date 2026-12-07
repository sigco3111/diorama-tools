// Cross-reference lint for a diorama-engine game data dir. Pure functions, no deps.
// Complements bin/validate.js (schema); this checks references, translations and graph integrity.
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';

export const DIRS = ['characters', 'enemies', 'skills', 'items', 'dialogue', 'world', 'sprites', 'quests', 'events', 'cutscenes', 'maps'];
const STEP_TYPES_EVENT = ['say', 'camera', 'move', 'wait', 'setFlag', 'battle', 'giveItem'];
const STEP_TYPES_QUEST = ['kill', 'talk', 'reach', 'fetch'];
const TRIGGERS = ['enter', 'talk', 'flag'];
const QUEST_STATES = ['none', 'active', 'ready', 'claimed'];

export function loadData(dataDir) {
  const data = {}; const parseErrors = [];
  for (const d of DIRS) {
    data[d] = {};
    for (const sub of d === 'quests' ? ['quests', 'story/quests'] : [d]) {
      const p = join(dataDir, sub); if (!existsSync(p)) continue;
      for (const f of readdirSync(p).filter((x) => x.endsWith('.json')).sort()) {
        try { const v = JSON.parse(readFileSync(join(p, f), 'utf8')); data[d][f.slice(0, -5)] = v; }
        catch (e) { parseErrors.push(`${sub}/${f}: invalid JSON (${e.message})`); }
      }
    }
  }
  return { data, parseErrors };
}

// Parse the Korean->English dictionary out of src/game/i18n.js ('ko': 'en' pairs). Returns Set of ko keys or null.
export function loadI18nKeys(file) {
  if (!file || !existsSync(file)) return null;
  const src = readFileSync(file, 'utf8'); const keys = new Set();
  for (const m of src.matchAll(/'((?:[^'\\]|\\.)+)'\s*:\s*'(?:[^'\\]|\\.)*'/g)) keys.add(m[1]);
  return keys;
}

const hasHangul = (s) => /[\uAC00-\uD7A3]/.test(s);

export function lint(dataDir, opts = {}) {
  const { data, parseErrors } = loadData(dataDir);
  const out = [];
  const add = (level, where, msg) => out.push({ level, where, msg });
  for (const e of parseErrors) add('error', e.split(':')[0], e);
  const i18n = opts.i18nKeys ?? null;
  const gameRoot = opts.gameRoot ?? dirname(dataDir);
  const ids = (d) => new Set(Object.values(data[d]).map((v) => v.id));

  // file name vs id, manifest
  for (const d of DIRS) for (const [f, v] of Object.entries(data[d])) if (v && v.id !== undefined && v.id !== f) add('error', `${d}/${f}.json`, `id "${v.id}" does not match file name "${f}"`);
  const mf = join(dataDir, 'manifest.json');
  if (existsSync(mf)) {
    try {
      const m = JSON.parse(readFileSync(mf, 'utf8'));
      for (const d of DIRS) {
        if (!(d in m) && Object.keys(data[d]).length) { add('warn', 'manifest.json', `folder "${d}" has files but is missing from manifest (run manifest script)`); continue; }
        const listed = new Set(m[d] || []);
        for (const f of Object.keys(data[d])) if (!listed.has(f)) add('error', `manifest.json`, `${d}/${f}.json exists but is not in manifest`);
        for (const f of listed) if (!(f in data[d])) add('error', `manifest.json`, `${d}/${f} listed in manifest but file is missing`);
      }
    } catch (e) { add('error', 'manifest.json', 'invalid JSON'); }
  }

  // translation helpers
  const bi = (where, obj, label) => {
    if (typeof obj !== 'object' || obj === null) { add('error', where, `${label}: expected {ko,en} object`); return; }
    for (const l of ['ko', 'en']) if (typeof obj[l] !== 'string' || !obj[l].trim()) add('error', where, `${label}: missing "${l}" text`);
    if (typeof obj.en === 'string' && obj.en.trim() && hasHangul(obj.en)) add('warn', where, `${label}: "en" text contains Hangul (untranslated?)`);
    if (typeof obj.ko === 'string' && obj.ko.trim() && obj.en && obj.ko === obj.en) add('warn', where, `${label}: ko and en are identical`);
  };
  const koOnly = (where, s, label) => {
    if (typeof s !== 'string' || !s) return;
    if (i18n && hasHangul(s) && !i18n.has(s)) add('error', where, `${label} "${s}" has no English entry in i18n dictionary`);
  };

  const has = { characters: ids('characters'), skills: ids('skills'), items: ids('items'), enemies: ids('enemies'), sprites: ids('sprites'), dialogue: ids('dialogue'), world: ids('world'), maps: ids('maps'), quests: ids('quests'), events: ids('events'), cutscenes: ids('cutscenes') };
  const spriteOk = (id) => has.sprites.size === 0 || has.sprites.has(id);

  for (const [f, c] of Object.entries(data.characters)) {
    const w = `characters/${f}.json`;
    if (c.sprite && !spriteOk(c.sprite)) add('error', w, `sprite "${c.sprite}" not in data/sprites`);
    for (const s of c.skills || []) if (!has.skills.has(s)) add('error', w, `skill "${s}" does not exist`);
    if (c.name && typeof c.name === 'object') bi(w, c.name, 'name'); else koOnly(w, c.name, 'name');
    if (c.limit) { if (typeof c.limit.name === 'object') bi(w, c.limit.name, 'limit.name'); else koOnly(w, c.limit.name, 'limit.name'); }
    else add('warn', w, 'no limit break defined');
    if (!c.skills || !c.skills.length) add('warn', w, 'no skills');
  }
  for (const [f, e] of Object.entries(data.enemies)) {
    const w = `enemies/${f}.json`;
    if (e.sprite && !spriteOk(e.sprite)) add('error', w, `sprite "${e.sprite}" not in data/sprites`);
    typeof e.name === 'object' ? bi(w, e.name, 'name') : koOnly(w, e.name, 'name');
  }
  for (const [f, s] of Object.entries(data.skills)) { const w = `skills/${f}.json`; typeof s.name === 'object' ? bi(w, s.name, 'name') : koOnly(w, s.name, 'name'); }
  for (const [f, s] of Object.entries(data.items)) { const w = `items/${f}.json`; typeof s.name === 'object' ? bi(w, s.name, 'name') : koOnly(w, s.name, 'name'); }
  for (const [f, s] of Object.entries(data.sprites)) {
    const w = `sprites/${f}.json`;
    const png = join(gameRoot, 'assets/sprites', f + '.png');
    if (existsSync(join(gameRoot, 'assets')) && !existsSync(png)) add('error', w, `sprite sheet assets/sprites/${f}.png is missing`);
  }

  // dialogue
  const portraitsDir = join(gameRoot, 'assets/portraits');
  const speakerSeen = new Set();
  for (const [f, d] of Object.entries(data.dialogue)) {
    const w = `dialogue/${f}.json`;
    bi(w, d.speaker, 'speaker');
    const nodes = d.nodes || []; const nid = new Map();
    for (const n of nodes) { if (nid.has(n.id)) add('error', w, `duplicate node id "${n.id}"`); nid.set(n.id, n); }
    const start = d.start ?? nodes[0]?.id;
    if (!nid.has(start)) add('error', w, `start node "${start}" does not exist`);
    const refs = (n) => [n.next, ...(n.choices || []).map((c) => c.next)].filter((x) => x !== undefined);
    for (const n of nodes) {
      bi(w, n.text, `node ${n.id}.text`);
      for (const c of n.choices || []) { if (c.text !== undefined) bi(w, c.text, `node ${n.id}.choice`); else add('error', w, `node ${n.id}: choice without text`); }
      for (const r of refs(n)) if (!nid.has(r)) add('error', w, `node ${n.id}: next "${r}" does not exist`);
      if (n.next !== undefined && n.choices?.length) add('warn', w, `node ${n.id}: has both next and choices`);
      if (existsSync(portraitsDir) && d.portrait) {
        const pf = `${d.portrait}_${n.expr || 'neutral'}.png`;
        if (!existsSync(join(portraitsDir, pf))) add('error', w, `node ${n.id}: portrait assets/portraits/${pf} is missing`);
      }
    }
    // reachability + cycles that never end
    const seen = new Set(); const st = [start];
    while (st.length) { const k = st.pop(); if (seen.has(k) || !nid.has(k)) continue; seen.add(k); st.push(...refs(nid.get(k))); }
    for (const n of nodes) if (!seen.has(n.id)) add('warn', w, `node "${n.id}" is unreachable from start`);
    const hasEnd = [...seen].some((k) => refs(nid.get(k)).length === 0);
    if (seen.size && !hasEnd) add('error', w, 'no reachable end node (dialogue loops forever)');
    speakerSeen.add(f);
  }

  // world graph
  const nodeIds = new Set(); const seamFlags = []; const setFlags = new Set();
  for (const [f, wd] of Object.entries(data.world)) for (const n of wd.nodes || []) nodeIds.add(n.id);
  for (const [f, wd] of Object.entries(data.world)) {
    const w = `world/${f}.json`; const m = new Map();
    if (wd.start !== undefined && !(wd.nodes || []).some((n) => n.id === wd.start)) add('error', w, `start node "${wd.start}" does not exist`);
    for (const n of wd.nodes || []) { if (m.has(n.id)) add('error', w, `duplicate node id "${n.id}"`); m.set(n.id, n); }
    for (const n of wd.nodes || []) {
      bi(w, n.name, `node ${n.id}.name`);
      if (!Array.isArray(n.pos) || n.pos.length !== 3 || n.pos.some((x) => typeof x !== 'number')) add('error', w, `node ${n.id}: pos must be [x,y,z] numbers`);
      if (!['town', 'dungeon'].includes(n.kind)) add('warn', w, `node ${n.id}: unknown kind "${n.kind}"`);
      for (const lk of n.links || []) {
        const l = typeof lk === 'string' ? lk : lk?.to;
        if (!m.has(l)) { add('error', w, `node ${n.id}: link "${l}" does not exist`); continue; }
        if (l === n.id) { add('error', w, `node ${n.id}: links to itself`); continue; }
        const back = (m.get(l).links || []).some((x) => (typeof x === 'string' ? x : x?.to) === n.id);
        if (!back && !(typeof lk === 'object' && lk.flag)) add('warn', w, `node ${n.id} -> ${l} is one-way (no link back)`);
        if (typeof lk === 'object' && lk.flag !== undefined) seamFlags.push({ w, where: `node ${n.id} -> ${l}`, flag: lk.flag });
      }
      for (const u of n.unlock?.visited || []) if (!m.has(u)) add('error', w, `node ${n.id}: unlock.visited "${u}" does not exist`);
      for (const fl of n.unlock?.flags || []) seamFlags.push({ w, where: `node ${n.id} unlock`, flag: fl });
    }
    const first = wd.nodes?.[0]?.id; const seen = new Set(); const st = first ? [first] : [];
    while (st.length) { const k = st.pop(); if (seen.has(k) || !m.has(k)) continue; seen.add(k); st.push(...(m.get(k).links || []).map((x) => (typeof x === 'string' ? x : x?.to))); }
    for (const n of wd.nodes || []) if (!seen.has(n.id)) add('error', w, `node "${n.id}" is not reachable from "${first}"`);
  }

  // maps: v1 format (grid{X,Y,Z}, zones, spawns, npcs, exits{toNode,toMap,toSpawn,requires}, props, events{script}, encounters)
  const dlgIds = has.dialogue;
  const scriptIds = new Set([...has.cutscenes, ...has.events]);
  const ZT = ['safe', 'path', 'explore', 'combat', 'boss'];
  for (const [f, mp] of Object.entries(data.maps)) {
    const w = `maps/${f}.json`;
    if (mp.name !== undefined) bi(w, mp.name, 'name'); else add('warn', w, 'map has no name');
    const g = mp.grid || {}; const X = g.X, Z = g.Z;
    if (!Number.isInteger(X) || !Number.isInteger(Z) || X <= 0 || Z <= 0) add('error', w, 'grid needs positive integer X and Z');
    if (!mp.generator && !mp.layers) add('error', w, 'map needs "generator" params (or "layers")');
    if (mp.node !== undefined && !nodeIds.has(mp.node)) add('error', w, `node "${mp.node}" is not a world node`);
    const inb = (p) => !Array.isArray(p) || !X || (p[0] >= 0 && p[0] < X && p[1] >= 0 && p[1] < Z);
    const rects = [];
    const zid = new Set();
    for (const z of mp.zones || []) {
      if (zid.has(z.id)) add('error', w, `duplicate zone id "${z.id}"`); zid.add(z.id);
      if (!ZT.includes(z.type)) add('error', w, `zone ${z.id}: unknown type "${z.type}"`);
      if (!Array.isArray(z.rect) || z.rect.length !== 4) { add('error', w, `zone ${z.id}: rect must be [x0,z0,x1,z1]`); continue; }
      if (z.rect[0] > z.rect[2] || z.rect[1] > z.rect[3]) add('error', w, `zone ${z.id}: rect corners are reversed`);
      if (!inb([z.rect[0], z.rect[1]]) || !inb([z.rect[2], z.rect[3]])) add('error', w, `zone ${z.id}: rect outside grid ${X}x${Z}`);
      rects.push(z.rect);
      if ((z.type === 'combat' || z.type === 'boss') && z.encounterGroup === undefined) add('warn', w, `zone ${z.id}: ${z.type} zone has no encounterGroup`);
    }
    const walk = (p) => rects.some((r) => p[0] >= r[0] && p[0] <= r[2] && p[1] >= r[1] && p[1] <= r[3]) || (mp.connectors || []).some((c) => Array.isArray(c.rect) && p[0] >= c.rect[0] && p[0] <= c.rect[2] && p[1] >= c.rect[1] && p[1] <= c.rect[3]);
    const chk = (what, p) => { if (!Array.isArray(p)) { add('error', w, `${what}: missing pos`); return; } if (!inb(p)) add('error', w, `${what}: pos ${JSON.stringify(p)} outside grid`); else if (rects.length && !walk(p)) add('warn', w, `${what}: pos ${JSON.stringify(p)} is not inside any walkable zone`); };
    if (!mp.spawns?.length) add('error', w, 'map has no spawn points');
    const sp = new Set();
    for (const s of mp.spawns || []) { if (sp.has(s.id)) add('error', w, `duplicate spawn id "${s.id}"`); sp.add(s.id); chk(`spawn ${s.id}`, s.pos); }
    const ids2 = new Set();
    for (const n of mp.npcs || []) {
      if (ids2.has(n.id)) add('error', w, `duplicate npc id "${n.id}"`); ids2.add(n.id);
      chk(`npc ${n.id}`, n.pos);
      if (n.dialogue !== undefined && !dlgIds.has(n.dialogue)) add(String(n.dialogue).endsWith('_todo') ? 'warn' : 'error', w, `npc ${n.id}: dialogue "${n.dialogue}" ${String(n.dialogue).endsWith('_todo') ? 'is a placeholder' : 'does not exist'}`);
      if (n.sprite && !spriteOk(n.sprite)) add('error', w, `npc ${n.id}: sprite "${n.sprite}" not in data/sprites`);
    }
    for (const x of mp.exits || []) {
      chk(`exit ${x.id}`, x.pos);
      if (x.toNode !== undefined && !nodeIds.has(x.toNode)) add('error', w, `exit ${x.id}: toNode "${x.toNode}" is not a world node`);
      if (x.toMap !== undefined) {
        if (!has.maps.has(x.toMap)) add('warn', w, `exit ${x.id}: map "${x.toMap}" not built yet`);
        else if (x.toSpawn !== undefined && !(data.maps[x.toMap].spawns || []).some((s) => s.id === x.toSpawn)) add('error', w, `exit ${x.id}: spawn "${x.toSpawn}" not defined in map "${x.toMap}"`);
      } else if (x.toNode === undefined) add('error', w, `exit ${x.id}: needs toNode or toMap`);
      const RF = (x.requiresHint ?? x.requires)?.flag;
      if (RF !== undefined) {
        const wf = Object.values(data.world).some((wd) => (wd.nodes || []).some((n) => (n.links || []).some((lk) => typeof lk === 'object' && lk.flag === RF) || (n.unlock?.flags || []).includes(RF)));
        if (Object.keys(data.world).length && !wf) add('warn', w, `exit ${x.id}: requires flag "${RF}" but no world link/unlock uses it (world is the lock authority, map requires is only a hint)`);
      }
      if (RF !== undefined) seamFlags.push({ w, where: `exit ${x.id} requires`, flag: RF, soft: true });
      if ((x.requiresHint ?? x.requires) && x.lockedHint) bi(w, x.lockedHint, `exit ${x.id}.lockedHint`); else if (x.requiresHint ?? x.requires) add('warn', w, `exit ${x.id}: locked exit has no lockedHint`);
    }
    for (const p of mp.props || []) {
      chk(`prop ${p.id}`, p.pos);
      const li = p.loot?.item; if (li !== undefined && !has.items.has(li)) add('error', w, `prop ${p.id}: loot item "${li}" does not exist`);
    }
    for (const e of mp.events || []) {
      if (e.anchor !== undefined) chk(`event ${e.id}`, e.anchor);
      if (!e.trigger || !TRIGGERS.includes(e.trigger.type)) add('error', w, `event ${e.id}: trigger.type must be ${TRIGGERS.join('/')}`);
      if (e.trigger?.type === 'talk' && e.trigger.target !== undefined) {
        const npc = (mp.npcs || []).find((n) => n.id === e.trigger.target);
        if (!npc) add('error', w, `event ${e.id}: talk target "${e.trigger.target}" is not an npc on this map`);
        else if (Array.isArray(e.anchor) && Array.isArray(npc.pos) && (e.anchor[0] !== npc.pos[0] || e.anchor[1] !== npc.pos[1])) add(mp.schema >= 2 ? 'error' : 'warn', w, `event ${e.id}: talk anchor ${JSON.stringify(e.anchor)} must equal npc "${npc.id}" pos ${JSON.stringify(npc.pos)}`);
      }
      for (const rf of e.trigger?.requires_flags || []) seamFlags.push({ w, where: `event ${e.id} requires_flags`, flag: rf });
      if (e.trigger?.type === 'flag' && e.trigger.flag !== undefined) seamFlags.push({ w, where: `event ${e.id} trigger`, flag: e.trigger.flag });
      if (e.sets !== undefined || e.setFlag !== undefined) add(mp.schema >= 2 ? 'error' : 'warn', w, `event ${e.id}: sets flags directly; use a cutscene set step`);
      if (e.script === undefined) add('error', w, `event ${e.id}: no script id` + (e.setFlags ? ' (uses setFlags, which neither the engine nor main.js reads: the flag would never be set; attach a cutscene with a set step)' : ''));
      else if (!scriptIds.has(e.script)) add(String(e.script).endsWith('_todo') ? 'warn' : 'error', w, `event ${e.id}: script "${e.script}" ${String(e.script).endsWith('_todo') ? 'is a placeholder' : 'does not exist in data/cutscenes'}`);
    }
    const eg = new Set(); const enc = mp.encounters;
    const groups = enc?.groups ? (Array.isArray(enc.groups) ? enc.groups : Object.values(enc.groups)) : [];
    for (const grp of Array.isArray(enc) ? enc : groups) for (const en of grp.enemies ?? grp) if (typeof en === 'string' && !has.enemies.has(en)) add('error', w, `encounter enemy "${en}" does not exist`);
    for (const e of Array.isArray(mp.encounters?.steps) ? [] : []) eg.add(e);
  }
  // world node <-> map
  for (const [f, wd] of Object.entries(data.world)) for (const n of wd.nodes || []) if (n.map !== undefined && !has.maps.has(n.map)) add('error', `world/${f}.json`, `node ${n.id}: map "${n.map}" does not exist`);

  // quests
  const flagsSet = new Set(); const npcIds = new Set(Object.values(data.maps).flatMap((mp) => (mp.npcs || []).map((n) => n.id)));
  for (const ev of Object.values(data.events)) for (const s of ev.steps || []) if (s.type === 'setFlag') flagsSet.add(s.flag ?? s.key ?? s.name);
  for (const [f, q] of Object.entries(data.quests)) {
    const w = `quests/${f}.json`;
    bi(w, q.title, 'title');
    if (!q.steps?.length) add('error', w, 'quest has no steps');
    for (const [i, s] of (q.steps || []).entries()) {
      if (!STEP_TYPES_QUEST.includes(s.type)) { add('error', w, `step ${i}: unknown type "${s.type}"`); continue; }
      if (!(s.need >= 1)) add('error', w, `step ${i}: need must be >= 1`);
      const tbl = { kill: has.enemies, talk: new Set([...dlgIds, ...npcIds]), fetch: has.items, reach: new Set([...nodeIds, ...has.maps, ...Object.values(data.maps).flatMap((m) => (m.zones || []).map((z) => z.id))]) }[s.type];
      if (s.target === undefined) add('error', w, `step ${i}: no target`); else if (tbl.size && !tbl.has(s.target)) add('error', w, `step ${i} (${s.type}): target "${s.target}" does not exist`);
    }
    if (q.giver !== undefined && !dlgIds.has(q.giver) && !has.characters.has(q.giver) && !npcIds.has(q.giver)) add('warn', w, `giver "${q.giver}" is not a dialogue or character id`);
    const r = q.reward || {};
    if (!q.reward) add('warn', w, 'quest has no reward');
    for (const it of r.items || []) { const id = typeof it === 'string' ? it : it.id; if (!has.items.has(id)) add('error', w, `reward item "${id}" does not exist`); }
    const dl = q.dialogue || {};
    for (const s of QUEST_STATES) { if (dl[s] === undefined) add('warn', w, `no dialogue for state "${s}"`); else if (!dlgIds.has(dl[s])) add('error', w, `dialogue for "${s}" -> "${dl[s]}" does not exist`); }
  }

  // events
  for (const [f, ev] of Object.entries(data.events)) {
    const w = `events/${f}.json`;
    const t = ev.trigger;
    if (!t || !TRIGGERS.includes(t.type)) add('error', w, `trigger.type must be one of ${TRIGGERS.join('/')}`);
    else {
      if (t.type === 'enter' && t.map !== undefined && !has.maps.has(t.map) && !nodeIds.has(t.map)) add('error', w, `trigger map/node "${t.map}" does not exist`);
      if (t.type === 'talk' && t.dialogue !== undefined && !dlgIds.has(t.dialogue)) add('error', w, `trigger dialogue "${t.dialogue}" does not exist`);
    }
    if (!ev.steps?.length) add('error', w, 'event has no steps');
    for (const [i, s] of (ev.steps || []).entries()) {
      if (!STEP_TYPES_EVENT.includes(s.type)) { add('error', w, `step ${i}: unknown type "${s.type}"`); continue; }
      if (s.type === 'say') {
        if (s.text !== undefined) bi(w, s.text, `step ${i}.text`);
        else if (s.dialogue !== undefined) { if (!dlgIds.has(s.dialogue)) add('error', w, `step ${i}: dialogue "${s.dialogue}" does not exist`); }
        else add('error', w, `step ${i}: say needs text or dialogue`);
        if (s.speaker !== undefined && typeof s.speaker === 'object') bi(w, s.speaker, `step ${i}.speaker`);
      }
      if (s.type === 'battle') for (const en of s.enemies || []) if (!has.enemies.has(en)) add('error', w, `step ${i}: enemy "${en}" does not exist`);
      if (s.type === 'giveItem' && !has.items.has(s.item ?? s.id)) add('error', w, `step ${i}: item "${s.item ?? s.id}" does not exist`);
      if (s.type === 'wait' && !(s.ms >= 0 || s.seconds >= 0)) add('warn', w, `step ${i}: wait has no ms/seconds`);
      if (s.type === 'setFlag' && (s.flag ?? s.key ?? s.name) === undefined) add('error', w, `step ${i}: setFlag has no flag name`);
    }
    if (t?.type === 'flag') { const fl = t.flag ?? t.key ?? t.name; if (fl !== undefined && !flagsSet.has(fl)) add('warn', w, `trigger waits for flag "${fl}" but no event sets it`); }
  }
  // story/chapters.json + profiles
  const chFiles = existsSync(join(dataDir, 'story')) ? readdirSync(join(dataDir, 'story')).filter((f) => /^chapters.*\.json$/.test(f)).sort() : [];
  if (chFiles.length) {
    try {
      const ch = { chapters: [] }; for (const f of chFiles) { const j = JSON.parse(readFileSync(join(dataDir, 'story', f), 'utf8')); ch.scope ??= j.scope; ch.chapters.push(...(j.chapters || [])); } const cid = new Set();
      if (ch.scope) bi('story/chapters.json', ch.scope, 'scope');
      for (const c of ch.chapters || []) {
        const w = 'story/chapters.json';
        if (cid.has(c.id)) add('error', w, `duplicate chapter "${c.id}"`); cid.add(c.id);
        bi(w, c.title, `chapter ${c.id}.title`);
        for (const n of c.nodes || []) if (!nodeIds.has(n)) add('warn', w, `chapter ${c.id}: node "${n}" is not in the world yet (planned node?)`);
        for (const k of ['quests', 'cutscenes']) for (const r0 of c[k] || []) { const r = typeof r0 === 'object' && r0 ? r0.id : r0; if (!(data[k === 'quests' ? 'quests' : 'cutscenes'][r])) add(false ? 'warn' : 'error', w, `chapter ${c.id}: ${k} "${r}" does not exist${false ? ' (listed in pending-content.json)' : ''}`); }
      }
      for (const [qid, q] of Object.entries(data.quests)) if (q.chapter !== undefined && !cid.has(q.chapter)) { const num = (x) => +(String(x).match(/\d+/) || [NaN])[0]; const maxN = Math.max(...[...cid].map(num).filter((n) => !isNaN(n)), 0); const future = !isNaN(num(q.chapter)) && num(q.chapter) > maxN || /^epilogue/.test(q.chapter); add(future ? 'warn' : 'error', `quests/${qid}.json`, `chapter "${q.chapter}" is not in story/chapters*.json` + (future ? ' (later than the last defined chapter: planned?)' : '')); }
    } catch (e) { add('error', 'story/chapters.json', 'invalid JSON'); }
  }
  // cutscenes (world engine contract): dialogue/camera/wait/actor/set/unlock/emit/parallel
  const CT = ['dialogue', 'camera', 'wait', 'actor', 'set', 'unlock', 'emit', 'parallel'];
  for (const [f, c] of Object.entries(data.cutscenes)) {
    const w = `cutscenes/${f}.json`;
    const walk = (steps, p) => {
      if (!Array.isArray(steps) || !steps.length) { add('error', w, `${p}: no steps`); return; }
      steps.forEach((st, i) => {
        const at = `${p}[${i}]`;
        if (!CT.includes(st.type)) { add('error', w, `${at}: unknown type "${st.type}"`); return; }
        if (st.type === 'dialogue') { if (st.dialogue) { for (const n of st.dialogue.nodes || []) bi(w, n.text, `${at} node ${n.id}`); } else if (!dlgIds.has(st.ref)) add('error', w, `${at}: dialogue ref "${st.ref}" does not exist`); }
        if (st.type === 'camera' && !st.to) add('error', w, `${at}: camera needs "to"`);
        if (st.type === 'set') { if (!st.flag) add('error', w, `${at}: set needs flag`); else setFlags.add(st.flag); }
        if (st.type === 'unlock' && !nodeIds.has(st.node)) add('error', w, `${at}: unlock node "${st.node}" is not a world node`);
        if (st.type === 'emit' && !st.name) add('error', w, `${at}: emit needs name`);
        if (st.type === 'emit' && ['start_battle', 'start_boss'].includes(st.name)) {
          for (const en of st.data?.enemies || []) if (!has.enemies.has(en)) add('error', w, `${at}: ${st.name} enemy "${en}" does not exist`);
          if (!st.data?.enemies?.length && st.data?.group === undefined) add('warn', w, `${at}: ${st.name} has neither data.enemies nor data.group`);
        }
        if (st.type === 'emit' && st.name === 'recruit' && st.data?.character !== undefined && !has.characters.has(st.data.character)) add('warn', w, `${at}: recruit character "${st.data.character}" has no data/characters file yet`);
        if (st.type === 'actor') { if (!st.actor || !st.action) add('error', w, `${at}: actor needs actor and action`); else if (!['move', 'anim', 'show', 'hide', 'face'].includes(st.action)) add('warn', w, `${at}: unknown actor action "${st.action}"`); }
        if (st.type === 'parallel') walk(st.steps, `${at}.steps`);
      });
    };
    // coordinate dims: camera/actor positions are grid cells [x,z]; never mix with 3D world coords in one cutscene
    const coords = [];
    const collect = (st, at) => { if (st.type === 'camera') for (const k of ['pos', 'target']) if (st.to?.[k] !== undefined) coords.push([at + `.to.${k}`, st.to[k]]); if (st.type === 'actor') for (const k of ['to', 'pos', 'at']) { if (st.args?.[k] !== undefined) coords.push([at + `.args.${k}`, st.args[k]]); if (st[k] !== undefined) coords.push([at + `.${k}`, st[k]]); } if (st.type === 'parallel') (st.steps || []).forEach((x, i) => collect(x, `${at}.steps[${i}]`)); };
    (c.steps || []).forEach((st, i) => collect(st, `steps[${i}]`));
    const mp = c.map !== undefined ? data.maps[c.map] : null;
    if (c.map !== undefined && !mp) add('error', w, `map "${c.map}" does not exist`);
    for (const [at, v] of coords) {
      if (!Array.isArray(v) || v.some((x) => typeof x !== 'number')) { add('error', w, `${at}: position must be an array of numbers`); continue; }
      if (v.length !== 2) add('warn', w, `${at}: ${v.length} numbers; cutscene positions are grid cells [x,z]`);
      else if (mp?.grid && (v[0] < 0 || v[0] >= mp.grid.X || v[1] < 0 || v[1] >= mp.grid.Z)) add('error', w, `${at}: ${JSON.stringify(v)} outside grid of map "${c.map}"`);
    }
    const dims = new Set(coords.filter(([, v]) => Array.isArray(v)).map(([, v]) => v.length));
    if (dims.size > 1) add('error', w, `mixed position dimensions ${[...dims].join('/')} in one cutscene (grid [x,z] vs world [x,y,z])`);
    if (c.skippable === undefined) add('warn', w, 'skippable not set');
    walk(c.steps, 'steps');
  }
  // flags used as conditions but never set anywhere
  for (const ev of Object.values(data.events)) for (const st of ev.steps || []) if (st.type === 'setFlag') setFlags.add(st.flag ?? st.key ?? st.name);
  for (const mp of Object.values(data.maps)) for (const p of mp.props || []) if (p.flag) setFlags.add(p.flag);
  const host = new Set(opts.hostFlags || []);
  for (const sf of seamFlags) if (!setFlags.has(sf.flag) && !host.has(sf.flag)) add('warn', sf.w, `${sf.where}: flag "${sf.flag}" is never set by any cutscene/event/prop`);
  const pf = join(dataDir, 'pending-content.json');
  if (existsSync(pf)) {
    try {
      const pend = JSON.parse(readFileSync(pf, 'utf8')); const P = new Set(Object.values(pend).filter(Array.isArray).flat());
      for (const r of out) if (r.level === 'error' && /does not exist/.test(r.msg)) { const q = [...r.msg.matchAll(/"([^"]+)"/g)].map((x) => x[1]); if (q.some((x) => P.has(x))) { r.level = 'warn'; r.msg += ' (pending content: listed in pending-content.json)'; } }
    } catch { /* ignore */ }
  }
  return out;
}
