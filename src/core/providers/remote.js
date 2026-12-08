import { createAbortError } from '../context.js';

function assertHttps(url) {
  let parsed;
  try { parsed = new URL(url); } catch { throw new Error('Remote provider endpoint must use HTTPS'); }
  if (parsed.protocol !== 'https:') throw new Error('Remote provider endpoint must use HTTPS');
  if (parsed.username || parsed.password) throw new Error('Remote provider endpoint must not embed credentials');
  return parsed;
}

export const DEFAULT_REMOTE_TIMEOUT_MS = 30_000;
export const MAX_REMOTE_IMAGE_BYTES = 1_000_000;

const REMOTE_VISION_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);

function bytesToBase64(bytes) {
  let binary = '';
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, Math.min(offset + chunkSize, bytes.length)));
  }
  if (typeof globalThis.btoa === 'function') return globalThis.btoa(binary);
  if (typeof Buffer !== 'undefined') return Buffer.from(bytes).toString('base64');
  throw new Error('base64 encoding is unavailable in this runtime');
}

async function imageDataUrl(input) {
  const mimeType = String(input?.type || input?.mimeType || '').toLowerCase();
  if (!REMOTE_VISION_MIME_TYPES.has(mimeType)) throw new Error('remote vision accepts only JPEG, PNG, WebP or GIF input');
  if (typeof input?.dataUrl === 'string') {
    if (!input.dataUrl.startsWith(`data:${mimeType};base64,`)) throw new Error('image data URL does not match the declared image type');
    if (input.dataUrl.length > 1_400_000) throw new Error('remote vision image data URL exceeds the bounded request limit');
    return input.dataUrl;
  }
  if (typeof input?.arrayBuffer !== 'function') throw new Error('remote vision requires a Blob or File image input');
  const bytes = new Uint8Array(await input.arrayBuffer());
  if (!bytes.byteLength || bytes.byteLength > MAX_REMOTE_IMAGE_BYTES) throw new Error(`remote vision image must be between 1 byte and ${MAX_REMOTE_IMAGE_BYTES} bytes`);
  return `data:${mimeType};base64,${bytesToBase64(bytes)}`;
}

function visionInstruction(task) {
  const labels = {
    'image-description': 'Describe the visible image accurately and distinguish observation from uncertainty.',
    'screenshot-understanding': 'Explain the visible interface, text and actionable state without inventing hidden content.',
    'object-recognition': 'Identify visible objects and describe confidence and ambiguity.',
    'scene-recognition': 'Describe the visible scene, layout and environmental context with uncertainty.',
    'visual-question-answering': 'Answer the user\'s visual question using only visible evidence and state when it cannot be determined.'
  };
  return labels[task] || labels['image-description'];
}

