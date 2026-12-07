#!/usr/bin/env node
// Static HTML preview of world map, maps, dialogue flow, quests and events, with lint results.
// Usage: node preview.js <dataDir> [out.html] [--i18n path] [--game gameRoot]
import { resolve, join, dirname } from 'node:path';
import { writeFileSync, existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { lint, loadData, loadI18nKeys } from '../src/lint.js';
const gi = process.argv.indexOf('--game');
const a = process.argv.slice(2).filter((x, i, arr) => !x.startsWith('--') && arr[i - 1] !== '--i18n' && arr[i - 1] !== '--game');
const dataDir = resolve(a[0] || 'data'); const out = resolve(a[1] || 'preview.html');
const ii = process.argv.indexOf('--i18n');
const i18nPath = ii >= 0 ? process.argv[ii + 1] : join(dirname(dataDir), 'src/game/i18n.js');
const issues = lint(dataDir, { i18nKeys: existsSync(i18nPath) ? loadI18nKeys(i18nPath) : null });
const { data } = loadData(dataDir);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const bi = (o) => (o && typeof o === 'object' ? `<b>${esc(o.ko)}</b> <i>${esc(o.en ?? '⚠ no en')}</i>` : esc(o));
const issuesFor = (w) => issues.filter((i) => i.where.startsWith(w));
const badge = (w) => { const l = issuesFor(w); const e = l.filter((i) => i.level === 'error').length; return e ? `<span class=bad>${e} error${e > 1 ? 's' : ''}</span>` : l.length ? `<span class=warn>${l.length} warn</span>` : '<span class=ok>ok</span>'; };
const fontFile = join(gi >= 0 ? resolve(process.argv[gi + 1]) : dirname(dataDir), 'assets/fonts/Galmuri11.woff2');
const fontCss = existsSync(fontFile) ? `@font-face{font-family:G;src:url("${pathToFileURL(fontFile).href}")}` : '';
let h = `<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width"><title>diorama preview</title><style>${fontCss}
body{font:14px/1.45 G,system-ui,sans-serif;background:#161a22;color:#dde;margin:0;padding:16px;max-width:1100px}h1{font-size:20px}h2{font-size:16px;border-bottom:1px solid #345;padding-bottom:4px;margin-top:28px}
.card{background:#1f2530;border:1px solid #2f3a4c;border-radius:8px;padding:10px;margin:10px 0}.ok{color:#6c6}.bad{color:#f66;font-weight:700}.warn{color:#eb4}
.node{display:inline-block;vertical-align:top;background:#27303f;border-radius:6px;padding:6px 8px;margin:4px;max-width:260px;border-left:3px solid #58a}.node.end{border-color:#6a6}.node.dead{border-color:#f66}
code{background:#0003;padding:1px 4px;border-radius:3px}.iss div{padding:2px 0}.e{color:#f77}.w{color:#eb4}svg{overflow:visible;font-family:G,system-ui,sans-serif;background:#0e1219;border-radius:6px;max-width:100%;height:auto}
table{border-collapse:collapse}td{padding:2px 8px;border-bottom:1px solid #2f3a4c}
</style><h1>Diorama data preview</h1>`;
const ec = issues.filter((i) => i.level === 'error').length;
h += `<div class=card>Data: <code>${esc(dataDir)}</code> &middot; ` + Object.entries(data).filter(([, v]) => Object.keys(v).length).map(([k, v]) => `${k} ${Object.keys(v).length}`).join(' &middot; ') + ` &middot; lint: <span class=${ec ? 'bad' : 'ok'}>${ec} errors</span>, ${issues.length - ec} warnings</div>`;
if (issues.length) h += `<div class="card iss">` + issues.map((i) => `<div class=${i.level[0]}>${i.level.toUpperCase()} ${esc(i.where)}: ${esc(i.msg)}</div>`).join('') + `</div>`;

// world map (top-down x,z; y shown as label)
for (const [f, wd] of Object.entries(data.world)) {
  const ns = wd.nodes || []; if (!ns.length) continue;
  const xs = ns.map((n) => n.pos?.[0] ?? 0), zs = ns.map((n) => n.pos?.[2] ?? 0);
  const minx = Math.min(...xs) - 2, maxx = Math.max(...xs) + 2, minz = Math.min(...zs) - 2, maxz = Math.max(...zs) + 2, S = 45;
  const X = (x) => (x - minx) * S, Z = (z) => (z - minz) * S; const by = Object.fromEntries(ns.map((n) => [n.id, n]));
  let s = `<svg width="${(maxx - minx) * S}" height="${(maxz - minz) * S}" viewBox="0 0 ${(maxx - minx) * S} ${(maxz - minz) * S}">`;
  const drawn = new Set();
  for (const n of ns) for (const l of n.links || []) { const m = by[l]; if (!m) continue; const k = [n.id, l].sort().join('|'); if (drawn.has(k)) continue; drawn.add(k); const oneway = !(m.links || []).includes(n.id); s += `<line x1=${X(n.pos[0])} y1=${Z(n.pos[2])} x2=${X(m.pos[0])} y2=${Z(m.pos[2])} stroke="${oneway ? '#eb4' : '#58a'}" stroke-width=3 ${oneway ? 'stroke-dasharray="6 4"' : ''}/>`; }
  for (const n of ns) { const c = n.kind === 'town' ? '#6c9' : '#d66'; s += `<circle cx=${X(n.pos[0])} cy=${Z(n.pos[2])} r=${14 + (n.pos[1] || 0) * 2} fill="${c}" stroke="#fff"/><text x=${X(n.pos[0])} y=${Z(n.pos[2]) - 22} fill="#fff" font-size=13 text-anchor=middle>${esc(n.name?.ko)} / ${esc(n.name?.en ?? '?')}</text><text x=${X(n.pos[0])} y=${Z(n.pos[2]) + 4} fill="#000" font-size=10 text-anchor=middle>${esc(n.id)}</text>`; }
  h += `<h2>World map: ${esc(f)} ${badge('world/' + f)}</h2><div class=card>${s}</svg><div>green = town, red = dungeon, dashed amber = one-way link, circle size = height (y)</div></div>`;
}
// maps (v1: grid{X,Z}, zones, spawns, npcs, exits, props, events)
const ZC = { safe: '#3f7f5a', path: '#8a7a55', explore: '#4a8a8a', combat: '#a85050', boss: '#7a2a7a' };
for (const [f, mp] of Object.entries(data.maps)) {
  const X = mp.grid?.X, Z = mp.grid?.Z; const C = Math.max(8, Math.floor(1000 / (X || 48)));
  h += `<h2>Map: ${esc(f)} ${badge('maps/' + f)}</h2><div class=card>${bi(mp.name)} <code>${esc(mp.kind)}</code> node <code>${esc(mp.node)}</code>`;
  if (X && Z) {
    let s = `<svg style="overflow:visible;margin:18px 120px 18px 10px" width=${X * C} height=${Z * C}><rect width=${X * C} height=${Z * C} fill="#1a1f29"/>`;
    for (const z of [...(mp.zones || []), ...(mp.connectors || [])]) if (Array.isArray(z.rect)) { const [x0, z0, x1, z1] = z.rect; s += `<rect x=${x0 * C} y=${z0 * C} width=${(x1 - x0 + 1) * C} height=${(z1 - z0 + 1) * C} fill="${ZC[z.type] || '#667'}" opacity=.85 stroke="#0006"/><text x=${x0 * C + 3} y=${z0 * C + 11} font-size=10 fill="#fff">${esc(z.id ?? '')}</text>`; }
    const cx = (p) => p[0] * C + C / 2, cz = (p) => p[1] * C + C / 2;
    for (const p of mp.spawns || []) s += `<text x=${cx(p.pos) - 7} y=${cz(p.pos) + 6} font-size=16 fill="#fff">★</text><text x=${cx(p.pos) + 6} y=${cz(p.pos) + 16} font-size=9 fill="#ff9">${esc(p.id)}</text>`;
    for (const p of mp.npcs || []) s += `<circle cx=${cx(p.pos)} cy=${cz(p.pos)} r=${C / 2.2} fill="#fc3" stroke="#000"/><text x=${cx(p.pos) - 10} y=${cz(p.pos) - C / 2 - 2} font-size=10 fill="#fff">${esc(p.id)}</text>`;
    for (const p of mp.props || []) s += `<rect x=${cx(p.pos) - 5} y=${cz(p.pos) - 5} width=10 height=10 fill="#6cf" stroke="#000"/><text x=${cx(p.pos) + 7} y=${cz(p.pos) + 4} font-size=9 fill="#9df">${esc(p.id)}</text>`;
    for (const p of mp.events || []) if (p.anchor) s += `<path d="M${cx(p.anchor)} ${cz(p.anchor) - 9} l8 14 h-16 z" fill="#c6f" stroke="#000"/><text x=${cx(p.anchor) + 9} y=${cz(p.anchor)} font-size=9 fill="#e9f">${esc(p.id)}</text>`;
    for (const p of mp.exits || []) s += `<circle cx=${cx(p.pos)} cy=${cz(p.pos)} r=${(p.radius || 1) * C} fill="none" stroke="#f55" stroke-width=3 ${(p.requiresHint || p.requires) ? 'stroke-dasharray="5 3"' : ''}/><text x=${cx(p.pos) + (p.pos[0] > X * 0.7 ? -4 : 4)} y=${Math.max(12, cz(p.pos) - (p.radius || 1) * C - 3)} text-anchor="${p.pos[0] > X * 0.7 ? 'end' : 'start'}" font-size=10 fill="#f99">→${esc(p.toMap ?? p.toNode)}${(p.requiresHint || p.requires) ? ' lock:' + esc((p.requiresHint || p.requires).flag) : ''}</text>`;
    h += `<br>` + s + `</svg><div>${X}x${Z} cells. Zones: green safe, tan path, teal explore, red combat, purple boss. ★ spawn, yellow NPC, blue prop, purple triangle event, red circle exit (dashed = flag-locked)</div>`;
  } else h += '<div class=bad>no usable grid</div>';
  h += `</div>`;
}
// cutscenes
if (Object.keys(data.cutscenes).length) {
  h += '<h2>Cutscenes</h2>';
  for (const [f, c] of Object.entries(data.cutscenes)) {
    const L = (st, d) => st.map((s) => `<li><code>${esc(s.type)}</code> ` + (s.type === 'dialogue' ? esc(s.ref ?? '(inline)') : s.type === 'parallel' ? `<ul>${L(s.steps || [], d + 1)}</ul>` : esc(JSON.stringify({ ...s, type: undefined }))) + '</li>').join('');
    h += `<div class=card><b>${esc(f)}</b> ${badge('cutscenes/' + f)} skippable: ${esc(c.skippable)}<ol>${L(c.steps || [], 0)}</ol></div>`;
  }
}
// dialogue
h += '<h2>Dialogue</h2>';
for (const [f, d] of Object.entries(data.dialogue)) {
  const ids = new Set((d.nodes || []).map((n) => n.id));
  h += `<div class=card><b>${esc(f)}</b> ${badge('dialogue/' + f)} speaker: ${bi(d.speaker)} portrait: <code>${esc(d.portrait)}</code> start: <code>${esc(d.start)}</code><br>`;
  for (const n of d.nodes || []) {
    const nx = [n.next, ...(n.choices || []).map((c) => c.next)].filter((x) => x !== undefined); const dead = nx.some((x) => !ids.has(x));
    h += `<div class="node ${nx.length ? '' : 'end'} ${dead ? 'dead' : ''}"><code>${esc(n.id)}</code> <small>${esc(n.expr || '')}</small><br>${bi(n.text)}` + (n.choices || []).map((c) => `<br>◇ ${bi(c.text)} → <code>${esc(c.next)}</code>`).join('') + (n.next !== undefined ? `<br>→ <code>${esc(n.next)}</code>` : '<br>■ end') + `</div>`;
  }
  h += `</div>`;
}
if (Object.keys(data.quests).length) {
  h += '<h2>Quests</h2>';
  for (const [f, q] of Object.entries(data.quests)) h += `<div class=card><b>${esc(f)}</b> ${badge('quests/' + f)} ${bi(q.title)} giver <code>${esc(q.giver)}</code><table>` + (q.steps || []).map((s) => `<tr><td>${esc(s.type)}</td><td><code>${esc(s.target)}</code></td><td>x${esc(s.need)}</td></tr>`).join('') + `</table>reward: ${esc(JSON.stringify(q.reward))}</div>`;
}
if (Object.keys(data.events).length) {
  h += '<h2>Events</h2>';
  for (const [f, e] of Object.entries(data.events)) h += `<div class=card><b>${esc(f)}</b> ${badge('events/' + f)} trigger <code>${esc(JSON.stringify(e.trigger))}</code><ol>` + (e.steps || []).map((s) => `<li><code>${esc(s.type)}</code> ${s.text ? bi(s.speaker) + ': ' + bi(s.text) : esc(JSON.stringify({ ...s, type: undefined }))}</li>`).join('') + `</ol></div>`;
}
writeFileSync(out, h + '\n');
console.log('preview written:', out);
