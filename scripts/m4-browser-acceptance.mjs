#!/usr/bin/env node

/**
 * M4 browser/device acceptance harness.
 *
 * This is audit tooling only. It is not imported by the runtime and it never
 * changes M4 production behavior. A run is a PASS only when a real browser
 * executes the requested case; a missing browser/device is recorded as
 * BLOCKED, never substituted with fake-indexeddb or Node Web Crypto.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { chromium, firefox, webkit } from 'playwright';

const COMMIT = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const BASE_URL = process.env.M4_BASE_URL || 'http://127.0.0.1:4173';
const OUTPUT = process.env.M4_EVIDENCE_PATH || 'docs/M4_BROWSER_ACCEPTANCE_EVIDENCE.json';
const RUN_ID = process.env.M4_RUN_ID || `m4-browser-${Date.now()}`;
const RUN_DATE = process.env.M4_RUN_DATE || '2026-12-05';
const SCOPE_ID = 'local:m4-browser-acceptance';
const PAYLOAD_SENTINEL = 'm4-browser-acceptance-payload-must-not-be-raw';

const args = new Set(process.argv.slice(2));
const requestedCase = process.argv.find((value) => value.startsWith('--case='))?.slice('--case='.length) || 'all';
const requestedBrowser = process.env.M4_BROWSER || 'chromium';
const headless = process.env.M4_HEADLESS !== 'false';

function commandAvailable(command) {
  const result = spawnSync(command, ['--version'], { encoding: 'utf8' });
  return result.status === 0;
}

function browserInventory() {
  const launchers = { chromium, firefox, webkit };
  return Object.fromEntries(Object.entries(launchers).map(([name, launcher]) => {
    const executable = launcher.executablePath();
    return [name, { executable, available: existsSync(executable) }];
  }));
}

function deviceInventory() {
  const adb = commandAvailable('adb')
    ? spawnSync('adb', ['devices'], { encoding: 'utf8' }).stdout.trim()
    : null;
  const xcrun = commandAvailable('xcrun')
    ? spawnSync('xcrun', ['simctl', 'list', 'devices', 'available'], { encoding: 'utf8' }).stdout.trim()
    : null;
  return {
    adbInstalled: adb !== null,
    adbDevices: adb,
    xcrunInstalled: xcrun !== null,
    iosSimulatorInventory: xcrun,
    physicalIphone13Mini: false,
    physicalIphone16: false
  };
}

function browserBlockReason(inventory) {
  if (!inventory[requestedBrowser]?.available) {
    return `No Playwright ${requestedBrowser} executable is installed at ${inventory[requestedBrowser]?.executable || 'an unknown path'}. Install the exact approved browser runtime in the authorized environment; do not substitute fake-indexeddb.`;
  }
  return null;
}

function emptyCase(status, reason, extra = {}) {
  return { status, reason, ...extra };
}

async function safeCase(caseId, operation) {
  try {
    return await operation();
  } catch (error) {
    return {
      status: 'FAIL',
      caseId,
      error: String(error?.stack || error?.message || error),
      reason: 'The real browser launched but the acceptance case terminated unexpectedly; inspect the raw runner output before disposition.'
    };
  }
}

function recordSummary(raw, sentinel = PAYLOAD_SENTINEL) {
  const serialized = JSON.stringify(raw);
  return {
    schema: raw?.schema || null,
    schemaVersion: raw?.schemaVersion || null,
    recordId: raw?.recordId || null,
    state: raw?.state || null,
    keyId: raw?.keyId || null,
    keyGeneration: raw?.keyGeneration || null,
    persistedBytes: raw?.persistedBytes || null,
    recordDigest: raw?.recordDigest || null,
    hasFrame: Boolean(raw && Object.hasOwn(raw, 'frame')),
    hasAad: Boolean(raw && Object.hasOwn(raw, 'aad')),
    containsPayloadField: Boolean(raw && Object.hasOwn(raw, 'payload')),
    containsPlaintextSentinel: serialized.includes(sentinel),
    frameHeader: raw?.frame?.header || null
  };
}

async function openPage(context) {
  const page = await context.newPage();
  await page.goto(BASE_URL, { waitUntil: 'load' });
  return page;
}

async function createRecord(page, names, { faultInjector = false, durabilityMode = 'persistent-profile' } = {}) {
  return page.evaluate(async ({ names, scopeId, sentinel, faultInjector, durabilityMode }) => {
    const [{ IndexedDBSecureKeyStore }, { EncryptedAetherOutbox }] = await Promise.all([
      import('/src/core/secure-key-store.js'),
      import('/src/core/encrypted-outbox.js')
    ]);
    const keyStore = new IndexedDBSecureKeyStore({ indexedDB, cryptoImpl: globalThis.crypto, dbName: names.keyDb });
    const outbox = new EncryptedAetherOutbox({
      keyStore,
      deviceKeyId: names.keyId,
      scopeId,
      indexedDB,
      cryptoImpl: globalThis.crypto,
      dbName: names.outboxDb,
      durabilityMode,
      faultInjector: faultInjector
        ? async (point) => {
          if (point !== 'after-persist') return;
          globalThis.__m4AfterPersist = true;
          if (typeof globalThis.__m4AfterPersistSignal === 'function') await globalThis.__m4AfterPersistSignal();
          throw new Error('M4_INJECTED_INTERRUPTION_AFTER_PERSIST');
        }
        : null
    });
    const diagnostics = outbox.diagnostics();
    try {
      outbox.assertDurableProfile();
    } catch (error) {
      outbox.close();
      keyStore.close();
      return {
        result: null,
        raw: null,
        diagnostics,
        keyId: null,
        error: { name: error?.name || null, code: error?.code || null, category: error?.category || null, message: String(error?.message || error) }
      };
    }
    const created = await keyStore.createDeviceKey({
      deviceId: names.deviceId,
      keyId: names.keyId,
      scopeId
    });
    const result = await outbox.enqueue({
      recordId: names.recordId,
      recordType: 'browser-acceptance',
      payload: { sentinel, browserRun: true },
      metadata: { harness: 'm4-browser-acceptance', run: names.runId }
    });
    const raw = await outbox.inspectStoredRecord(names.recordId);
    outbox.close();
    keyStore.close();
    return { result, raw, diagnostics: outbox.diagnostics(), keyId: created.metadata.keyId };
  }, { names, scopeId: SCOPE_ID, sentinel: PAYLOAD_SENTINEL, faultInjector, durabilityMode });
}

async function readRecord(page, names, deviceKeyId, { durabilityMode = 'persistent-profile' } = {}) {
  return page.evaluate(async ({ names, scopeId, deviceKeyId, durabilityMode }) => {
    const [{ IndexedDBSecureKeyStore }, { EncryptedAetherOutbox }] = await Promise.all([
      import('/src/core/secure-key-store.js'),
      import('/src/core/encrypted-outbox.js')
    ]);
    const keyStore = new IndexedDBSecureKeyStore({ indexedDB, cryptoImpl: globalThis.crypto, dbName: names.keyDb });
    const outbox = new EncryptedAetherOutbox({
      keyStore,
      deviceKeyId,
      scopeId,
      indexedDB,
      cryptoImpl: globalThis.crypto,
      dbName: names.outboxDb,
      durabilityMode
    });
    const diagnostics = outbox.diagnostics();
    let result = null;
    let raw = null;
    let error = null;
    try {
      result = await outbox.read(names.recordId);
      raw = await outbox.inspectStoredRecord(names.recordId);
    } catch (failure) {
      error = { name: failure?.name || null, code: failure?.code || null, category: failure?.category || null, message: String(failure?.message || failure) };
    }
    outbox.close();
    keyStore.close();
    return { result, raw, diagnostics, error };
  }, { names, scopeId: SCOPE_ID, deviceKeyId, durabilityMode });
}

function namesFor(label) {
  const safe = `${RUN_ID}-${label}`.replace(/[^A-Za-z0-9._:-]/gu, '-');
  return {
    runId: RUN_ID,
    keyDb: `aether-m4-browser-key-${safe}`,
    outboxDb: `aether-m4-browser-outbox-${safe}`,
    deviceId: `m4-browser-${safe}`,
    keyId: `device:m4-browser-${safe}`,
    recordId: `m4-browser-record-${safe}`
  };
}

function filesystemSnapshot(path) {
  const result = spawnSync('df', ['-Pk', path], { encoding: 'utf8' });
  const output = String(result.stdout || '').trim();
  const line = output.split(/\r?\n/u).at(-1) || '';
  const fields = line.split(/\s+/u);
  return {
    ok: result.status === 0 && fields.length >= 6,
    path,
    filesystem: fields[0] || null,
    totalBytes: Number(fields[1] || 0) * 1024,
    usedBytes: Number(fields[2] || 0) * 1024,
    availableBytes: Number(fields[3] || 0) * 1024,
    capacity: fields[4] || null,
    mountedOn: fields.slice(5).join(' ') || null,
    raw: output,
    error: result.status === 0 ? null : String(result.stderr || `df exited ${result.status}`)
  };
}

function allocateOsPressure(path, before) {
  const configuredCap = Number(process.env.M4_EVICTION_MAX_PRESSURE_BYTES || 240 * 1024 * 1024);
  const reserveBytes = Number(process.env.M4_EVICTION_RESERVE_BYTES || 16 * 1024 * 1024);
  const targetFreeBytes = Number(process.env.M4_EVICTION_TARGET_FREE_BYTES || 0);
  const availableBytes = Number(before?.availableBytes || 0);
  const safetyFloorBytes = Math.max(targetFreeBytes, reserveBytes);
  const pressureBudget = Math.max(0, availableBytes - safetyFloorBytes);
  const targetBytes = Math.min(configuredCap, pressureBudget);
  if (!before?.ok || targetBytes < 1024 * 1024) {
    return { ok: false, path, targetBytes, reserveBytes, targetFreeBytes, safetyFloorBytes, method: null, before, error: 'controlled filesystem pressure could not reserve a safe allocation' };
  }
  const fallocate = spawnSync('fallocate', ['-l', String(targetBytes), path], { encoding: 'utf8' });
  if (fallocate.status === 0) return { ok: true, path, targetBytes, reserveBytes, targetFreeBytes, safetyFloorBytes, method: 'fallocate', stderr: String(fallocate.stderr || '') };
  const count = Math.floor(targetBytes / (1024 * 1024));
  const dd = spawnSync('dd', ['if=/dev/zero', `of=${path}`, 'bs=1M', `count=${count}`, 'conv=fsync'], { encoding: 'utf8' });
  return {
    ok: dd.status === 0,
    path,
    targetBytes: count * 1024 * 1024,
    reserveBytes,
    targetFreeBytes,
    safetyFloorBytes,
    method: 'dd-zero-fill',
    stderr: String(dd.stderr || fallocate.stderr || ''),
    error: dd.status === 0 ? null : `fallocate exited ${fallocate.status}; dd exited ${dd.status}`
  };
}

async function readOptionalFile(path) {
  try {
    return await readFile(path, 'utf8');
  } catch {
    return null;
  }
}

function attachBrowserProcessDiagnostics(context) {
  const chunks = [];
  const browserProcess = context.browser?.()?.process?.();
  for (const stream of [browserProcess?.stdout, browserProcess?.stderr]) {
    if (!stream) continue;
    stream.on('data', (chunk) => chunks.push(String(chunk)));
  }
  return {
    available: Boolean(browserProcess?.stdout || browserProcess?.stderr),
    read: () => chunks.join('')
  };
}

async function startCdpTrace(session) {
  if (!session) return { active: false, reason: 'CDP session unavailable for requested browser' };
  try {
    await session.send('Tracing.start', {
      categories: 'storage,quota,disk_cache,disabled-by-default-storage,disabled-by-default-quota',
      transferMode: 'ReturnAsStream'
    });
    return { active: true, categories: 'storage,quota,disk_cache,disabled-by-default-storage,disabled-by-default-quota' };
  } catch (error) {
    return { active: false, reason: String(error?.message || error) };
  }
}

async function stopCdpTrace(session, traceState) {
  if (!session || !traceState?.active) return { text: null, error: traceState?.reason || null };
  try {
    const completed = new Promise((resolve) => {
      session.once('Tracing.tracingComplete', (event) => resolve(event || {}));
    });
    await session.send('Tracing.end');
    const { stream } = await completed;
    if (!stream) return { text: null, error: 'Tracing completed without a readable stream' };
    let text = '';
    let eof = false;
    while (!eof) {
      const chunk = await session.send('IO.read', { handle: stream });
      text += chunk.data || '';
      eof = Boolean(chunk.eof);
    }
    await session.send('IO.close', { handle: stream }).catch(() => {});
    return { text, error: null };
  } catch (error) {
    return { text: null, error: String(error?.message || error) };
  }
}

function classifyTraceDiagnostic(traceText, origin) {
  if (!traceText) return { available: false, bytes: 0, attributable: false, originMentioned: false, excerpts: [] };
  let events = [];
  try {
    const parsed = JSON.parse(traceText);
    events = Array.isArray(parsed) ? parsed : (Array.isArray(parsed.traceEvents) ? parsed.traceEvents : []);
  } catch {
    return { available: true, bytes: Buffer.byteLength(traceText), attributable: false, originMentioned: false, excerpts: [] };
  }
  const relevant = events.filter((event) => /evict|eviction|storage pressure|quota manager|quota-manager/iu.test(JSON.stringify(event)));
  const originEvents = relevant.filter((event) => JSON.stringify(event).includes(origin));
  const attributable = originEvents.some((event) => {
    const serialized = JSON.stringify(event);
    return /evict|eviction/iu.test(serialized) && /origin|storage|quota|pressure/iu.test(serialized);
  });
  return {
    available: true,
    bytes: Buffer.byteLength(traceText),
    attributable,
    originMentioned: originEvents.length > 0,
    excerpts: relevant.slice(-20).map((event) => JSON.stringify(event))
  };
}

function classifyEvictionDiagnostic(logText, origin, traceText = null, processText = '') {
  const text = [String(logText || ''), String(processText || '')].filter(Boolean).join('\n');
  const excerpts = text.match(/[^\n]*(?:evict|eviction|storage pressure|quota manager|quota-manager)[^\n]*/giu) || [];
  const logOriginMentioned = excerpts.some((line) => line.includes(origin));
  const logAttributable = excerpts.some((line) => /evict|eviction/iu.test(line) && /origin|storage|quota|pressure/iu.test(line));
  const trace = classifyTraceDiagnostic(traceText, origin);
  return {
    available: logText !== null || processText.length > 0 || trace.available,
    bytes: Buffer.byteLength(text),
    origin,
    attributable: logAttributable || trace.attributable,
    originMentioned: logOriginMentioned || trace.originMentioned,
    processOutputAvailable: processText.length > 0,
    traceAvailable: trace.available,
    traceBytes: trace.bytes,
    traceAttributable: trace.attributable,
    traceOriginMentioned: trace.originMentioned,
    excerpts: [...excerpts.slice(-40), ...trace.excerpts].slice(-60)
  };
}

