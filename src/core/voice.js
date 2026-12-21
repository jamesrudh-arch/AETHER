import { nowIso } from './id.js';

export const DEFAULT_SPEECH_RATE = 0.98;
export const SPEECH_RATE_MIN = 0.5;
export const SPEECH_RATE_MAX = 2;
export const SPEECH_RATE_STEP = 0.05;
export const DEFAULT_SPEECH_VOLUME = 1;

export function normalizeSpeechVolume(value, fallback = DEFAULT_SPEECH_VOLUME) {
  const numeric = Number(value);
  const selected = Number.isFinite(numeric) ? numeric : Number(fallback);
  return Math.min(1, Math.max(0, Number.isFinite(selected) ? selected : DEFAULT_SPEECH_VOLUME));
}

export function normalizeSpeechRate(value, fallback = DEFAULT_SPEECH_RATE) {
  const numeric = Number(value);
  const safeFallback = Number.isFinite(Number(fallback)) ? Number(fallback) : DEFAULT_SPEECH_RATE;
  const selected = Number.isFinite(numeric) ? numeric : safeFallback;
  return Math.min(SPEECH_RATE_MAX, Math.max(SPEECH_RATE_MIN, selected));
}

export function describeSpeechCapabilities({ recognition = false, synthesis = false } = {}) {
  return {
    recognition: {
      available: Boolean(recognition),
      processing: recognition ? 'browser-vendor-managed' : 'unavailable',
      offline: 'unverified'
    },
    synthesis: {
      available: Boolean(synthesis),
      processing: synthesis ? 'browser-vendor-managed' : 'unavailable',
      offline: 'unverified'
    },
    privacy: 'Browser speech APIs may send audio or text to a browser/vendor service; AETHER does not assume local processing.'
  };
}

export function speechCapabilityStatus({ recognition = false, synthesis = false } = {}) {
  if (!recognition && !synthesis) return 'unavailable';
  if (recognition && synthesis) return 'available-browser-apis';
  return 'partial-browser-api';
}

export class BrowserVoiceController {
  constructor({ onEvent, onTranscript, onStateChange, speechRate = DEFAULT_SPEECH_RATE, speechVolume = DEFAULT_SPEECH_VOLUME } = {}) {
    this.onEvent = onEvent;
    this.onTranscript = onTranscript;
    this.onStateChange = onStateChange;
    this.recognition = null;
    this.recognitionActive = false;
    this.speechSupported = false;
    this.synthesisSupported = typeof window !== 'undefined' && typeof window.speechSynthesis?.speak === 'function' && typeof (window.SpeechSynthesisUtterance || globalThis.SpeechSynthesisUtterance) === 'function';
    this.lastRecognitionError = null;
    this.lastSpeechError = null;
    this.microphonePermission = 'not-requested';
    this.recognitionSessionId = null;
    this.recognitionTranscriptCount = 0;
    this.speaking = false;
    this.speechQueued = false;
    this.abortSpeech = false;
    this.muted = false;
    this.speechRate = normalizeSpeechRate(speechRate);
    this.speechVolume = normalizeSpeechVolume(speechVolume);
    this.voiceOptions = [];
    this.voiceRefresh = null;
    this.setupRecognition();
    this.loadVoices();
    void this.refreshMicrophonePermission();
  }

  emit(type, payload = {}, options = {}) {
    this.onEvent?.(type, payload, options);
  }

  getCapabilities() {
    return {
      speech: describeSpeechCapabilities({ recognition: this.speechSupported, synthesis: this.synthesisSupported }),
      microphonePermission: this.microphonePermission,
      recognitionSessionId: this.recognitionSessionId,
      recognitionTranscriptCount: this.recognitionTranscriptCount,
      muted: this.muted,
      speechRate: this.speechRate,
      speechVolume: this.speechVolume,
      recognitionError: this.lastRecognitionError,
      speechError: this.lastSpeechError
    };
  }

  setSpeechRate(value) {
    this.speechRate = normalizeSpeechRate(value);
    return this.speechRate;
  }

  setSpeechVolume(value) {
    this.speechVolume = normalizeSpeechVolume(value);
    return this.speechVolume;
  }

