// npm run check:env [-- --production]  — validates env NAMES (never prints values). Reads .env if present.
import fs from 'node:fs';
import { validateEnv } from '../src/platform/envcheck.js';
const env = { ...process.env };
try { for (const l of fs.readFileSync('.env', 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/)) { const m = /^([A-Za-z0-9_]+)=(.*)$/.exec(l); if (m && !env[m[1]]) env[m[1]] = m[2].trim(); } } catch { /* no .env */ }
const r = validateEnv(env, { mode: process.argv.includes('--production') ? 'production' : 'development' });
console.log(`Environment check (${r.mode}): ${r.ok ? 'OK' : 'PROBLEMS'}`);
r.missing.forEach((m) => console.log(`  ✖ ${m}`)); r.warnings.forEach((w) => console.log(`  ⚠ ${w}`)); r.info.forEach((i) => console.log(`  · ${i}`));
process.exit(r.ok ? 0 : 1);