async function cdpUsageAndQuota(session, origin) {
  if (!session) return { available: false, reason: 'CDP session unavailable for requested browser' };
  try {
    return { available: true, ...(await session.send('Storage.getUsageAndQuota', { origin })) };
  } catch (error) {
    return { available: false, error: String(error?.message || error) };
  }
}

async function pageStorageSnapshot(page) {
  return page.evaluate(async () => {
    const estimate = navigator.storage?.estimate ? await navigator.storage.estimate() : null;
    let persisted = null;
    try { persisted = navigator.storage?.persisted ? await navigator.storage.persisted() : null; } catch { /* optional API */ }
    return { estimate, persisted };
  });
}

async function inspectOutboxWithoutKey(page, names) {
  return page.evaluate(async ({ names, scopeId }) => {
    const { EncryptedAetherOutbox } = await import('/src/core/encrypted-outbox.js');
    const keyStore = { loadKey: async () => ({ ok: false, status: 'missing', code: 'OUTBOX_KEY_MISSING' }) };
    const outbox = new EncryptedAetherOutbox({
      keyStore,
      deviceKeyId: names.keyId,
      scopeId,
      indexedDB,
      cryptoImpl: globalThis.crypto,
      dbName: names.outboxDb,
      durabilityMode: 'persistent-profile'
    });
    let result;
    let raw;
    try { result = await outbox.get(names.recordId); } catch (error) { result = { error: { name: error?.name || null, code: error?.code || null, category: error?.category || null, message: String(error?.message || error) } }; }
    try { raw = await outbox.inspectStoredRecord(names.recordId); } catch (error) { raw = { inspectionError: { name: error?.name || null, message: String(error?.message || error) } }; }
    outbox.close();
    return { result, raw };
  }, { names, scopeId: SCOPE_ID });
}

