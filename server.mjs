import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url)).replace(/[\\/]+$/, '');
const port = Number(process.env.PORT || 4173);
const host = process.env.HOST || '0.0.0.0';
const MAX_REQUEST_BYTES = 1_500_000;
const MAX_CONTEXT_CHARACTERS = 48_000;
const MAX_MESSAGES = 64;
const RATE_WINDOW_MS = 60_000;
const SERVER_STARTED_AT = Date.now();
const rateBuckets = new Map();

const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm',
  '.bin': 'application/octet-stream',
  '.txt': 'text/plain; charset=utf-8'
};

function safePath(urlPath) {
  let decoded;
  try {
    const rawPath = urlPath.split('?')[0];
    decoded = decodeURIComponent(rawPath);
    if (decoded !== rawPath) return safePath(decoded);
  } catch {
    return null;
  }
  const requested = decoded === '/' ? '/index.html' : decoded;
  if (/(^|\/)\.\.(?:\/|$)/.test(requested)) return null;
  const absolute = normalize(join(root, requested));
  if (absolute !== root && !absolute.startsWith(root + sep)) return null;
  return absolute;
}

const securityHeaders = {
  'Content-Security-Policy': "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; worker-src 'self' blob:; connect-src 'self' https://huggingface.co https://*.huggingface.co https://*.hf.co https://raw.githubusercontent.com; font-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'",
  'Permissions-Policy': 'camera=(self), microphone=(self), geolocation=()',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff'
};

function json(response, status, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  response.writeHead(status, { ...securityHeaders, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extraHeaders });
  response.end(body);
}

function remoteConfig() {
  const endpoint = String(process.env.AETHER_REMOTE_ENDPOINT || '').trim().replace(/\/+$/, '');
  const key = String(process.env.AETHER_REMOTE_API_KEY || '').trim();
  const model = String(process.env.AETHER_REMOTE_MODEL || '').trim();
  const configuredTimeout = Number(process.env.AETHER_REMOTE_TIMEOUT_MS || 30_000);
  const configuredLimit = Number(process.env.AETHER_REMOTE_RATE_LIMIT || 20);
  const timeoutMs = Number.isFinite(configuredTimeout) ? Math.min(120_000, Math.max(2_000, configuredTimeout)) : 30_000;
  const limit = Number.isFinite(configuredLimit) ? Math.min(120, Math.max(1, Math.floor(configuredLimit))) : 20;
  let validEndpoint = false;
  try {
    const parsed = new URL(endpoint);
    validEndpoint = parsed.protocol === 'https:' && !parsed.username && !parsed.password;
  } catch { validEndpoint = false; }
  return { endpoint, key, model, timeoutMs, limit, configured: validEndpoint && Boolean(key) && Boolean(model) };
}

function remoteChatUrl(endpoint) {
  if (/\/v1\/chat\/completions$/i.test(endpoint) || /\/chat\/completions$/i.test(endpoint)) return endpoint;
  if (/\/v1$/i.test(endpoint)) return `${endpoint}/chat/completions`;
  return `${endpoint}/v1/chat/completions`;
}

function requestIdentity(request) {
  const forwarded = String(request.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return forwarded || request.socket.remoteAddress || 'local';
}

function rateAllowed(identity, limit) {
  const now = Date.now();
  for (const [key, bucket] of rateBuckets) if (bucket.resetAt <= now) rateBuckets.delete(key);
  const current = rateBuckets.get(identity);
  if (!current || current.resetAt <= now) {
    rateBuckets.set(identity, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return { allowed: true, remaining: Math.max(0, limit - 1), resetAt: now + RATE_WINDOW_MS };
  }
  if (current.count >= limit) return { allowed: false, remaining: 0, resetAt: current.resetAt };
  current.count += 1;
  return { allowed: true, remaining: Math.max(0, limit - current.count), resetAt: current.resetAt };
}

async function readBody(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > MAX_REQUEST_BYTES) throw Object.assign(new Error('request body exceeds the 1.5 MB limit'), { statusCode: 413 });
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw Object.assign(new Error('request body must be valid JSON'), { statusCode: 400 }); }
}