  setMuted(muted = true, reason = 'user-control') {
    const next = Boolean(muted);
    if (next === this.muted) return this.muted;
    this.muted = next;
    if (next && this.recognitionActive) this.stopListening();
    this.emit('microphone.mute_changed', { muted: this.muted, reason }, { source: 'microphone', status: this.muted ? 'muted' : 'unmuted' });
    return this.muted;
  }

  toggleMuted(reason = 'user-control') {
    return this.setMuted(!this.muted, reason);
  }

  async refreshMicrophonePermission() {
    try {
      const permissions = globalThis.navigator?.permissions;
      if (!permissions || typeof permissions.query !== 'function') return this.microphonePermission;
      const status = await permissions.query({ name: 'microphone' });
      this.microphonePermission = status.state || 'unknown';
      status.addEventListener?.('change', () => {
        this.microphonePermission = status.state || 'unknown';
        this.emit('system.permission_state', { resource: 'microphone', state: this.microphonePermission }, { source: 'microphone', status: this.microphonePermission });
      });
    } catch {
      // Safari and some Chromium permission implementations reject this query.
      // The recognition start/error events remain the authoritative boundary.
      this.microphonePermission = 'unavailable-to-query';
    }
    return this.microphonePermission;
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
      this.lastRecognitionError = null;
      this.microphonePermission = 'granted-for-session';
      this.recognitionSessionId = `speech_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      this.recognitionTranscriptCount = 0;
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
      if (interim) this.emit('transcript.partial', { text: interim, session_id: this.recognitionSessionId }, { source: 'microphone', confidence: 0.7, status: 'partial' });
      if (finalText.trim()) {
        this.recognitionTranscriptCount += 1;
        this.emit('transcript.final', { text: finalText.trim(), session_id: this.recognitionSessionId }, { source: 'microphone', confidence: 0.86 });
        this.onTranscript?.(finalText.trim());
      }
    };
    this.recognition.onnomatch = () => {
      this.lastRecognitionError = 'no-match';
      this.emit('system.resource_warning', { resource: 'speech-recognition', reason: 'no-match' }, { source: 'microphone', confidence: 1, status: 'no-match' });
    };
    this.recognition.onerror = (event) => {
      this.recognitionActive = false;
      this.lastRecognitionError = event.error || 'unknown-recognition-error';
      const recoverable = ['aborted', 'no-speech', 'audio-capture'].includes(this.lastRecognitionError);
      const denied = ['not-allowed', 'service-not-allowed'].includes(this.lastRecognitionError);
      if (denied) this.microphonePermission = 'denied';
      this.emit('system.resource_warning', { resource: 'speech-recognition', error: this.lastRecognitionError, recoverable, denied }, { source: 'microphone', confidence: 1, status: denied ? 'denied' : recoverable ? 'recoverable' : 'failed' });
      this.onStateChange?.(recoverable ? 'IDLE' : denied ? 'UNAVAILABLE' : 'ERROR');
    };
    this.recognition.onend = () => {
      this.recognitionActive = false;
      this.emit('audio.speech_detected', { active: false, session_id: this.recognitionSessionId }, { source: 'microphone' });
      this.emit('audio.stopped', { session_id: this.recognitionSessionId, transcript_count: this.recognitionTranscriptCount }, { source: 'microphone' });
      if (!this.lastRecognitionError || ['aborted', 'no-speech', 'audio-capture', 'no-match'].includes(this.lastRecognitionError)) this.onStateChange?.('IDLE');
    };
  }

  loadVoices() {
    if (!this.synthesisSupported || typeof window.speechSynthesis.getVoices !== 'function') return;
    this.voiceRefresh = () => {
      this.voiceOptions = window.speechSynthesis.getVoices();
    };
    this.voiceRefresh();
    window.speechSynthesis.addEventListener?.('voiceschanged', this.voiceRefresh);
  }

  startListening() {
    void this.refreshMicrophonePermission();
    if (this.muted) {
      this.emit('system.resource_warning', { resource: 'speech-recognition', reason: 'microphone is muted' }, { source: 'microphone', status: 'muted' });
      return { ok: false, reason: 'muted' };
    }
    if (!this.recognition) {
      this.emit('system.resource_warning', { resource: 'speech-recognition', reason: 'unsupported-by-browser' }, { source: 'microphone', status: 'blocked' });
      return { ok: false, reason: 'unsupported' };
    }
    if (this.recognitionActive) return { ok: true, alreadyActive: true };
    try {
      this.recognition.start();
      return { ok: true };
    } catch (error) {
      this.lastRecognitionError = error?.message || String(error);
      this.emit('system.resource_warning', { resource: 'speech-recognition', reason: this.lastRecognitionError }, { source: 'microphone', status: 'failed' });
      return { ok: false, reason: this.lastRecognitionError };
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
    const Utterance = window.SpeechSynthesisUtterance || globalThis.SpeechSynthesisUtterance;
    if (typeof Utterance !== 'function') {
      this.lastSpeechError = 'SpeechSynthesisUtterance is unavailable';
      this.emit('system.resource_warning', { resource: 'speech-synthesis', reason: this.lastSpeechError }, { source: 'speech-output', status: 'blocked' });
      return false;
    }
    const utterance = new Utterance(text);
    const selected = this.voiceOptions.find((voice) => voice.name === voiceName) || this.voiceOptions.find((voice) => voice.lang?.startsWith('en'));
    if (selected) utterance.voice = selected;
    utterance.rate = this.speechRate;
    utterance.volume = this.speechVolume;
    utterance.pitch = 1;
    this.lastSpeechError = null;
    this.abortSpeech = false;
    this.speechQueued = true;
    utterance.onstart = () => {
      this.speechQueued = false;
      this.speaking = true;
      this.onStateChange?.('SPEAKING');
      this.emit('avatar.state_changed', { state: 'SPEAKING' }, { source: 'speech-output' });
    };
    utterance.onend = () => {
      this.speechQueued = false;
      this.speaking = false;
      if (!this.abortSpeech) {
        this.emit('dialogue.speech_completed', { characters: text.length }, { source: 'speech-output' });
        this.onStateChange?.('IDLE');
      }
    };
    utterance.onerror = (event) => {
      this.speechQueued = false;
      this.speaking = false;
      this.lastSpeechError = event.error || 'unknown-speech-synthesis-error';
      this.emit('system.resource_warning', { resource: 'speech-synthesis', error: this.lastSpeechError }, { source: 'speech-output', status: 'failed' });
      this.onStateChange?.('ERROR');
    };
    try {
      window.speechSynthesis.speak(utterance);
    } catch (error) {
      this.speechQueued = false;
      this.lastSpeechError = error?.message || String(error);
      this.emit('system.resource_warning', { resource: 'speech-synthesis', reason: this.lastSpeechError }, { source: 'speech-output', status: 'failed' });
      return false;
    }
    this.emit('dialogue.speech_started', { characters: text.length, voice: selected?.name || 'browser default', timestamp_utc: nowIso() }, { source: 'speech-output' });
    return true;
  }

  cancelSpeech(reason = 'user-interruption') {
    if (!this.synthesisSupported || (!this.speaking && !this.speechQueued)) return false;
    this.abortSpeech = true;
    window.speechSynthesis.cancel();
    this.speechQueued = false;
    this.speaking = false;
    this.emit('dialogue.speech_cancelled', { reason }, { source: 'speech-output', status: 'cancelled' });
    this.emit('dialogue.interruption', { reason }, { source: 'microphone', status: 'observed' });
    this.onStateChange?.('INTERRUPTED');
    return true;
  }

  pauseForHiddenPage() {
    const hadRecognition = this.recognitionActive;
    const hadSpeech = this.speaking || this.speechQueued;
    if (hadRecognition) this.stopListening();
    if (hadSpeech) this.cancelSpeech('page-hidden');
    if (hadRecognition || hadSpeech) this.emit('audio.lifecycle_paused', { recognition: hadRecognition, speech: hadSpeech }, { source: 'page-lifecycle', status: 'paused' });
    return hadRecognition || hadSpeech;
  }

  destroy() {
    this.stopListening();
    this.cancelSpeech('runtime-destroyed');
    if (this.synthesisSupported && this.voiceRefresh) window.speechSynthesis.removeEventListener?.('voiceschanged', this.voiceRefresh);
    this.voiceRefresh = null;
  }
}