async function runB1(launcher) {
  const profile = join(tmpdir(), `${RUN_ID}-b1-profile`);
  const context = await launcher.launchPersistentContext(profile, { headless });
  const browserVersion = context.browser()?.version() || null;
  const names = namesFor('b1');
  try {
    let page = await openPage(context);
    const created = await createRecord(page, names);
    const initial = recordSummary(created.raw);
    await page.reload({ waitUntil: 'load' });
    const reload = await readRecord(page, names, created.keyId);
    const reloadSummary = recordSummary(reload.raw);
    await page.close();
    await context.close();

    const restarted = await launcher.launchPersistentContext(profile, { headless });
    const restartedPage = await openPage(restarted);
    const afterRestart = await readRecord(restartedPage, names, created.keyId);
    const restartSummary = recordSummary(afterRestart.raw);
    await restarted.close();
    const valid = initial.containsPlaintextSentinel === false
      && reloadSummary.containsPlaintextSentinel === false
      && restartSummary.containsPlaintextSentinel === false
      && restartSummary.keyGeneration === initial.keyGeneration
      && afterRestart.result.payload?.sentinel === PAYLOAD_SENTINEL;
    return {
      status: valid ? 'PASS' : 'FAIL',
      browser: requestedBrowser,
      browserVersion,
      profileMode: 'persistent-profile',
      origin: BASE_URL,
      recordId: names.recordId,
      initial: { raw: initial },
      afterReload: { raw: reloadSummary },
      afterContextRestart: { raw: restartSummary, payloadRecovered: afterRestart.result.payload?.sentinel === PAYLOAD_SENTINEL }
    };
  } catch (error) {
    try { await context.close(); } catch { /* best effort cleanup */ }
    return { status: 'FAIL', browser: requestedBrowser, browserVersion, error: String(error?.message || error) };
  }
}

