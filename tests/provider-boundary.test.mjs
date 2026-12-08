import test from 'node:test';
import assert from 'node:assert/strict';
import { createRemoteOpenAIImplementation } from '../src/core/providers/remote.js';

test('remote provider rejects non-HTTPS configuration and has server-managed auth only', () => {
  const provider = createRemoteOpenAIImplementation();
  assert.throws(() => provider.configure({ endpoint: 'http://localhost:8080' }), /HTTPS/);
  assert.throws(() => provider.configure({ endpoint: '//external.example' }), /HTTPS/);
  assert.deepEqual(provider.health(), { configured: false, modelId: null, auth: 'server-managed', endpoint: null });
});

test('same-origin server gateway is addressed directly without frontend credentials', async () => {
  let calledUrl = '';
  let calledBody = null;
  const provider = createRemoteOpenAIImplementation({ endpoint: '/api/inference/', fetchImpl: async (url, options) => {
    calledUrl = url;
    calledBody = JSON.parse(options.body);
    return new Response(JSON.stringify({ model: 'server-model', choices: [{ message: { content: 'gateway reply' } }] }), { status: 200, headers: { 'content-type': 'application/json' } });
  }});
  const result = await provider.generate({ messages: [{ role: 'user', content: 'hello' }] });
  assert.equal(calledUrl, '/api/inference');
  assert.equal('model' in calledBody, false);
  assert.equal(result.text, 'gateway reply');
});

test('remote vision sends an explicit bounded image data URL without frontend credentials', async () => {
  let calledBody = null;
  const provider = createRemoteOpenAIImplementation({ endpoint: '/api/inference', fetchImpl: async (_url, options) => {
    calledBody = JSON.parse(options.body);
    return new Response(JSON.stringify({ model: 'vision-model', choices: [{ message: { content: 'A red square.' } }] }), { status: 200, headers: { 'content-type': 'application/json' } });
  }});
  const image = new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'image/png' });
  const result = await provider.analyze(image, { task: 'image-description' });
  assert.equal(result.visualUnderstanding, true);
  assert.equal(result.inputModality, 'image');
  assert.equal(result.genuine, true);
  assert.equal(result.fallback, false);
  assert.equal(calledBody.messages[0].content[0].type, 'text');
  assert.equal(calledBody.messages[0].content[1].type, 'image_url');
  assert.match(calledBody.messages[0].content[1].image_url.url, /^data:image\/png;base64,/);
});

test('remote vision rejects non-data image URLs before a network request', async () => {
  const provider = createRemoteOpenAIImplementation({ endpoint: '/api/inference', fetchImpl: async () => { throw new Error('network must not be called'); } });
  await assert.rejects(() => provider.analyze({ type: 'image/png', dataUrl: 'https://example.invalid/image.png' }), /data URL/);
});

test('remote provider times out an unresponsive request without hiding the failure', async () => {
  const provider = createRemoteOpenAIImplementation({ endpoint: '/api/inference', timeoutMs: 1000, fetchImpl: () => new Promise(() => {}) });
  const started = Date.now();
  await assert.rejects(() => provider.generate({ messages: [{ role: 'user', content: 'wait' }] }), /timed out after 1000ms/);
  assert.ok(Date.now() - started >= 900);
});

test('remote provider uses configured endpoint and supports streaming SSE without frontend credentials', async () => {
  const calls = [];
  const encoder = new TextEncoder();
  const provider = createRemoteOpenAIImplementation({ fetchImpl: async (url, options) => {
    calls.push({ url, options });
    return new Response(new ReadableStream({
      start(controller) {
        controller.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":"safe"}}]}\n\n'));
        controller.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":" reply"}}]}\n\ndata: [DONE]\n\n'));
        controller.close();
      }
    }), { status: 200, headers: { 'content-type': 'text/event-stream' } });
  }});
  provider.configure({ endpoint: 'https://assistant.example', modelId: 'model-1' });
  const chunks = [];
  const result = await provider.generate({ messages: [{ role: 'user', content: 'hello' }] }, { stream: true, onChunk: (chunk) => chunks.push(chunk) });
  assert.equal(result.text, 'safe reply');
  assert.deepEqual(chunks, ['safe', ' reply']);
  assert.equal(calls[0].url, 'https://assistant.example/v1/chat/completions');
  assert.equal(JSON.parse(calls[0].options.body).model, 'model-1');
  assert.equal('authorization' in calls[0].options.headers, false);
});
