import { nowIso } from './id.js';

export class SensorController {
  constructor({ onEvent, onTranscript, onStateChange }) {
    this.onEvent = onEvent;
    this.onTranscript = onTranscript;
    this.onStateChange = onStateChange;
    this.recognition = null;
    this.recognitionActive = false;
    this.speechSupported = false;
    this.synthesisSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;
    this.stream = null;
    this.cameraActive = false;
    this.speaking = false;
    this.abortSpeech = false;
    this.voiceOptions = [];
    this.setupRecognition();
    this.loadVoices();
  }

  emit(type, payload = {}, options = {}) {
    this.onEvent?.(type, payload, options);
  }

  setupRecognition() {
    if (typeof window === 'undefined') return;
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition) return;
    this.speechSupported = true;
    this.recognition = new Recognition();
    this.recognition.continuous = false;
    this.recognition.interimResults = true;
    this.recognition.lang = 'en-US';
    this.recognition.onstart = () => {
      this.recognitionActive = true;
      this.onStateChange?.('LISTENING');
      this.emit('audio.started', { mode: 'browser-speech-recognition' }, { source: 'microphone' });
      this.emit('audio.speech_detected', { active: true }, { source: 'microphone', confidence: 0.7 });
    };
    this.recognition.onresult = (event) => {
      let interim = '';
      let finalText = '';
      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        const transcript = event.results[index][0]?.transcript || '';
        if (event.results[index].isFinal) finalText += transcript;
        else interim += transcript;
      }
      if (interim) this.emit('transcript.partial', { text: interim }, { source: 'microphone', confidence: 0.7, status: 'partial' });
      if (finalText.trim()) {
        this.emit('transcript.final', { text: finalText.trim() }, { source: 'microphone', confidence: 0.86 });
        this.onTranscript?.(finalText.trim());
      }
    };
    this.recognition.onerror = (event) => {
      this.recognitionActive = false;
      this.emit('system.resource_warning', { resource: 'speech-recognition', error: event.error }, { source: 'microphone', confidence: 1, status: 'failed' });
      this.onStateChange?.('IDLE');
    };
    this.recognition.onend = () => {
      this.recognitionActive = false;
      this.emit('audio.speech_detected', { active: false }, { source: 'microphone' });
      this.onStateChange?.('IDLE');
    };
  }

  loadVoices() {
    if (!this.synthesisSupported) return;
    const refresh = () => {
      this.voiceOptions = window.speechSynthesis.getVoices();
    };
    refresh();
    window.speechSynthesis.addEventListener('voiceschanged', refresh);
  }

  startListening() {
    if (!this.recognition) {
      this.emit('system.resource_warning', { resource: 'speech-recognition', reason: 'unsupported-by-browser' }, { source: 'microphone', status: 'blocked' });
      return { ok: false, reason: 'unsupported' };
    }
    if (this.recognitionActive) return { ok: true, alreadyActive: true };
    try {
      this.recognition.start();
      return { ok: true };
    } catch (error) {
      this.emit('system.resource_warning', { resource: 'speech-recognition', reason: error.message }, { source: 'microphone', status: 'failed' });
      return { ok: false, reason: error.message };
    }
  }

  stopListening() {
    if (!this.recognition || !this.recognitionActive) return;
    this.recognition.stop();
  }

  speak(text, voiceName = '') {
    if (!this.synthesisSupported) {
      this.emit('system.resource_warning', { resource: 'speech-synthesis', reason: 'unsupported-by-browser' }, { source: 'speech-output', status: 'blocked' });
      return false;
    }
    this.cancelSpeech('replaced');
    const utterance = new SpeechSynthesisUtterance(text);
    const selected = this.voiceOptions.find((voice) => voice.name === voiceName) || this.voiceOptions.find((voice) => voice.lang?.startsWith('en'));
    if (selected) utterance.voice = selected;
    utterance.rate = 0.98;
    utterance.pitch = 1;
    this.abortSpeech = false;
    utterance.onstart = () => {
      this.speaking = true;
      this.onStateChange?.('SPEAKING');
      this.emit('avatar.state_changed', { state: 'SPEAKING' }, { source: 'speech-output' });
    };
    utterance.onend = () => {
      this.speaking = false;
      if (!this.abortSpeech) {
        this.emit('dialogue.speech_completed', { characters: text.length }, { source: 'speech-output' });
        this.onStateChange?.('IDLE');
      }
    };
    utterance.onerror = (event) => {
      this.speaking = false;
      this.emit('system.resource_warning', { resource: 'speech-synthesis', error: event.error }, { source: 'speech-output', status: 'failed' });
      this.onStateChange?.('ERROR');
    };
    window.speechSynthesis.speak(utterance);
    this.emit('dialogue.speech_started', { characters: text.length, voice: selected?.name || 'browser default', timestamp_utc: nowIso() }, { source: 'speech-output' });
    return true;
  }

  cancelSpeech(reason = 'user-interruption') {
    if (!this.synthesisSupported || !this.speaking) return false;
    this.abortSpeech = true;
    window.speechSynthesis.cancel();
    this.speaking = false;
    this.emit('dialogue.interruption', { reason }, { source: 'microphone', status: 'observed' });
    this.onStateChange?.('INTERRUPTED');
    return true;
  }

  async startCamera(videoElement) {
    if (!navigator.mediaDevices?.getUserMedia) {
      this.emit('system.resource_warning', { resource: 'camera', reason: 'getUserMedia is unavailable' }, { source: 'camera', status: 'blocked' });
      return { ok: false, reason: 'unsupported' };
    }
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
      videoElement.srcObject = this.stream;
      await videoElement.play();
      this.cameraActive = true;
      this.emit('camera.permission_granted', { tracks: this.stream.getVideoTracks().length }, { source: 'camera' });
      this.emit('camera.frame_available', { width: videoElement.videoWidth, height: videoElement.videoHeight }, { source: 'camera', confidence: 1 });
      return { ok: true };
    } catch (error) {
      const status = error.name === 'NotAllowedError' ? 'denied' : 'failed';
      this.emit('system.resource_warning', { resource: 'camera', reason: error.message || error.name }, { source: 'camera', status });
      return { ok: false, reason: error.name || error.message };
    }
  }

  stopCamera(videoElement) {
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = null;
    this.cameraActive = false;
    if (videoElement) videoElement.srcObject = null;
    this.emit('camera.stopped', {}, { source: 'camera' });
  }

  captureCameraSample(videoElement, canvasElement) {
    if (!this.cameraActive || !videoElement.videoWidth) return { ok: false, reason: 'camera-not-active' };
    const width = Math.min(videoElement.videoWidth, 640);
    const height = Math.round(width * (videoElement.videoHeight / videoElement.videoWidth));
    canvasElement.width = width;
    canvasElement.height = height;
    canvasElement.getContext('2d')?.drawImage(videoElement, 0, 0, width, height);
    this.emit('camera.frame_available', { width, height, capturedAt: nowIso(), analysis: 'capture-only; no object model loaded' }, { source: 'camera', confidence: 1 });
    return { ok: true, width, height };
  }

  destroy() {
    this.stopListening();
    this.cancelSpeech('runtime-destroyed');
    this.stopCamera();
  }
}
