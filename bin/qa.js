#!/usr/bin/env node
// Data-logic QA bot. Usage: node qa.js <dataDir> [--only flags,content,battle,walk,save] [--host-flags a,b] [--snapshot save.json] [--baseline oldDataDir] [--seeds N] [--fights N] [--party-size N] [--jsonl out.jsonl] [--strict]
import { resolve, dirname, join } from 'node:path';
import { writeFileSync } from 'node:fs';
import { loadModel } from '../src/qa/model.js';
import { checkFlags } from '../src/qa/flags.js';
import { checkContent } from '../src/qa/content.js';
const a = process.argv.slice(2); const val = (n) => { const i = a.indexOf(n); return i >= 0 ? a[i + 1] : undefined; };
const dataDir = resolve(a.find((x, i) => !x.startsWith('--') && !['--only', '--host-flags', '--jsonl', '--snapshot', '--baseline', '--seeds', '--fights', '--party-size'].includes(a[i - 1])) || 'data');
const only = (val('--only') || 'flags,content').split(',');
const m = loadModel(dataDir, { hostFlags: (val('--host-flags') || '').split(',').filter(Boolean) });
const scenarios = [];
const run = (name, fn) => { if (only.includes(name)) { const checks = fn(); scenarios.push({ scenario: 'data:' + name, checks, pass: !checks.some((c) => c.level === 'error' || (a.includes('--strict') && c.level === 'warn')), screenshot: null }); } };
run('flags', () => checkFlags(m).out.map((c) => ({ id: 'flag-graph', ...c })));
run('content', () => checkContent(m).map((c) => ({ ...c })));
if (only.includes('battle')) { const { checkBattles } = await import('../src/qa/battle.js'); const seeds = +(val('--seeds') || 40); scenarios.push({ scenario: 'data:battle', checks: await checkBattles(m, { seeds, fights: +(val('--fights') || 8), partySize: +(val('--party-size') || 4) }), screenshot: null }); const s = scenarios.at(-1); s.pass = !s.checks.some((c) => c.level === 'error' || (a.includes('--strict') && c.level === 'warn'));; }
if (only.includes('walk')) { const { checkWalk } = await import('../src/qa/walk.js'); const checks = await checkWalk(m); scenarios.push({ scenario: 'data:walk', checks, pass: !checks.some((c) => c.level === 'error' || (a.includes('--strict') && c.level === 'warn')), screenshot: null }); }
if (only.includes('save')) { const { checkSave } = await import('../src/qa/save.js'); run('save', () => checkSave(m, { snapshot: val('--snapshot'), baseline: val('--baseline') && resolve(val('--baseline')) })); }
for (const s of scenarios) { for (const c of s.checks) if (c.level !== 'info') console.log(`${c.level.toUpperCase().padEnd(5)} [${c.id}] ${c.where}: ${c.msg}`); }
const E = scenarios.flatMap((s) => s.checks).filter((c) => c.level === 'error').length, W = scenarios.flatMap((s) => s.checks).filter((c) => c.level === 'warn').length;
console.log(`qa: ${scenarios.map((s) => s.scenario + (s.pass ? ' pass' : ' FAIL')).join(', ')} | ${E} errors, ${W} warnings`);
if (val('--jsonl')) writeFileSync(resolve(val('--jsonl')), scenarios.map((s) => JSON.stringify({ ...s, checks: s.checks.map((c) => ({ id: c.id, level: c.level, where: c.where, msg: c.msg, pass: c.level !== 'error' })) })).join('\n') + '\n');
process.exit(scenarios.some((s) => !s.pass) ? 1 : 0);