export function createRemoteOpenAIImplementation({ endpoint, fetchImpl = globalThis.fetch, timeoutMs = DEFAULT_REMOTE_TIMEOUT_MS } = {}) {
  let configuredEndpoint = endpoint ? validateEndpoint(endpoint).replace(/\/$/, '') : '';
  let modelId = null;
  const requestTimeoutMs = Number.isFinite(Number(timeoutMs)) ? Math.min(120_000, Math.max(1_000, Math.floor(Number(timeoutMs)))) : DEFAULT_REMOTE_TIMEOUT_MS;

  function validateEndpoint(value) {
    const endpointValue = String(value || '').trim();
    if (/^\/(?!\/)/.test(endpointValue)) return endpointValue.replace(/\/+$/, '') || '/';
    return assertHttps(endpointValue).href.replace(/\/+$/, '');
  }

  return {
    id: 'remote-openai-compatible',
    configure({ endpoint: nextEndpoint, modelId: nextModelId } = {}) {
      if (!nextEndpoint) throw new Error('A user-hosted HTTPS endpoint or same-origin gateway is required');
      configuredEndpoint = validateEndpoint(nextEndpoint).replace(/\/$/, '');
      modelId = nextModelId || null;
      return { endpoint: configuredEndpoint, modelId, auth: 'server-managed' };
    },
    health() {
      return { configured: Boolean(configuredEndpoint), modelId, auth: 'server-managed', endpoint: configuredEndpoint || null };
    },
    async generate(request, { stream = false, onChunk, signal } = {}) {
      if (!configuredEndpoint) throw new Error('Remote provider is not configured');
      validateEndpoint(configuredEndpoint);
      if (typeof fetchImpl !== 'function') throw new Error('fetch is unavailable');
      const controller = new AbortController();
      let timedOut = false;
      let timeoutReject;
      const timeoutPromise = new Promise((_, reject) => {
        timeoutReject = reject;
      });
      const timer = setTimeout(() => {
        timedOut = true;
        controller.abort();
        timeoutReject(Object.assign(new Error(`remote provider timed out after ${requestTimeoutMs}ms`), { name: 'TimeoutError' }));
      }, requestTimeoutMs);
      const abort = () => controller.abort();
      if (signal?.aborted) controller.abort();
      signal?.addEventListener('abort', abort, { once: true });
      try {
        const completionUrl = configuredEndpoint.startsWith('/') && /\/api\/inference$/i.test(configuredEndpoint)
          ? configuredEndpoint
          : /\/v1\/chat\/completions$/i.test(configuredEndpoint) || /\/chat\/completions$/i.test(configuredEndpoint)
            ? configuredEndpoint
            : /\/v1$/i.test(configuredEndpoint) ? `${configuredEndpoint}/chat/completions` : `${configuredEndpoint}/v1/chat/completions`;
        const gatewayRequest = configuredEndpoint.startsWith('/') && /\/api\/inference$/i.test(configuredEndpoint);
        const body = { messages: request.messages, stream: Boolean(stream), temperature: request.temperature ?? 0.4, max_tokens: request.maxTokens ?? 512 };
        if (!gatewayRequest && modelId && modelId !== 'server-configured') body.model = modelId;
        const fetchPromise = fetchImpl(completionUrl, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
          signal: controller.signal
        });
        const response = await Promise.race([fetchPromise, timeoutPromise]);
        if (!response.ok) throw new Error(`remote provider returned HTTP ${response.status}`);
        if (!stream) {
          const json = await response.json();
          return { text: json.choices?.[0]?.message?.content || '', provider: 'remote-openai-compatible', modelId: json.model || modelId, streamed: false };
        }
        if (!response.body) throw new Error('remote streaming response has no body');
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let text = '';
        while (true) {
          if (signal?.aborted) throw createAbortError();
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() || '';
          for (const line of lines) {
            if (!line.startsWith('data:')) continue;
            const payload = line.slice(5).trim();
            if (!payload || payload === '[DONE]') continue;
            const chunk = JSON.parse(payload);
            const delta = chunk.choices?.[0]?.delta?.content || '';
            if (delta) { text += delta; onChunk?.(delta, chunk); }
          }
        }
        return { text, provider: 'remote-openai-compatible', modelId, streamed: true };
      } catch (error) {
        if (timedOut) throw Object.assign(new Error(`remote provider timed out after ${requestTimeoutMs}ms`), { name: 'TimeoutError' });
        if (signal?.aborted || error?.name === 'AbortError') throw createAbortError();
        throw error;
      } finally {
        clearTimeout(timer);
        signal?.removeEventListener('abort', abort);
      }
    },
    async analyze(input, { task = 'image-description', signal } = {}) {
      const dataUrl = await imageDataUrl(input);
      const result = await this.generate({
        messages: [{
          role: 'user',
          content: [
            { type: 'text', text: visionInstruction(task) },
            { type: 'image_url', image_url: { url: dataUrl } }
          ]
        }],
        temperature: 0.2,
        maxTokens: 512
      }, { signal });
      return {
        ...result,
        providerId: result.provider || 'remote-openai-compatible',
        inputModality: 'image',
        modality: 'vision',
        visualUnderstanding: true,
        genuine: true,
        fallback: false,
        executionMode: 'remote',
        task
      };
    }
  };
}
