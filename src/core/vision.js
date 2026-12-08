import { createId, nowIso } from './id.js';

export const VISION_TASKS = Object.freeze(['image-description', 'screenshot-understanding', 'object-recognition', 'scene-recognition', 'visual-question-answering']);
export const VISION_IMAGE_TYPES = Object.freeze(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
export const MAX_VISION_IMAGE_BYTES = 8_000_000;

function emitEvent(onEvent, type, payload = {}, options = {}) {
  onEvent?.(type, payload, options);
}

export function validateImageInput(input, { maxBytes = MAX_VISION_IMAGE_BYTES } = {}) {
  const mimeType = String(input?.type || input?.mimeType || '').toLowerCase();
  const size = Number(input?.size);
  const errors = [];
  if (!VISION_IMAGE_TYPES.includes(mimeType)) errors.push('image type is not supported');
  if (!Number.isFinite(size) || size <= 0) errors.push('image size is unavailable');
  if (Number.isFinite(size) && size > maxBytes) errors.push(`image exceeds the ${Math.round(maxBytes / 1_000_000)} MB limit`);
  return { valid: errors.length === 0, errors, mimeType, size: Number.isFinite(size) ? size : null };
}

export function isVisualAnalyzer(analyzer) {
  const available = typeof analyzer?.isAvailable === 'function' ? analyzer.isAvailable() : true;
  return Boolean(analyzer
    && available
    && typeof analyzer.analyze === 'function'
    && (analyzer.modality === 'vision' || analyzer.inputModality === 'image' || analyzer.inputModalities?.includes?.('image')));
}

export function describeVisionCapabilities({ analyzer = null, camera = false } = {}) {
  const analyzerAvailable = isVisualAnalyzer(analyzer);
  return {
    cameraInput: Boolean(camera),
    imageInput: true,
    analyzer: analyzerAvailable,
    tasks: analyzerAvailable ? [...VISION_TASKS] : [],
    status: analyzerAvailable ? 'ready-for-explicit-analysis' : 'capture-and-stage-only',
    claim: analyzerAvailable ? 'A real analyzer is registered; result evidence is still required per request.' : 'No visual analyzer is installed; capture and staging do not imply visual understanding.'
  };
}

export class VisionController {
  constructor({ analyzer = null, onEvent } = {}) {
    this.analyzer = analyzer;
    this.onEvent = onEvent;
    this.status = 'unavailable';
    this.staged = null;
    this.stagedInput = null;
    this.lastResult = null;
    this.lastError = null;
  }

  capabilities({ camera = false } = {}) {
    return describeVisionCapabilities({ analyzer: this.analyzer, camera });
  }

  stage(input, { source = 'user-selected-image' } = {}) {
    const validation = validateImageInput(input);
    if (!validation.valid) {
      this.status = 'failed';
      this.lastError = validation.errors.join('; ');
      emitEvent(this.onEvent, 'vision.input_rejected', { reason: this.lastError, type: validation.mimeType || null, size: validation.size }, { source: 'vision', status: 'failed' });
      return { ok: false, status: this.status, error: this.lastError };
    }
    this.stagedInput = input;
    this.staged = {
      id: createId('image'),
      name: String(input?.name || 'selected image'),
      type: validation.mimeType,
      size: validation.size,
      source,
      stagedAt: nowIso()
    };
    this.status = 'staged';
    this.lastResult = null;
    this.lastError = null;
    emitEvent(this.onEvent, 'vision.input_staged', { image_id: this.staged.id, type: this.staged.type, size: this.staged.size, source }, { source: 'vision', status: 'staged' });
    return { ok: true, status: this.status, image: { ...this.staged } };
  }

  clear() {
    const imageId = this.staged?.id || null;
    this.staged = null;
    this.stagedInput = null;
    this.status = 'unavailable';
    this.lastResult = null;
    this.lastError = null;
    emitEvent(this.onEvent, 'vision.input_cleared', { image_id: imageId }, { source: 'vision', status: 'cleared' });
  }

  async analyze(input = this.stagedInput || this.staged, { task = 'image-description', signal } = {}) {
    if (!VISION_TASKS.includes(task)) return { ok: false, status: 'failed', error: 'unsupported vision task' };
    const validation = validateImageInput(input);
    if (!validation.valid) {
      this.status = 'failed';
      this.lastError = validation.errors.join('; ');
      emitEvent(this.onEvent, 'vision.analysis_failed', { reason: this.lastError, task }, { source: 'vision', status: 'failed' });
      return { ok: false, status: this.status, error: this.lastError };
    }
    if (!isVisualAnalyzer(this.analyzer)) {
      this.status = 'unavailable';
      this.lastError = this.analyzer && typeof this.analyzer.isAvailable === 'function' && !this.analyzer.isAvailable()
        ? 'visual analyzer is unavailable under the current permission or network policy'
        : this.analyzer ? 'registered analyzer does not declare image input' : 'no real visual analyzer is installed';
      emitEvent(this.onEvent, 'vision.analysis_unavailable', { task, reason: this.lastError, text_only_inference_blocked: true }, { source: 'vision', status: 'unavailable' });
      return { ok: false, status: this.status, error: this.lastError, visualUnderstanding: false };
    }
    if (signal?.aborted) return { ok: false, status: 'cancelled', cancelled: true, error: 'vision analysis cancelled' };
    this.status = 'processing';
    this.lastError = null;
    emitEvent(this.onEvent, 'vision.analysis_started', { task, image_id: this.staged?.id || null }, { source: 'vision', status: 'processing' });
    try {
      const result = await this.analyzer.analyze(input, { task, signal });
      if (signal?.aborted) return { ok: false, status: 'cancelled', cancelled: true, error: 'vision analysis cancelled' };
      if (!result || typeof result !== 'object') throw new Error('visual analyzer returned no structured result');
      const visualResult = result.visualUnderstanding === true
        && (result.inputModality === 'image' || result.modality === 'vision' || result.genuine === true)
        && result.fallback !== true;
      if (!visualResult) throw new Error('visual analyzer returned no verifiable image-understanding provenance');
      this.status = 'observed';
      this.lastResult = result;
      emitEvent(this.onEvent, 'vision.analysis_completed', { task, image_id: this.staged?.id || null, visual_understanding: true, genuine: result.genuine === true, fallback: result.fallback === true }, { source: 'vision', status: 'observed' });
      return { ok: true, status: this.status, result, visualUnderstanding: true };
    } catch (error) {
      this.status = error?.name === 'AbortError' ? 'cancelled' : 'failed';
      this.lastError = error?.message || String(error);
      emitEvent(this.onEvent, 'vision.analysis_failed', { task, reason: this.lastError }, { source: 'vision', status: this.status });
      return { ok: false, status: this.status, cancelled: this.status === 'cancelled', error: this.lastError };
    }
  }
}