async function runB2(launcher) {
  const browser = await launcher.launch({ headless });
  const names = namesFor('b2');
  try {
    const context = await browser.newContext();
    const page = await openPage(context);
    const first = await createRecord(page, names, { durabilityMode: 'ephemeral-only' });
    const firstStorage = await page.evaluate(() => ({ localStorageKeys: Object.keys(localStorage), sessionStorageKeys: Object.keys(sessionStorage) }));
    await context.close();
    const second = await browser.newContext();
    const secondPage = await openPage(second);
    const afterContextClose = await readRecord(secondPage, names, names.keyId, { durabilityMode: 'ephemeral-only' });
    await second.close();
    const policyRejected = first.error?.code === 'OUTBOX_DURABILITY_UNAVAILABLE';
    const reopenedRejected = afterContextClose.error?.code === 'OUTBOX_DURABILITY_UNAVAILABLE';
    const noFallback = first.diagnostics?.ordinaryPersistenceFallback === false
      && afterContextClose.diagnostics?.ordinaryPersistenceFallback === false
      && firstStorage.localStorageKeys.length === 0
      && firstStorage.sessionStorageKeys.length === 0;
    return {
      status: policyRejected && reopenedRejected && noFallback ? 'PASS' : 'FAIL',
      browser: requestedBrowser,
      browserVersion: browser.version(),
      profileMode: 'non-persistent-incognito-context',
      durabilityPolicy: 'persistent-profiles-only; ephemeral-only private mode is rejected before key/record persistence',
      origin: BASE_URL,
      observation: { first, firstStorage, afterContextClose },
      reason: policyRejected && reopenedRejected && noFallback
        ? 'The explicit persistent-profile-only policy rejected private/ephemeral outbox use before any key or record write; no ordinary persistence fallback was used and non-durability was surfaced as OUTBOX_DURABILITY_UNAVAILABLE.'
        : 'Private/ephemeral outbox use did not fail closed with the required no-fallback durability error.'
    };
  } finally {
    await browser.close();
  }
}

