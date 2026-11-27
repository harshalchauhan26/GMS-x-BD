// Move API keys out of .env (inside the project, which may be cloud-synced) into the per-user key store the intake server uses.
//   node scripts/move-env-keys.mjs
// Prints key names only, never values. Other .env lines (GROQ_MODEL...) are kept.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { KEYS_DIR } from '../server/proxy.mjs';
import { mkdirSync } from 'node:fs';

const envFile = fileURLToPath(new URL('../.env', import.meta.url));
const MOVE = { GROQ_API_KEY: 'agent-key', FIREFLIES_API_KEY: 'fireflies-key' };
if (!existsSync(envFile)) { console.log('No .env file: nothing to move.'); process.exit(0); }
const keep = [];
for (const line of readFileSync(envFile, 'utf8').split(/\r?\n/)) {
  const m = /^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/.exec(line);
  const target = m && MOVE[m[1]];
  if (!target) { keep.push(line); continue; }
  const value = m[2].replace(/^["']|["']$/g, '');
  if (!value) { console.log(`${m[1]}: empty, removed the line`); continue; }
  const to = join(KEYS_DIR, target);
  if (existsSync(to)) console.log(`${m[1]}: a key added in the app already exists, kept that one and removed this line`);
  else { mkdirSync(KEYS_DIR, { recursive: true, mode: 0o700 }); writeFileSync(to, value, { mode: 0o600 }); console.log(`${m[1]}: moved to the key store`); }
}
writeFileSync(envFile, keep.join('\n'));
console.log('Key store:', KEYS_DIR);
