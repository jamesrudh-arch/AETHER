import { createHash } from 'node:crypto';
import { access, cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';

const required = [
  'index.html',
  'styles.css',
  'manifest.webmanifest',
  'sw.js',
  'src/app.js',
  'src/core/paths.js',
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

const outputDir = process.env.AETHER_BUILD_DIR?.trim() || '';
if (outputDir) {
  const destination = resolve(outputDir);
  await rm(destination, { recursive: true, force: true });
  await mkdir(destination, { recursive: true });
  for (const relativePath of required) {
    const target = join(destination, relativePath);
    await mkdir(dirname(target), { recursive: true });
    await cp(resolve(relativePath), target);
  }

  // The browser adapter is lazy-loaded, but the exact locked WebLLM runtime
  // must be present in the static artifact for a real Pages/WebGPU load.
  const webllmRuntime = 'node_modules/@mlc-ai/web-llm/lib/index.js';
  const webllmTarget = join(destination, webllmRuntime);
  await mkdir(dirname(webllmTarget), { recursive: true });
  await cp(resolve(webllmRuntime), webllmTarget);

  // Hash-routed navigation stays inside the single shell. A 404 shell also
  // makes repository-subpath hosting resilient to direct navigation.
  await cp(resolve('index.html'), join(destination, '404.html'));
  await writeFile(join(destination, '.nojekyll'), '');
  await writeFile(join(destination, 'DEPLOYMENT_COMMIT.txt'), `${process.env.GITHUB_SHA || 'local-build'}\n`);
  console.log(`Static GitHub Pages artifact written to ${destination}.`);
  console.log(`WebLLM runtime copied to ${webllmTarget}; model weights remain remote and are never bundled.`);
}

console.log(`AETHER production check passed: ${required.length} deployable shell/module files present.`);
console.log(`Canon requirement inventory is synchronized: ${inventory.requirementCount} requirements.`);
console.log('The runtime uses a static shell plus an optional WebLLM package; deployment must install from package-lock.json before serving the repository root.');
