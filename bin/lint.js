#!/usr/bin/env node
// Usage: node lint.js <dataDir> [--i18n path/to/i18n.js] [--host-flags f1,f2] [--json] [--strict]
import { resolve, join, dirname } from 'node:path';
import { existsSync, readFileSync } from 'node:fs';
import { lint, loadI18nKeys } from '../src/lint.js';
const a = process.argv.slice(2);
const flag = (n) => a.includes(n);
const val = (n) => { const i = a.indexOf(n); return i >= 0 ? a[i + 1] : undefined; };
const dataDir = resolve(a.find((x, i) => !x.startsWith('--') && a[i - 1] !== '--i18n' && a[i - 1] !== '--host-flags') || 'data');
let i18nPath = val('--i18n'); if (!i18nPath) { const d = join(dirname(dataDir), 'src/game/i18n.js'); if (existsSync(d)) i18nPath = d; }
const keys = loadI18nKeys(i18nPath ? resolve(i18nPath) : null);
let hf = (val('--host-flags') || '').split(',').filter(Boolean);
if (existsSync(join(dataDir, 'host-flags.json'))) { try { hf = [...new Set([...hf, ...JSON.parse(readFileSync(join(dataDir, 'host-flags.json'), 'utf8')).flags])]; } catch {} }
const res = lint(dataDir, { i18nKeys: keys, hostFlags: hf });
if (flag('--json')) console.log(JSON.stringify(res, null, 1));
else {
  for (const r of res) console.log(`${r.level.toUpperCase().padEnd(5)} ${r.where}: ${r.msg}`);
  const e = res.filter((r) => r.level === 'error').length, w = res.length - e;
  console.log(`lint: ${e} errors, ${w} warnings${keys ? '' : ' (i18n dictionary not found, ko-only name check skipped)'}`);
}
const errs = res.filter((r) => r.level === 'error' || (flag('--strict') && r.level === 'warn')).length;
process.exit(errs ? 1 : 0);
