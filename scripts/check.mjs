// Runs every src/lib/*.check.ts in its own process (each one boots the store from scratch).
import { readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const dir = new URL('../src/lib/', import.meta.url);
const files = [...readdirSync(dir).filter(f => f.endsWith('.check.ts')).map(f => `src/lib/${f}`), 'server/proxy.check.mjs', 'server/agent.check.mjs', 'server/hosted.check.mjs'].sort();
let failed = 0;
for (const f of files) {
  const r = spawnSync(f.endsWith('.mjs') ? 'node' : 'npx', f.endsWith('.mjs') ? [f] : ['tsx', f], { stdio: 'pipe', shell: true, encoding: 'utf8' });
  const ok = r.status === 0;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${f}${ok ? '' : '\n' + (r.stdout + r.stderr).trim().split('\n').slice(-12).join('\n')}`);
  if (!ok) failed++;
}
console.log(failed ? `\n${failed} of ${files.length} checks failed` : `\nall ${files.length} checks passed`);
process.exit(failed ? 1 : 0);
