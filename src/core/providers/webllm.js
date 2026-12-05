import { createAbortError } from '../context.js';

export const DEFAULT_WEBLLM_MODEL = 'Llama-3.2-1B-Instruct-q4f16_1-MLC';
export const WEBLLM_MODULE_URL = '/node_modules/@mlc-ai/web-llm/lib/index.js';

function checkBrowserSupport() {
  if (typeof window === 'undefined') throw new Error('WebLLM requires a browser runtime');
  if (!globalThis.navigator?.gpu) throw new Error('WebGPU is unavailable in this browser');
}

function contentFromChunk(chunk) {
  return chunk?.choices?.[0]?.delta?.content || '';
}

export function createWebLLMImplementation({ moduleUrl = WEBLLM_MODULE_URL } = {}) {
  let webllm = null;
  let engine = null;
  let loadedModelId = null;
  let currentRequest = null;

  return {
    id: 'webllm',

    health() {
      return {
        browser: typeof window !== 'undefined',
        webgpu: Boolean(globalThis.navigator?.gpu),
        loadedModelId,
        ready: Boolean(engine && loadedModelId)
      };
    },

    async load({ modelId = DEFAULT_WEBLLM_MODEL, signal, onProgress } = {}) {
      checkBrowserSupport();
      if (signal?.aborted) throw createAbortError('model load cancelled');
      if (engine && loadedModelId === modelId) return { modelId, runtime: 'webgpu', packageUrl: moduleUrl, health: this.health(), reused: true };
      if (engine && loadedModelId !== modelId) {
        await engine.unload?.();
        engine = null;
        loadedModelId = null;
      }
      webllm ||= await import(moduleUrl);
      if (signal?.aborted) throw createAbortError('model load cancelled');
      const available = webllm.prebuiltAppConfig?.model_list?.some((model) => model.model_id === modelId);
      if (!available) throw new Error(`WebLLM model is not in the installed prebuilt catalogue: ${modelId}`);
      onProgress?.({ phase: 'initialising', progress: 0, modelId });
      engine = await webllm.CreateMLCEngine(modelId, {
        initProgressCallback: (progress) => onProgress?.({ phase: 'downloading', modelId, ...progress })
      });
      loadedModelId = modelId;
      onProgress?.({ phase: 'ready', progress: 1, modelId });
      return { modelId, runtime: 'webgpu', packageUrl: moduleUrl, health: this.health() };
    },

    async generate(request, { modelId = loadedModelId, stream = false, onChunk, signal } = {}) {
      if (!engine || !loadedModelId) throw new Error('WebLLM model has not been loaded');
      if (modelId !== loadedModelId) throw new Error(`WebLLM model ${modelId} is not loaded`);
      if (signal?.aborted) throw createAbortError();
      currentRequest = { signal };
      const payload = {
        model: loadedModelId,
        messages: request.messages,
        temperature: request.temperature ?? 0.4,
        top_p: request.top_p ?? 0.9,
        max_tokens: request.maxTokens ?? 512,
        stream: Boolean(stream)
      };
      try {
        if (stream) {
          const chunks = await engine.chat.completions.create(payload);
          let text = '';
          for await (const chunk of chunks) {
            if (signal?.aborted) {
              await this.cancel();
              throw createAbortError();
            }
            const delta = contentFromChunk(chunk);
            if (delta) {
              text += delta;
              onChunk?.(delta, chunk);
            }
          }
          return { text, usage: null, provider: 'webllm', modelId: loadedModelId, streamed: true };
        }
        const completion = await engine.chat.completions.create(payload);
        return { text: completion.choices?.[0]?.message?.content || '', usage: completion.usage || null, provider: 'webllm', modelId: loadedModelId, streamed: false };
      } finally {
        currentRequest = null;
      }
    },

    async cancel() {
      if (!engine || !currentRequest) return false;
      await engine.interruptGenerate();
      return true;
    },

    async dispose() {
      await engine?.unload?.();
      engine = null;
      loadedModelId = null;
      currentRequest = null;
    }
  };
}
