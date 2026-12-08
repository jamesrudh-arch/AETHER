import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';

let child;
let base;

async function startServer() {
  const port = 4300 + Math.floor(Math.random() * 200);
  child = spawn(process.execPath, ['server.mjs'], { env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', AETHER_REMOTE_ENDPOINT: '', AETHER_REMOTE_API_KEY: '', AETHER_REMOTE_MODEL: '' }, stdio: ['ignore', 'pipe', 'pipe'] });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('server did not start')), 3000);
    child.stdout.on('data', (chunk) => {
      if (chunk.toString().includes('AETHER listening')) { clearTimeout(timer); resolve(); }
    });
    child.on('error', reject);
  });
  base = `http://127.0.0.1:${port}`;
}

test.before(async () => startServer());
test.after(() => child?.kill('SIGTERM'));

test('operational health reports safe server readiness without secrets', async () => {
  const response = await fetch(`${base}/api/health`);
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.service, 'aether-local-runtime');
  assert.equal(payload.status, 'ok');
  assert.equal(payload.remoteProvider.auth, 'server-managed');
  assert.equal(payload.browserPersistence, 'client-managed');
  assert.equal('endpoint' in payload.remoteProvider, false);
  assert.equal('key' in payload.remoteProvider, false);
});

test('server-managed gateway exposes configuration without credentials and validates requests', async () => {
  const health = await fetch(`${base}/api/inference/health`);
  assert.equal(health.status, 200);
  const healthPayload = await health.json();
  assert.equal(healthPayload.auth, 'server-managed');
  assert.equal(healthPayload.configured, false);

  const invalid = await fetch(`${base}/api/inference`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ messages: [] }) });
  assert.equal(invalid.status, 400);
  assert.match((await invalid.json()).error, /validation/);

  const unavailable = await fetch(`${base}/api/inference`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ messages: [{ role: 'user', content: 'hello' }] }) });
  assert.equal(unavailable.status, 503);
  assert.equal((await unavailable.json()).auth, 'server-managed');

  const multimodal = await fetch(`${base}/api/inference`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ messages: [{ role: 'user', content: [{ type: 'text', text: 'Describe this.' }, { type: 'image_url', image_url: { url: 'data:image/png;base64,AQID' } }] }] }) });
  assert.equal(multimodal.status, 503);
  assert.equal((await multimodal.json()).auth, 'server-managed');

  const remoteImage = await fetch(`${base}/api/inference`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ messages: [{ role: 'user', content: [{ type: 'image_url', image_url: { url: 'https://example.invalid/image.png' } }] }] }) });
  assert.equal(remoteImage.status, 400);
});

test('static server denies traversal and retains security headers', async () => {
  const response = await fetch(`${base}/%252e%252e/%252e%252e/etc/passwd`);
  assert.equal(response.status, 403);
  assert.match(response.headers.get('content-security-policy'), /default-src 'self'/);
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
});
