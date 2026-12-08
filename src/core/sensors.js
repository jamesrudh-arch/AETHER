import { nowIso } from './id.js';
import { BrowserVoiceController } from './voice.js';

export class SensorController {
  constructor({ onEvent, onTranscript, onStateChange, speechRate, speechVolume } = {}) {
    this.onEvent = onEvent;
    this.stream = null;
    this.cameraActive = false;
    this.cameraFacingMode = 'user';
    this.voice = new BrowserVoiceController({
      onEvent: (type, payload, options) => this.emit(type, payload, options),
      onTranscript,
      onStateChange,
      speechRate,
      speechVolume
    });
  }

  get recognition() { return this.voice.recognition; }
  get recognitionActive() { return this.voice.recognitionActive; }
  get speechSupported() { return this.voice.speechSupported; }
  get synthesisSupported() { return this.voice.synthesisSupported; }
  get lastRecognitionError() { return this.voice.lastRecognitionError; }
  get lastSpeechError() { return this.voice.lastSpeechError; }
  get microphonePermission() { return this.voice.microphonePermission; }
  get speaking() { return this.voice.speaking; }
  get speechActive() { return this.voice.speaking || this.voice.speechQueued; }
  get microphoneMuted() { return this.voice.muted; }
  get cameraFacing() { return this.cameraFacingMode; }
  get speechRate() { return this.voice.speechRate; }
  get speechVolume() { return this.voice.speechVolume; }
  get voiceOptions() { return this.voice.voiceOptions; }

  emit(type, payload = {}, options = {}) {
    this.onEvent?.(type, payload, options);
  }

  getCapabilities() {
    return {
      ...this.voice.getCapabilities(),
      camera: {
        available: typeof globalThis.navigator?.mediaDevices?.getUserMedia === 'function',
        active: this.cameraActive,
        facingMode: this.cameraFacingMode,
        permission: this.cameraActive ? 'granted-for-session' : 'not-requested'
      }
    };
  }

  setSpeechRate(value) {
    return this.voice.setSpeechRate(value);
  }

  setSpeechVolume(value) {
    return this.voice.setSpeechVolume(value);
  }

  startListening() {
    return this.voice.startListening();
  }

  stopListening() {
    return this.voice.stopListening();
  }

  speak(text, voiceName = '') {
    return this.voice.speak(text, voiceName);
  }

  cancelSpeech(reason = 'user-interruption') {
    return this.voice.cancelSpeech(reason);
  }

  toggleMicrophoneMute(reason = 'user-control') {
    return this.voice.toggleMuted(reason);
  }

  pauseForHiddenPage(videoElement = null) {
    const voicePaused = this.voice.pauseForHiddenPage();
    if (this.cameraActive) {
      this.stopCamera(videoElement);
      this.emit('camera.lifecycle_paused', { reason: 'page-hidden' }, { source: 'page-lifecycle', status: 'paused' });
      return true;
    }
    return voicePaused;
  }

  async startCamera(videoElement, { facingMode = this.cameraFacingMode } = {}) {
    if (this.cameraActive) return { ok: true, alreadyActive: true, facingMode: this.cameraFacingMode };
    if (!globalThis.navigator?.mediaDevices?.getUserMedia) {
      this.emit('system.resource_warning', { resource: 'camera', reason: 'getUserMedia is unavailable' }, { source: 'camera', status: 'blocked' });
      return { ok: false, reason: 'unsupported' };
    }
    try {
      this.cameraFacingMode = facingMode === 'environment' ? 'environment' : 'user';
      this.stream = await globalThis.navigator.mediaDevices.getUserMedia({ video: { facingMode: this.cameraFacingMode, width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
      videoElement.srcObject = this.stream;
      await videoElement.play();
      this.cameraActive = true;
      this.emit('camera.permission_granted', { tracks: this.stream.getVideoTracks().length }, { source: 'camera' });
      this.emit('camera.preview_started', { width: videoElement.videoWidth || null, height: videoElement.videoHeight || null }, { source: 'camera', confidence: 1 });
      return { ok: true };
    } catch (error) {
      this.stream?.getTracks().forEach((track) => track.stop());
      this.stream = null;
      this.cameraActive = false;
      const status = error.name === 'NotAllowedError' ? 'denied' : 'failed';
      this.emit('system.resource_warning', { resource: 'camera', reason: error.message || error.name }, { source: 'camera', status });
      return { ok: false, reason: error.name || error.message };
    }
  }

  async switchCamera(videoElement) {
    if (!this.cameraActive) return { ok: false, reason: 'camera-not-active' };
    const nextFacingMode = this.cameraFacingMode === 'user' ? 'environment' : 'user';
    this.stopCamera(videoElement);
    const result = await this.startCamera(videoElement, { facingMode: nextFacingMode });
    this.emit('camera.switched', { facingMode: nextFacingMode, ok: result.ok }, { source: 'camera', status: result.ok ? 'observed' : 'failed' });
    return result;
  }

  stopCamera(videoElement) {
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = null;
    this.cameraActive = false;
    if (videoElement) videoElement.srcObject = null;
    this.emit('camera.stopped', {}, { source: 'camera' });
  }

  captureCameraSample(videoElement, canvasElement) {
    if (!this.cameraActive || !videoElement.videoWidth || !videoElement.videoHeight) return { ok: false, reason: 'camera-frame-not-ready' };
    const width = Math.min(videoElement.videoWidth, 640);
    const height = Math.round(width * (videoElement.videoHeight / videoElement.videoWidth));
    canvasElement.width = width;
    canvasElement.height = height;
    const context = canvasElement.getContext('2d');
    if (!context) return { ok: false, reason: 'canvas-2d-unavailable' };
    context.drawImage(videoElement, 0, 0, width, height);
    this.emit('camera.frame_available', { width, height, capturedAt: nowIso(), analysis: 'capture-only; no object model loaded' }, { source: 'camera', confidence: 1 });
    return { ok: true, width, height };
  }

  destroy() {
    this.voice.destroy();
    this.stopCamera();
  }
}