async function runB3(launcher) {
  const quotaProfileMarker = process.env.M4_QUOTA_PROFILE_MARKER;
  const quotaProfile = process.env.M4_QUOTA_PROFILE && quotaProfileMarker && existsSync(quotaProfileMarker)
    ? process.env.M4_QUOTA_PROFILE
    : null;
  const browserOrContext = quotaProfile
    ? await launcher.launchPersistentContext(quotaProfile, { headless })
    : await launcher.launch({ headless });
  const context = quotaProfile ? browserOrContext : await browserOrContext.newContext();
  const page = await openPage(context);
  const names = namesFor('b3');
  const targetBytes = Number(process.env.M4_QUOTA_TARGET_BYTES || (quotaProfile ? 512 * 1024 * 1024 : 64 * 1024 * 1024));
  try {
    const keySetup = await page.evaluate(async ({ names, scopeId }) => {
      const { IndexedDBSecureKeyStore } = await import('/src/core/secure-key-store.js');
      const keyStore = new IndexedDBSecureKeyStore({ indexedDB, cryptoImpl: globalThis.crypto, dbName: names.keyDb });
      try {
        const created = await keyStore.createDeviceKey({ deviceId: names.deviceId, keyId: names.keyId, scopeId });
        return { ok: true, keyId: created.metadata.keyId, generation: created.metadata.generation };
      } catch (error) {
        return { ok: false, error: { name: error?.name || null, code: error?.code || null, category: error?.category || null, message: String(error?.message || error) } };
      } finally {
        keyStore.close();
      }
    }, { names, scopeId: SCOPE_ID });
    const result = await page.evaluate(async ({ names, targetBytes }) => {
      const before = navigator.storage?.estimate ? await navigator.storage.estimate() : null;
      const pressureDb = `${names.outboxDb}-pressure`;
      const chunkBytes = 1024 * 1024;
      let written = 0;
      let quotaError = null;
      const open = await new Promise((resolve, reject) => {
        const request = indexedDB.open(pressureDb, 1);
        request.onupgradeneeded = () => request.result.createObjectStore('pressure', { keyPath: 'id' });
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error || new Error('quota pressure database open failed'));
      });
      try {
        while (written < targetBytes) {
          const value = new Uint8Array(Math.min(chunkBytes, targetBytes - written));
          for (let offset = 0; offset < value.byteLength; offset += 65_536) {
            crypto.getRandomValues(value.subarray(offset, Math.min(offset + 65_536, value.byteLength)));
          }
          try {
            await new Promise((resolve, reject) => {
              const transaction = open.transaction('pressure', 'readwrite');
              transaction.objectStore('pressure').put({ id: written, value });
              transaction.oncomplete = resolve;
              transaction.onerror = () => reject(transaction.error || new Error('quota pressure write failed'));
              transaction.onabort = () => reject(transaction.error || new Error('quota pressure transaction aborted'));
            });
            written += value.byteLength;
          } catch (error) {
            quotaError = { name: error?.name || null, message: String(error?.message || error) };
            break;
          }
        }
      } finally {
        open.close();
      }
      const afterPressure = navigator.storage?.estimate ? await navigator.storage.estimate() : null;
      return { before, afterPressure, written, targetBytes, quotaError };
    }, { names, targetBytes });
    const outboxAttempt = await page.evaluate(async ({ names, scopeId, sentinel }) => {
      const [{ IndexedDBSecureKeyStore }, { EncryptedAetherOutbox }] = await Promise.all([
        import('/src/core/secure-key-store.js'),
        import('/src/core/encrypted-outbox.js')
      ]);
      const keyStore = new IndexedDBSecureKeyStore({ indexedDB, cryptoImpl: globalThis.crypto, dbName: names.keyDb });
      let result;
      let raw = null;
      try {
        const loaded = await keyStore.loadKey(names.keyId);
        if (!loaded?.ok || loaded.status !== 'available') {
          result = { error: { name: null, code: loaded?.code || 'OUTBOX_KEY_UNAVAILABLE', category: 'key-lifecycle', message: 'pre-created browser key was not available after quota pressure' } };
        } else {
          const outbox = new EncryptedAetherOutbox({ keyStore, deviceKeyId: names.keyId, scopeId, indexedDB, cryptoImpl: globalThis.crypto, dbName: names.outboxDb, durabilityMode: 'persistent-profile' });
          try { result = await outbox.enqueue({ recordId: names.recordId, payload: { sentinel }, metadata: { harness: 'm4-browser-acceptance' } }); } catch (error) { result = { error: { name: error?.name || null, code: error?.code || null, category: error?.category || null, message: String(error?.message || error) } }; }
          try { raw = await outbox.inspectStoredRecord(names.recordId); } catch (error) { raw = { inspectionError: { name: error?.name || null, message: String(error?.message || error) } }; }
          outbox.close();
        }
      } catch (error) {
        result = { error: { name: error?.name || null, code: error?.code || null, category: error?.category || null, message: String(error?.message || error) } };
      }
      keyStore.close();
      return { result, raw };
    }, { names, scopeId: SCOPE_ID, sentinel: PAYLOAD_SENTINEL });
    const rawSummary = outboxAttempt.raw && !outboxAttempt.raw.inspectionError ? recordSummary(outboxAttempt.raw) : null;
    const nativeQuotaConfirmed = result.quotaError?.name === 'QuotaExceededError';
    const outboxQuotaRejected = outboxAttempt.result?.error?.name === 'QuotaExceededError'
      || outboxAttempt.result?.error?.code === 'OUTBOX_QUOTA_EXHAUSTED'
      || outboxAttempt.result?.error?.category === 'quota'
      || (nativeQuotaConfirmed && outboxAttempt.result?.error?.code === 'OUTBOX_TRANSACTION_ABORTED' && !rawSummary);
    const safeNoPlaintext = !rawSummary || rawSummary.containsPlaintextSentinel === false;
    const status = keySetup.ok && nativeQuotaConfirmed && outboxQuotaRejected && safeNoPlaintext ? 'PASS' : 'UNVERIFIED';
    return {
      status,
      browser: requestedBrowser,
      browserVersion: context.browser()?.version() || browserOrContext.version?.() || null,
      profileMode: quotaProfile ? 'persistent-profile-on-constrained-native-filesystem' : 'default-browser-profile',
      keySetup,
      nativeQuotaObservation: result,
      outboxAttempt: { result: outboxAttempt.result, raw: rawSummary, inspectionError: outboxAttempt.raw?.inspectionError || null },
      reason: status === 'PASS'
        ? 'Real Chromium reported QuotaExceededError under the constrained native filesystem and the encrypted outbox failed closed at the transactional write boundary without plaintext fallback or a stored record.'
        : 'Native quota exhaustion is only acceptance evidence when browser-confirmed QuotaExceededError and a safe outbox rejection are both observed; logical filling alone is not a PASS.'
    };
  } finally {
    await context.close();
    if (!quotaProfile) await browserOrContext.close();
  }
}

