// Shared helpers for QA checks: load data and normalise cross references.
import { loadData } from '../lint.js';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
export const linkTo = (l) => (typeof l === 'string' ? l : l?.to);
export const linkFlag = (l) => (typeof l === 'object' ? l?.flag : undefined);
export function loadModel(dataDir, opts = {}) {
  const { data, parseErrors } = loadData(dataDir);
  const world = Object.values(data.world)[0] || { nodes: [] };
  const nodes = new Map((world.nodes || []).map((n) => [n.id, n]));
  const start = world.start ?? world.nodes?.[0]?.id;
  const maps = data.maps;
  const mapOfNode = new Map(Object.values(maps).filter((m) => m.node).map((m) => [m.node, m.id]));
  const cut = data.cutscenes;
  const hostFlags = new Set(opts.hostFlags || []);
  if (opts.autoHost !== false && existsSync(join(dataDir, 'host-flags.json'))) { try { for (const f of JSON.parse(readFileSync(join(dataDir, 'host-flags.json'), 'utf8')).flags || []) hostFlags.add(f); } catch { /* ignore */ } }
  const battlesOf = (script) => { // battle emits in a cutscene (incl. parallel)
    const out = []; const walk = (st) => (st || []).forEach((s) => { if (s.type === 'emit' && ['start_battle', 'start_boss'].includes(s.name)) out.push(s); if (s.type === 'parallel') walk(s.steps); });
    walk(cut[script]?.steps); return out;
  };
  const setsOf = (script) => { const out = []; const walk = (st) => (st || []).forEach((s) => { if (s.type === 'set') out.push(s.flag); if (s.type === 'parallel') walk(s.steps); }); walk(cut[script]?.steps); return out; };
  const unlocksOf = (script) => { const out = []; const walk = (st) => (st || []).forEach((s) => { if (s.type === 'unlock') out.push(s.node); if (s.type === 'parallel') walk(s.steps); }); walk(cut[script]?.steps); return out; };
  return { data, parseErrors, world, nodes, start, maps, mapOfNode, cut, hostFlags, battlesOf, setsOf, unlocksOf };
}
