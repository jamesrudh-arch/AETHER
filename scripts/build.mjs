import { createHash } from 'node:crypto';
import { access, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const required = [
  'index.html',
  'styles.css',
  'manifest.webmanifest',
  'sw.js',
  'src/app.js',
  'src/core/persistence.js',
  'src/core/sync.js',
  'src/core/secure-sync.js',
  'src/core/secure-key-store.js',
  'src/core/secure-session.js',
  'src/core/encrypted-outbox.js',
  'src/core/agency.js',
  'src/core/id.js',
  'src/core/store.js',
  'src/core/coordinator.js',
  'src/core/model-lease.js',
  'src/core/engine.js',
  'src/core/intelligence.js',
  'src/core/memory.js',
  'src/core/models.js',
  'src/core/personality.js',
  'src/core/planner.js',
  'src/core/research.js',
  'src/core/sensors.js',
  'src/core/voice.js',
  'src/core/vision.js',
  'src/core/runtime.js',
  'src/core/tasks.js',
  'src/core/context.js',
  'src/core/cognition.js',
  'src/core/providers/webllm.js',
  'src/core/providers/remote.js'
];

for (const relativePath of required) {
  await access(resolve(relativePath));
}

const html = await readFile(resolve('index.html'), 'utf8');
if (!html.includes('src/app.js') || !html.includes('manifest.webmanifest')) {
  throw new Error('index.html is missing the application module or PWA manifest');
}
const canon = await readFile(resolve('AETHER_MASTER_CANON.html'), 'utf8');
const inventory = JSON.parse(await readFile(resolve('docs/AETHER_REQUIREMENTS.json'), 'utf8'));
const canonSha256 = createHash('sha256').update(canon).digest('hex');
if (inventory.generatedFrom !== 'AETHER_MASTER_CANON.html' || inventory.canonSha256 !== canonSha256 || !Number.isInteger(inventory.requirementCount) || inventory.requirementCount < 1) {
  throw new Error('docs/AETHER_REQUIREMENTS.json is stale or malformed; run npm run requirements');
}

console.log(`AETHER production check passed: ${required.length} deployable shell files present.`);
console.log(`Canon requirement inventory is synchronized: ${inventory.requirementCount} requirements.`);
console.log('The runtime uses a static shell plus an optional WebLLM package; deployment must install from package-lock.json before serving the repository root.');