async function runB4(launcher) {
  const evictionProfileMarker = process.env.M4_EVICTION_PROFILE_MARKER;
  const evictionProfile = process.env.M4_EVICTION_PROFILE && evictionProfileMarker && existsSync(evictionProfileMarker)
    ? process.env.M4_EVICTION_PROFILE
    : null;
  if (!evictionProfile) {
    return {
      status: 'BLOCKED',
      profileMode: 'no-controlled-eviction-profile',
      reason: 'No controlled native filesystem profile was supplied for an attributable browser/OS eviction trigger; storage clearing is not substituted.'
    };
  }
  const pressurePath = process.env.M4_EVICTION_PRESSURE_PATH || join(evictionProfile, '.m4-browser-os-pressure.bin');
  const browserLogPath = process.env.M4_EVICTION_BROWSER_LOG || join(evictionProfile, 'chrome-debug.log');
  const tracePath = process.env.M4_EVICTION_TRACE_PATH || join(evictionProfile, 'chrome-storage-trace.json');
  const launchOptions = { headless };
  if (requestedBrowser === 'chromium') {
    launchOptions.args = [
      '--enable-logging=stderr',
      '--v=1',
      '--vmodule=quota*=2,storage*=2,storage_partition_impl*=2,disk_cache*=2',
      `--log-file=${browserLogPath}`
    ];
  }
  let context = null;
  let recoveryContext = null;
  let browserVersion = null;
  let cdpSession = null;
  let traceState = null;
  let traceResult = { text: null, error: null };
  let processDiagnostics = { available: false, read: () => '' };
  try {
    context = await launcher.launchPersistentContext(evictionProfile, launchOptions);
    browserVersion = context.browser()?.version() || null;
    processDiagnostics = attachBrowserProcessDiagnostics(context);
    const names = namesFor('b4');
    const page = await openPage(context);
    const origin = new URL(BASE_URL).origin;
    cdpSession = requestedBrowser === 'chromium' ? await context.newCDPSession(page) : null;
    traceState = await startCdpTrace(cdpSession);
    const created = await createRecord(page, names);
    const beforeRecord = recordSummary(created.raw || null);
    const storageBefore = await pageStorageSnapshot(page);
    const quotaBefore = await cdpUsageAndQuota(cdpSession, origin);
    const filesystemBefore = filesystemSnapshot(evictionProfile);
    const pressureFilesystemBefore = filesystemSnapshot(dirname(pressurePath));
    const trigger = allocateOsPressure(pressurePath, filesystemBefore);
    trigger.pressureFilesystemBefore = pressureFilesystemBefore;
    trigger.sameFilesystem = filesystemBefore.filesystem === pressureFilesystemBefore.filesystem
      && filesystemBefore.mountedOn === pressureFilesystemBefore.mountedOn;
    const filesystemUnderPressure = filesystemSnapshot(evictionProfile);
    const pressureFilesystemUnderPressure = filesystemSnapshot(pressurePath);
    const storageUnderPressure = await pageStorageSnapshot(page);
    const quotaDuring = await cdpUsageAndQuota(cdpSession, origin);
    const observationMs = Number(process.env.M4_EVICTION_OBSERVATION_MS || 5_000);
    await page.waitForTimeout(observationMs);
    const browserLogDuringPressure = await readOptionalFile(browserLogPath);
    const quotaAfterPressure = await cdpUsageAndQuota(cdpSession, origin);
    await unlink(pressurePath).catch(() => {});
    const filesystemAfterCleanup = filesystemSnapshot(evictionProfile);
    await page.reload({ waitUntil: 'load' });
    const afterReload = await inspectOutboxWithoutKey(page, names);
    const storageAfterReload = await pageStorageSnapshot(page);
    const quotaAfterReload = await cdpUsageAndQuota(cdpSession, origin);
    const browserLogAfterReload = await readOptionalFile(browserLogPath);
    const afterReloadRecord = afterReload.raw && !afterReload.raw.inspectionError ? recordSummary(afterReload.raw) : null;
    traceResult = await stopCdpTrace(cdpSession, traceState);
    if (traceResult.text) await writeFile(tracePath, traceResult.text);
    const processOutput = processDiagnostics.read();
    await context.close();
    context = null;

    recoveryContext = await launcher.launchPersistentContext(evictionProfile, launchOptions);
    const recoveryPage = await openPage(recoveryContext);
    const recoveryCdpSession = requestedBrowser === 'chromium' ? await recoveryContext.newCDPSession(recoveryPage) : null;
    const afterRestart = await inspectOutboxWithoutKey(recoveryPage, names);
    const storageAfterRestart = await pageStorageSnapshot(recoveryPage);
    const quotaAfterRestart = await cdpUsageAndQuota(recoveryCdpSession, origin);
    const browserLogAfterRestart = await readOptionalFile(browserLogPath);
    const afterRestartRecord = afterRestart.raw && !afterRestart.raw.inspectionError ? recordSummary(afterRestart.raw) : null;
    await recoveryContext.close();
    recoveryContext = null;

    const recordMissing = afterRestart.raw === null && afterRestart.result?.code === 'OUTBOX_RECORD_NOT_FOUND';
    const diagnosticLogs = [browserLogDuringPressure, browserLogAfterReload, browserLogAfterRestart]
      .filter((value) => value !== null);
    const browserDiagnostic = classifyEvictionDiagnostic(
      diagnosticLogs.length ? diagnosticLogs.join('\n') : null,
      origin,
      traceResult.text,
      processOutput
    );
    const attributedEviction = trigger.ok
      && trigger.sameFilesystem
      && beforeRecord.state === 'ready'
      && beforeRecord.hasFrame
      && beforeRecord.hasAad
      && beforeRecord.containsPlaintextSentinel === false
      && recordMissing
      && browserDiagnostic.attributable
      && browserDiagnostic.originMentioned;
    return {
      status: attributedEviction ? 'PASS' : 'BLOCKED',
      browser: requestedBrowser,
      browserVersion,
      profileMode: 'persistent-profile-on-disk-backed-native-filesystem-pressure',
      trigger: {
        ...trigger,
        pressurePath,
        filesystemBefore,
        pressureFilesystemBefore,
        filesystemUnderPressure,
        pressureFilesystemUnderPressure,
        filesystemAfterCleanup,
        storageBefore,
        storageUnderPressure,
        storageAfterReload,
        storageAfterRestart,
        quotaBefore,
        quotaDuring,
        quotaAfterPressure,
        quotaAfterReload,
        quotaAfterRestart,
        observationMs,
        browserLogPath,
        tracePath,
        traceState,
        traceError: traceResult.error,
        browserDiagnostic
      },
      beforeRecord,
      afterRecord: afterRestartRecord,
      afterObservation: {
        reload: { result: afterReload.result, raw: afterReload.raw, record: afterReloadRecord },
        freshContext: { result: afterRestart.result, raw: afterRestart.raw, record: afterRestartRecord },
        recordMissing
      },
      reason: attributedEviction
        ? 'A real persistent Chromium profile on a disk-backed filesystem lost the previously committed encrypted record after externally allocated native filesystem pressure, with matching browser/OS diagnostics naming the tested origin; no storage API clear/delete was used, and a fresh browser context reported OUTBOX_RECORD_NOT_FOUND.'
        : 'A disk-backed native filesystem-pressure attempt ran without a definitive attributable origin eviction and recovery loss; no storage clearing is substituted and B4 remains BLOCKED.'
    };
  } catch (error) {
    if (traceState?.active && cdpSession) {
      traceResult = await stopCdpTrace(cdpSession, traceState);
      if (traceResult.text) await writeFile(tracePath, traceResult.text).catch(() => {});
    }
    try { await unlink(pressurePath); } catch { /* best effort cleanup */ }
    try { await recoveryContext?.close(); } catch { /* best effort cleanup */ }
    try { await context?.close(); } catch { /* best effort cleanup */ }
    return {
      status: 'BLOCKED',
      browser: requestedBrowser,
      browserVersion,
      profileMode: 'persistent-profile-on-disk-backed-native-filesystem-pressure',
      pressurePath,
      browserLogPath,
      tracePath,
      traceState,
      traceError: traceResult.error,
      processOutputAvailable: processDiagnostics.available,
      error: String(error?.message || error),
      reason: 'The disk-backed browser/OS pressure attempt did not produce attributable eviction evidence; storage clearing is not substituted.'
    };
  }
}