const DATA_IMAGE_PATTERN = /^data:image\/(?:jpeg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/;
const MAX_INLINE_IMAGE_URL_LENGTH = 1_400_000;

function validateMessageContent(content, index) {
  if (typeof content === 'string') return { valid: Boolean(content.trim()), characters: content.length, errors: [] };
  if (!Array.isArray(content) || !content.length) return { valid: false, characters: 0, errors: [`messages[${index}] has an invalid role or content`] };
  const errors = [];
  let characters = 0;
  for (const [partIndex, part] of content.entries()) {
    if (!part || typeof part !== 'object' || typeof part.type !== 'string') {
      errors.push(`messages[${index}].content[${partIndex}] is malformed`);
      continue;
    }
    if (part.type === 'text') {
      if (typeof part.text !== 'string' || !part.text.trim()) errors.push(`messages[${index}].content[${partIndex}] text is invalid`);
      else characters += part.text.length;
      continue;
    }
    if (part.type === 'image_url') {
      const url = part.image_url?.url;
      if (typeof url !== 'string' || url.length > MAX_INLINE_IMAGE_URL_LENGTH || !DATA_IMAGE_PATTERN.test(url)) {
        errors.push(`messages[${index}].content[${partIndex}] must be a bounded base64 data image URL`);
      }
      continue;
    }
    errors.push(`messages[${index}].content[${partIndex}] type is not supported`);
  }
  return { valid: errors.length === 0 && (characters > 0 || content.some((part) => part?.type === 'image_url')), characters, errors };
}

function validateInferenceRequest(body) {
  const errors = [];
  if (!body || typeof body !== 'object') errors.push('body must be an object');
  const messages = body?.messages;
  if (!Array.isArray(messages) || !messages.length || messages.length > MAX_MESSAGES) errors.push(`messages must contain 1-${MAX_MESSAGES} items`);
  let characters = 0;
  for (const [index, message] of (messages || []).entries()) {
    if (!message || !['system', 'user', 'assistant'].includes(message.role)) {
      errors.push(`messages[${index}] has an invalid role or content`);
      continue;
    }
    const content = validateMessageContent(message.content, index);
    if (!content.valid) errors.push(...content.errors);
    characters += content.characters;
  }
  if (characters > MAX_CONTEXT_CHARACTERS) errors.push(`context exceeds ${MAX_CONTEXT_CHARACTERS} characters`);
  if (body?.model !== undefined && (typeof body.model !== 'string' || body.model.length > 160)) errors.push('model is invalid');
  if (body?.stream !== undefined && typeof body.stream !== 'boolean') errors.push('stream must be boolean');
  if (body?.temperature !== undefined && (!Number.isFinite(body.temperature) || body.temperature < 0 || body.temperature > 2)) errors.push('temperature must be between 0 and 2');
  if (body?.max_tokens !== undefined && (!Number.isInteger(body.max_tokens) || body.max_tokens < 1 || body.max_tokens > 4096)) errors.push('max_tokens must be an integer between 1 and 4096');
  return { valid: errors.length === 0, errors, characters };
}

function validateRemoteResponse(payload) {
  const content = payload?.choices?.[0]?.message?.content;
  if (typeof content !== 'string' || !content.trim()) return { valid: false, error: 'upstream response contained no assistant text' };
  if (content.length > 20_000) return { valid: false, error: 'upstream response exceeded the 20,000 character limit' };
  return { valid: true, content };
}

async function serveInference(request, response) {
  const pathname = String(request.url || '').split('?')[0];
  const config = remoteConfig();
  if (pathname === '/api/inference/health' && request.method === 'GET') {
    return json(response, 200, { configured: config.configured, model: config.configured ? config.model : null, auth: 'server-managed', endpointConfigured: Boolean(config.endpoint) });
  }
  if (pathname !== '/api/inference' || request.method !== 'POST') return json(response, 405, { error: 'method not allowed' }, { Allow: 'GET, POST' });
  const rate = rateAllowed(requestIdentity(request), config.limit);
  if (!rate.allowed) return json(response, 429, { error: 'rate limit exceeded', retryAfterMs: Math.max(0, rate.resetAt - Date.now()) }, { 'Retry-After': String(Math.ceil((rate.resetAt - Date.now()) / 1000)) });
  let body;
  try {
    body = await readBody(request);
  } catch (error) {
    return json(response, error.statusCode || 400, { error: error.message });
  }
  const validation = validateInferenceRequest(body);
  if (!validation.valid) return json(response, 400, { error: 'request validation failed', details: validation.errors });
  if (!config.configured) return json(response, 503, { error: 'server-managed provider is not configured', auth: 'server-managed' });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.timeoutMs);
  const abortOnDisconnect = () => controller.abort();
  request.on('aborted', abortOnDisconnect);
  response.on('close', abortOnDisconnect);
  try {
    const upstream = await fetch(remoteChatUrl(config.endpoint), {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${config.key}`, 'user-agent': 'AETHER-server-gateway' },
      body: JSON.stringify({ ...body, model: config.model }),
      signal: controller.signal
    });
    if (!upstream.ok) {
      clearTimeout(timer);
      return json(response, upstream.status >= 500 ? 502 : upstream.status, { error: 'upstream provider request failed', upstreamStatus: upstream.status });
    }
    if (body.stream) {
      response.writeHead(200, { ...securityHeaders, 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-RateLimit-Remaining': String(rate.remaining) });
      if (!upstream.body) throw new Error('upstream stream body is unavailable');
      for await (const chunk of upstream.body) response.write(chunk);
      response.end();
      clearTimeout(timer);
      return;
    }
    const payload = await upstream.json();
    const remoteValidation = validateRemoteResponse(payload);
    clearTimeout(timer);
    if (!remoteValidation.valid) return json(response, 502, { error: remoteValidation.error });
    return json(response, 200, { id: payload.id || null, object: 'chat.completion', model: payload.model || body.model || config.model, choices: [{ index: 0, message: { role: 'assistant', content: remoteValidation.content }, finish_reason: payload.choices?.[0]?.finish_reason || null }], usage: payload.usage || null }, { 'X-RateLimit-Remaining': String(rate.remaining) });
  } catch (error) {
    clearTimeout(timer);
    const timeout = error?.name === 'AbortError';
    if (!response.headersSent) return json(response, timeout ? 504 : 502, { error: timeout ? 'upstream provider timed out or the client disconnected' : 'upstream provider is unavailable' });
    response.destroy();
  } finally {
    clearTimeout(timer);
    request.off('aborted', abortOnDisconnect);
    response.off('close', abortOnDisconnect);
  }
}

async function serve(request, response) {
  const pathname = String(request.url || '').split('?')[0];
  if (pathname === '/api/health' && request.method === 'GET') {
    const config = remoteConfig();
    return json(response, 200, {
      service: 'aether-local-runtime',
      status: 'ok',
      version: process.env.AETHER_BUILD_VERSION || '0.1.0',
      commit: process.env.AETHER_BUILD_COMMIT || null,
      uptimeMs: Math.max(0, Date.now() - SERVER_STARTED_AT),
      remoteProvider: { configured: config.configured, auth: 'server-managed' },
      browserPersistence: 'client-managed',
      transport: 'same-origin-only'
    });
  }
  if (pathname.startsWith('/api/inference')) return serveInference(request, response);
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.writeHead(405, { ...securityHeaders, Allow: 'GET, HEAD' });
    response.end('Method not allowed');
    return;
  }

  let filePath = safePath(request.url || '/');
  if (!filePath) {
    response.writeHead(403, securityHeaders);
    response.end('Forbidden');
    return;
  }

  try {
    const info = await stat(filePath);
    if (info.isDirectory()) filePath = join(filePath, 'index.html');
  } catch {
    // The app is a client-side shell. Fall back to index.html for unknown routes.
    filePath = join(root, 'index.html');
  }

  try {
    const body = await readFile(filePath);
    const contentType = mime[extname(filePath)] || 'application/octet-stream';
    response.writeHead(200, { ...securityHeaders, 'Content-Type': contentType, 'Cache-Control': 'no-cache' });
    if (request.method === 'HEAD') response.end();
    else response.end(body);
  } catch (error) {
    response.writeHead(error.code === 'ENOENT' ? 404 : 500, { ...securityHeaders, 'Content-Type': 'text/plain; charset=utf-8' });
    response.end(error.code === 'ENOENT' ? 'Not found' : 'Server error');
  }
}

const server = createServer(serve);
server.listen(port, host, () => {
  console.log(`AETHER listening on http://${host}:${port}`);
});
