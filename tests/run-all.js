// Runs every rules test: node tests/run-all.js
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const dir = dirname(fileURLToPath(import.meta.url));
const files = readdirSync(dir).filter((f) => f.endsWith('.test.js')).sort();
let failed = 0;
for (const f of files) {
  const t = Date.now();
  try { await import(join(dir, f)); console.log(`✓ ${f} (${Date.now() - t} ms)`); }
  catch (e) { failed++; console.error(`✗ ${f}: ${e.message}`); }
}
console.log(failed ? `${failed} test file(s) failed` : `All ${files.length} test files passed`);
process.exit(failed ? 1 : 0);
