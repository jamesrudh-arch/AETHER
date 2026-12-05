import { access, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const required = [
  'index.html',
  'styles.css',
  'manifest.webmanifest',
  'sw.js',
  'src/app.js',
  'src/core/agency.js',
  'src/core/id.js',
  'src/core/store.js',
  'src/core/engine.js',
  'src/core/intelligence.js',
  'src/core/memory.js',
  'src/core/models.js',
  'src/core/personality.js',
  'src/core/planner.js',
  'src/core/research.js',
  'src/core/sensors.js',
  'src/core/runtime.js'
];

for (const relativePath of required) {
  await access(resolve(relativePath));
}

const html = await readFile(resolve('index.html'), 'utf8');
if (!html.includes('src/app.js') || !html.includes('manifest.webmanifest')) {
  throw new Error('index.html is missing the application module or PWA manifest');
}

console.log(`AETHER production check passed: ${required.length} deployable shell files present.`);
console.log('This is a dependency-free static application; deployment serves the repository root directly.');
