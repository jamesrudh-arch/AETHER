import { createId, nowIso } from './id.js';

export const RUNTIME_CHANNEL_NAME = 'aether-local-runtime-v2';

/**
 * Small, deliberately optional cross-tab transport. It carries only local
 * runtime envelopes and never treats a remote tab as a trusted command
 * source. The store performs the merge and writes an audit event through its
 * normal state listener.
 */
export class RuntimeCoordinator {
  constructor({ channel = null, autoCreate = true, channelName = RUNTIME_CHANNEL_NAME, tabId = createId('tab'), onMessage } = {}) {
    this.tabId = tabId;
    this.channelName = channelName;
    this.channel = channel || (autoCreate ? createBrowserChannel(channelName) : null);
    this.onMessage = onMessage;
    this.closed = false;
    this.handleMessage = (event) => {
      const message = event?.data || event;
      if (!message || message.tabId === this.tabId || message.version !== 1) return;
      this.onMessage?.(message);
    };
    if (this.channel) {
      if ('onmessage' in this.channel) this.channel.onmessage = this.handleMessage;
      else this.channel.addEventListener?.('message', this.handleMessage);
    }
  }

  get enabled() {
    return Boolean(this.channel) && !this.closed;
  }

  publish(type, payload = {}) {
    if (!this.enabled || typeof this.channel.postMessage !== 'function') return false;
    this.channel.postMessage({ version: 1, type, tabId: this.tabId, sentAt: nowIso(), payload });
    return true;
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    if (this.channel) {
      if (this.channel.onmessage === this.handleMessage) this.channel.onmessage = null;
      this.channel.removeEventListener?.('message', this.handleMessage);
      this.channel.close?.();
    }
  }
}

export function createRuntimeCoordinator(options = {}) {
  return new RuntimeCoordinator(options);
}

function createBrowserChannel(channelName) {
  try {
    return typeof globalThis.BroadcastChannel === 'function' ? new globalThis.BroadcastChannel(channelName) : null;
  } catch {
    return null;
  }
}

export function mergeRuntimeSnapshots({ incoming, baseline, current, merge }) {
  if (typeof merge !== 'function') throw new TypeError('mergeRuntimeSnapshots requires a merge function');
  if (!incoming || typeof incoming !== 'object') return { changed: false, state: current };
  const next = merge(incoming, baseline, current);
  return { changed: JSON.stringify(next) !== JSON.stringify(current), state: next };
}