async function runB5(launcher) {
  const profile = join(tmpdir(), `${RUN_ID}-b5-profile`);
  const context = await launcher.launchPersistentContext(profile, { headless });
  const browserVersion = context.browser()?.version() || null;
  const names = namesFor('b5');
  try {
    const page = await openPage(context);
    await page.exposeFunction('__m4AfterPersistSignal', () => {});
    await page.evaluate(() => { globalThis.__m4AfterPersistSignal = globalThis.__m4AfterPersistSignal; });
    const operation = createRecord(page, names, { faultInjector: true })
      .then((value) => ({ value }))
      .catch((error) => ({ error: String(error?.message || error) }));
    await page.waitForFunction(() => globalThis.__m4AfterPersist === true, null, { timeout: 10_000 });
    await context.close();
    const restarted = await launcher.launchPersistentContext(profile, { headless });
    const restartedPage = await openPage(restarted);
    const raw = await restartedPage.evaluate(async ({ names, scopeId, sentinel }) => {
      const [{ IndexedDBSecureKeyStore }, { EncryptedAetherOutbox }] = await Promise.all([
        import('/src/core/secure-key-store.js'),
        import('/src/core/encrypted-outbox.js')
      ]);
      const keyStore = new IndexedDBSecureKeyStore({ indexedDB, cryptoImpl: globalThis.crypto, dbName: names.keyDb });
      const loaded = await keyStore.loadKey(names.keyId);
      const outbox = new EncryptedAetherOutbox({ keyStore, deviceKeyId: names.keyId, scopeId, indexedDB, cryptoImpl: globalThis.crypto, dbName: names.outboxDb, durabilityMode: 'persistent-profile' });
      const recovered = await outbox.read(names.recordId);
      const stored = await outbox.inspectStoredRecord(names.recordId);
      outbox.close();
      keyStore.close();
      return {
        loaded: { ok: loaded?.ok, status: loaded?.status, code: loaded?.code, metadata: loaded?.metadata || null },
        recovered: {
          ok: recovered?.ok,
          status: recovered?.status,
          code: recovered?.code,
          payloadRecovered: recovered?.payload?.sentinel === sentinel
        },
        stored
      };
    }, { names, scopeId: SCOPE_ID, sentinel: PAYLOAD_SENTINEL });
    await restarted.close();
    const stored = recordSummary(raw.stored);
    const operationOutcome = await operation;
    const payloadRecovered = raw.recovered?.payloadRecovered === true;
    return {
      status: stored.state === 'ready' && payloadRecovered && operationOutcome.error ? 'PASS' : 'FAIL',
      browser: requestedBrowser,
      browserVersion,
      profileMode: 'persistent-profile; real context close during persisted-to-ready gap',
      storedAfterClose: stored,
      operationOutcome,
      reason: 'A deterministic interruption was injected immediately after the committed persisted boundary; the persistent context was then closed and reopened before recovery.'
    };
  } catch (error) {
    try { await context.close(); } catch { /* best effort cleanup */ }
    return { status: 'FAIL', browser: requestedBrowser, browserVersion, error: String(error?.message || error) };
  }
}

