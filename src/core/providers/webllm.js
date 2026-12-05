import { createAbortError } from '../context.js';

export const DEFAULT_WEBLLM_MODEL = 'Llama-3.2-1B-Instruct-q4f16_1-MLC';
export const WEBLLM_MODULE_URL = '/node_modules/@mlc-ai/web-llm/lib/index.js';

function runtimeResources(adapter = null) {
  const memory = globalThis.navigator?.deviceMemory;
  const performanceMemory = globalThis.performance?.memory;
  return {
    deviceMemoryGB: Number.isFinite(memory) ? memory : null,
    jsHeapLimitBytes: Number.isFinite(performanceMemory?.jsHeapSizeLimit) ? performanceMemory.jsHeapSizeLimit : null,
    jsHeapUsedBytes: Number.isFinite(performanceMemory?.usedJSHeapSize) ? performanceMemory.usedJSHeapSize : null,
    gpuLimits: adapter?.limits ? {
      maxBufferSize: adapter.limits.maxBufferSize,
      maxStorageBufferBindingSize: adapter.limits.maxStorageBufferBindingSize,
      maxComputeWorkgroupsPerDimension: adapter.limits.maxComputeWorkgroupsPerDimension
    } : null
  };
}

function contentFromChunk(chunk) {
  return chunk?.choices?.[0]?.delta?.content || '';
}

export function createWebLLMImplementation({ moduleUrl = WEBLLM_MODULE_URL } = {}) {
  let webllm = null;
  let engine = null;
  let loadedModelId = null;
  let currentRequest = null;
  let loadCancelled = false;
  let lastProbe = null;

  async function discoverModule() {
    webllm ||= await import(moduleUrl);
    return webllm;
  }

  return {
    id: 'webllm',

    health() {
      return {
        browser: typeof window !== 'undefined',
        webgpu: Boolean(globalThis.navigator?.gpu),
        loadedModelId,
        ready: Boolean(engine && loadedModelId),
        lastProbe
      };
    },

    async probe() {
      if (typeof window === 'undefined') {
        lastProbe = { ok: false, reason: 'browser runtime is unavailable' };
        return lastProbe;
      }
      if (!globalThis.navigator?.gpu) {
        lastProbe = { ok: false, reason: 'WebGPU API is unavailable', resources: runtimeResources() };
        return lastProbe;
      }
      try {
        const adapter = await globalThis.navigator.gpu.requestAdapter({ powerPreference: 'low-power' });
        if (!adapter) {
          lastProbe = { ok: false, reason: 'WebGPU adapter could not be requested', resources: runtimeResources() };
          return lastProbe;
        }
        lastProbe = {
          ok: true,
          adapterName: adapter.name || adapter.info?.device || 'unknown adapter',
          vendor: adapter.info?.vendor || null,
          architecture: adapter.info?.architecture || null,
          description: adapter.info?.description || null,
          resources: runtimeResources(adapter)
        };
        return lastProbe;
      } catch (error) {
        lastProbe = { ok: false, reason: error?.message || String(error), resources: runtimeResources() };
        return lastProbe;
      }
    },

    async listModels() {
      const runtime = await discoverModule();
      return (runtime.prebuiltAppConfig?.model_list || []).map((model) => ({
        id: model.model_id,
        model: model.model,
        modelLib: model.model_lib,
        vramRequiredMB: model.vram_required_MB ?? null,
        lowResource: model.low_resource_required === true,
        contextWindow: model.overrides?.context_window_size ?? null
      }));
    },

    async load({ modelId = DEFAULT_WEBLLM_MODEL, signal, onProgress } = {}) {
      const probe = await this.probe();
      if (!probe.ok) throw new Error(probe.reason);
      if (signal?.aborted) throw createAbortError('model load cancelled');
      if (engine && loadedModelId === modelId) return { modelId, runtime: 'webgpu', packageUrl: moduleUrl, health: this.health(), resources: runtimeResources(), reused: true };
      if (engine && loadedModelId !== modelId) {
        await engine.unload?.();
        engine = null;
        loadedModelId = null;
      }
      loadCancelled = false;
      const runtime = await discoverModule();
      const available = runtime.prebuiltAppConfig?.model_list?.some((model) => model.model_id === modelId);
      if (!available) throw new Error(`WebLLM model is not in the installed prebuilt catalogue: ${modelId}`);
      const abortLoad = () => { loadCancelled = true; };
      signal?.addEventListener('abort', abortLoad, { once: true });
      try {
        onProgress?.({ phase: 'initialising', progress: 0, modelId, resources: runtimeResources() });
        const candidateEngine = await runtime.CreateMLCEngine(modelId, {
          initProgressCallback: (progress) => onProgress?.({ phase: 'downloading', modelId, ...progress, resources: runtimeResources() })
        });
        if (loadCancelled || signal?.aborted) {
          await candidateEngine.unload?.();
          throw createAbortError('model load cancelled');
        }
        engine = candidateEngine;
        loadedModelId = modelId;
        const resources = runtimeResources();
        onProgress?.({ phase: 'ready', progress: 1, modelId, resources });
        return { modelId, runtime: 'webgpu', packageUrl: moduleUrl, health: this.health(), probe, resources };
      } finally {
        signal?.removeEventListener('abort', abortLoad);
      }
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
          return { text, usage: null, provider: 'webllm', modelId: loadedModelId, streamed: true, resources: runtimeResources() };
        }
        const completion = await engine.chat.completions.create(payload);
        return { text: completion.choices?.[0]?.message?.content || '', usage: completion.usage || null, provider: 'webllm', modelId: loadedModelId, streamed: false, resources: runtimeResources() };
      } finally {
        currentRequest = null;
      }
    },

    async cancel() {
      if (!engine || !currentRequest) return false;
      await engine.interruptGenerate();
      return true;
    },

    async cancelLoad() {
      loadCancelled = true;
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
