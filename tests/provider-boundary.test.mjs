import test from 'node:test';
import assert from 'node:assert/strict';
import { createRemoteOpenAIImplementation } from '../src/core/providers/remote.js';

test('remote provider rejects non-HTTPS configuration and has server-managed auth only', () => {
  const provider = createRemoteOpenAIImplementation();
  assert.throws(() => provider.configure({ endpoint: 'http://localhost:8080' }), /HTTPS/);
  assert.deepEqual(provider.health(), { configured: false, modelId: null, auth: 'server-managed', endpoint: null });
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