async function run() {
  const inventory = browserInventory();
  const devices = deviceInventory();
  const preflight = {
    runDate: RUN_DATE,
    runId: RUN_ID,
    commit: COMMIT,
    baseUrl: BASE_URL,
    requestedBrowser,
    headless,
    playwright: '1.65.2',
    browserInventory: inventory,
    deviceInventory: devices,
    generatedBy: 'scripts/m4-browser-acceptance.mjs'
  };
  const blockReason = browserBlockReason(inventory);
  const result = { schemaVersion: 1, ...preflight, cases: {} };

  if (args.has('--preflight') || blockReason) {
    result.cases.B1 = emptyCase('BLOCKED', blockReason || 'preflight only');
    result.cases.B2 = emptyCase('BLOCKED', blockReason || 'preflight only');
    result.cases.B3 = emptyCase('BLOCKED', blockReason || 'preflight only');
    result.cases.B4 = emptyCase('BLOCKED', blockReason || 'eviction requires a controlled platform trigger; no trigger is available in this harness run');
    result.cases.B5 = emptyCase('BLOCKED', blockReason || 'preflight only');
    result.cases.B6 = emptyCase('BLOCKED', 'Browser/device evidence was not produced; local regression evidence is not substituted.');
  } else {
    const launcher = { chromium, firefox, webkit }[requestedBrowser];
    if (!launcher) throw new Error(`unsupported M4_BROWSER value: ${requestedBrowser}`);
    if (requestedCase === 'all' || requestedCase === 'B1') result.cases.B1 = await safeCase('B1', () => runB1(launcher));
    if (requestedCase === 'all' || requestedCase === 'B2') result.cases.B2 = await safeCase('B2', () => runB2(launcher));
    if (requestedCase === 'all' || requestedCase === 'B3') result.cases.B3 = await safeCase('B3', () => runB3(launcher));
    if (requestedCase === 'all' || requestedCase === 'B4') result.cases.B4 = await safeCase('B4', () => runB4(launcher));
    if (requestedCase === 'all' || requestedCase === 'B5') result.cases.B5 = await safeCase('B5', () => runB5(launcher));
    if (!result.cases.B4) result.cases.B4 = emptyCase('BLOCKED', 'Eviction requires an externally controlled browser/OS storage-eviction event; clearing storage is not accepted as eviction evidence.');
    result.cases.B6 = Object.values(result.cases).every((item) => item.status === 'PASS')
      ? emptyCase('PASS', 'All requested browser cases completed in the same committed harness run.')
      : emptyCase('BLOCKED', 'One or more required browser/device cases remain blocked or unverified.');
  }

  await mkdir(dirname(OUTPUT), { recursive: true });
  await writeFile(OUTPUT, `${JSON.stringify(result, null, 2)}\n`);
  console.log(JSON.stringify(result, null, 2));
  if (result.cases.B1?.status === 'PASS' && result.cases.B5?.status === 'PASS') process.exitCode = 0;
}

try {
  await run();
} catch (error) {
  const failure = {
    schemaVersion: 1,
    runDate: RUN_DATE,
    runId: RUN_ID,
    commit: COMMIT,
    baseUrl: BASE_URL,
    requestedBrowser,
    headless,
    generatedBy: 'scripts/m4-browser-acceptance.mjs',
    status: 'HARNESS_FAILURE',
    error: String(error?.stack || error?.message || error),
    cases: {}
  };
  try {
    await mkdir(dirname(OUTPUT), { recursive: true });
    await writeFile(OUTPUT, `${JSON.stringify(failure, null, 2)}\n`);
  } catch (writeError) {
    console.error(`Could not write browser acceptance failure artifact: ${writeError?.message || writeError}`);
  }
  console.error(JSON.stringify(failure, null, 2));
  process.exitCode = 1;
}
