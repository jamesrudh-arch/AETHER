#!/usr/bin/env node

/**
 * Validate or template a physical-device B6 evidence bundle.
 *
 * This tool never creates device evidence. A bundle is PASS only when the
 * operator supplies a complete, hashed manifest for a real named iPhone and
 * every required case is PASS. Missing hardware, placeholders, absent hashes
 * or nondeterministic observations remain BLOCKED or UNVERIFIED.
 */
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { dirname, join, relative, resolve } from 'node:path';

const REQUIRED_CASES = ['B6-1', 'B6-2', 'B6-3', 'B6-4', 'B6-5', 'B6-6', 'B6-7'];
const ALLOWED_STATUSES = new Set(['PASS', 'FAIL', 'BLOCKED', 'UNVERIFIED']);
const DEVICE_MODELS = new Map([
  ['AETHER-M4-B6-IPHONE13MINI-01', 'Apple iPhone 13 mini'],
  ['AETHER-M4-B6-IPHONE16-01', 'Apple iPhone 16']
]);
const PLACEHOLDER = /^(?:NOT PROVIDED|NOT ASSIGNED|NOT RUN|ABSENT|UNVERIFIED|TBD|TODO)$/iu;

function fail(message) {
  throw new Error(message);
}

function nonEmpty(value, label) {
  if (typeof value !== 'string' || value.trim() === '') fail(`${label} is required`);
  return value.trim();
}

function isCommit(value) {
  return typeof value === 'string' && /^[0-9a-f]{40}$/u.test(value);
}

function isIsoDate(value) {
  return typeof value === 'string' && !Number.isNaN(Date.parse(value));
}

function isPlaceholder(value) {
  return typeof value !== 'string' || PLACEHOLDER.test(value.trim());
}

function safeBundlePath(bundleDir, value) {
  const relativePath = nonEmpty(value, 'capture path');
  const absolute = resolve(bundleDir, relativePath);
  const relativeToBundle = relative(bundleDir, absolute);
  if (!relativeToBundle || relativeToBundle.startsWith('..') || relativeToBundle.startsWith(`${process.platform === 'win32' ? '\\' : '/'}..`)) {
    fail(`capture path escapes bundle: ${relativePath}`);
  }
  return absolute;
}

async function sha256(path) {
  const digest = createHash('sha256');
  digest.update(await readFile(path));
  return digest.digest('hex');
}

async function readJson(path) {
  try {
    return JSON.parse(await readFile(path, 'utf8'));
  } catch (error) {
    fail(`cannot parse ${path}: ${error?.message || error}`);
  }
}

function currentCommit() {
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  } catch {
    return null;
  }
}

function resultStatus(caseResults) {
  const statuses = REQUIRED_CASES.map((id) => caseResults[id]?.status);
  if (statuses.some((status) => status === 'FAIL')) return 'FAIL';
  if (statuses.some((status) => status === 'BLOCKED' || status === 'UNVERIFIED')) return 'BLOCKED';
  return 'PASS';
}

async function validateBundle(bundlePath, expectedCommit = null) {
  const bundleDir = resolve(bundlePath);
  const manifestPath = join(bundleDir, 'b6-manifest.json');
  const manifest = await readJson(manifestPath);
  const errors = [];
  const warnings = [];
  const addError = (message) => errors.push(message);
  const addWarning = (message) => warnings.push(message);
  const checkString = (value, label, { concrete = false } = {}) => {
    try {
      const valueText = nonEmpty(value, label);
      if (concrete && isPlaceholder(valueText)) addError(`${label} is still a placeholder: ${valueText}`);
      return valueText;
    } catch (error) {
      addError(error.message);
      return null;
    }
  };

  if (manifest?.schemaVersion !== 1) addError('schemaVersion must be 1');
  if (manifest?.requirement !== 'B6') addError('requirement must be B6');
  checkString(manifest?.bundleId, 'bundleId');
  const device = manifest?.device || {};
  const slot = checkString(device.slot, 'device.slot', { concrete: true });
  const expectedModel = DEVICE_MODELS.get(slot);
  if (!expectedModel) addError(`device.slot is not one of the required named devices: ${slot || 'missing'}`);
  if (device.model !== expectedModel) addError(`device.model must be ${expectedModel || 'the model matching device.slot'}`);
  for (const field of ['assetId', 'storageCapacity', 'iosVersion', 'iosBuild', 'safariVersion', 'webkitBuild']) {
    checkString(device[field], `device.${field}`, { concrete: true });
  }
  const origin = checkString(manifest?.origin, 'origin', { concrete: true });
  if (origin && !origin.startsWith('https://')) addError('origin must use HTTPS');
  if (!['Safari tab', 'Home Screen PWA'].includes(manifest?.launchMode)) addError('launchMode must be Safari tab or Home Screen PWA');
  const sourceCommit = checkString(manifest?.sourceCommitUnderReview, 'sourceCommitUnderReview');
  const testedCommit = checkString(manifest?.testedCommit, 'testedCommit');
  if (!isCommit(sourceCommit)) addError('sourceCommitUnderReview must be a 40-character lowercase commit');
  if (!isCommit(testedCommit)) addError('testedCommit must be a 40-character lowercase commit');
  if (sourceCommit && testedCommit && sourceCommit !== testedCommit) addError('sourceCommitUnderReview and testedCommit must match for a single-device acceptance bundle');
  if (expectedCommit && sourceCommit !== expectedCommit) addError(`bundle commit ${sourceCommit || 'missing'} does not match expected commit ${expectedCommit}`);
  const operator = manifest?.operator || {};
  checkString(operator.name, 'operator.name', { concrete: true });
  checkString(operator.authorizationReference, 'operator.authorizationReference', { concrete: true });
  if (!isIsoDate(manifest?.startedAtUtc)) addError('startedAtUtc must be an ISO timestamp');
  if (!isIsoDate(manifest?.finishedAtUtc)) addError('finishedAtUtc must be an ISO timestamp');

  const caseResults = manifest?.caseResults || {};
  for (const caseId of REQUIRED_CASES) {
    const result = caseResults[caseId];
    if (!result || !ALLOWED_STATUSES.has(result.status)) {
      addError(`${caseId} must have status PASS, FAIL, BLOCKED or UNVERIFIED`);
      continue;
    }
    if (typeof result.summary !== 'string' || result.summary.trim() === '') addError(`${caseId}.summary is required`);
    if ((result.status === 'PASS' || result.status === 'FAIL') && (!Array.isArray(result.evidence) || result.evidence.length === 0)) {
      addError(`${caseId} requires at least one evidence path for ${result.status}`);
    }
  }
  const derivedStatus = resultStatus(caseResults);
  if (!ALLOWED_STATUSES.has(manifest?.overallStatus)) addError('overallStatus must be PASS, FAIL, BLOCKED or UNVERIFIED');
  if (manifest?.overallStatus && manifest.overallStatus !== derivedStatus) addError(`overallStatus ${manifest.overallStatus} does not match case-derived status ${derivedStatus}`);
  const operatorSignature = checkString(manifest?.operatorSignature, 'operatorSignature', { concrete: true });
  if (derivedStatus === 'PASS' && (!operatorSignature || isPlaceholder(operatorSignature))) addError('a PASS bundle requires an operator signature or signed statement');

  const captures = Array.isArray(manifest?.captureFiles) ? manifest.captureFiles : null;
  if (!captures) {
    addError('captureFiles must be an array');
  } else if (captures.length === 0) {
    addError('captureFiles must contain the raw device/browser captures');
  }
  const captureHashes = new Map();
  for (const capture of captures || []) {
    if (!capture || typeof capture !== 'object') {
      addError('each captureFiles item must be an object');
      continue;
    }
    let absolute;
    try { absolute = safeBundlePath(bundleDir, capture.path); } catch (error) { addError(error.message); continue; }
    if (!existsSync(absolute)) {
      addError(`capture file does not exist: ${capture.path}`);
      continue;
    }
    const fileStat = await stat(absolute);
    const actualHash = await sha256(absolute);
    if (!/^[0-9a-f]{64}$/u.test(capture.sha256 || '')) addError(`invalid SHA-256 for ${capture.path}`);
    else if (capture.sha256 !== actualHash) addError(`SHA-256 mismatch for ${capture.path}: manifest=${capture.sha256}, actual=${actualHash}`);
    if (capture.bytes !== fileStat.size) addError(`byte length mismatch for ${capture.path}: manifest=${capture.bytes}, actual=${fileStat.size}`);
    if (!isIsoDate(capture.capturedAtUtc)) addError(`capturedAtUtc is invalid for ${capture.path}`);
    captureHashes.set(capture.path, actualHash);
  }

  const sumsPath = join(bundleDir, 'SHA256SUMS');
  if (!existsSync(sumsPath)) {
    addError('SHA256SUMS is required');
  } else {
    const sums = await readFile(sumsPath, 'utf8');
    for (const line of sums.split(/\r?\n/u).filter(Boolean)) {
      const match = line.match(/^([0-9a-f]{64})\s+\*?(.+)$/u);
      if (!match) { addError(`invalid SHA256SUMS line: ${line}`); continue; }
      const [expected, fileName] = match.slice(1);
      if (fileName === 'b6-manifest.json' || captureHashes.has(fileName)) {
        const target = join(bundleDir, fileName);
        if (!existsSync(target)) addError(`SHA256SUMS references missing file: ${fileName}`);
        else {
          const actual = await sha256(target);
          if (actual !== expected) addError(`SHA256SUMS mismatch for ${fileName}`);
        }
      }
    }
    if (!sums.includes('b6-manifest.json')) addWarning('SHA256SUMS does not include b6-manifest.json; hash the final manifest after capture metadata is complete');
  }

  if (manifest?.overallStatus === 'PASS' && warnings.length > 0) addError('PASS bundle cannot retain warnings');
  const status = errors.length > 0 ? 'UNVERIFIED' : derivedStatus;
  return {
    ok: errors.length === 0,
    status,
    bundle: bundleDir,
    sourceCommit: sourceCommit || null,
    deviceSlot: slot || null,
    errors,
    warnings,
    verifiedCaptureCount: captureHashes.size
  };
}

function templateManifest(deviceSlot, sourceCommit) {
  const model = DEVICE_MODELS.get(deviceSlot) || 'NOT PROVIDED';
  return {
    schemaVersion: 1,
    requirement: 'B6',
    bundleId: `m4-b6-${deviceSlot.toLowerCase().replace(/[^a-z0-9]+/gu, '-')}-YYYYMMDD`,
    device: {
      slot: deviceSlot,
      model,
      assetId: 'NOT PROVIDED',
      storageCapacity: 'NOT PROVIDED',
      iosVersion: 'NOT PROVIDED',
      iosBuild: 'NOT PROVIDED',
      safariVersion: 'NOT PROVIDED',
      webkitBuild: 'NOT PROVIDED'
    },
    origin: 'https://APPROVED-TEST-ORIGIN',
    launchMode: 'Safari tab',
    sourceCommitUnderReview: sourceCommit || currentCommit() || 'NOT PROVIDED',
    testedCommit: sourceCommit || currentCommit() || 'NOT PROVIDED',
    operator: { name: 'NOT ASSIGNED', authorizationReference: 'NOT PROVIDED' },
    startedAtUtc: 'NOT RUN',
    finishedAtUtc: 'NOT RUN',
    captureFiles: [],
    baseline: {
      historical167TestBaseline: 'recorded; do not alter',
      latestFullSuiteResult: 'reference only; do not rerun unchanged tests'
    },
    caseResults: Object.fromEntries(REQUIRED_CASES.map((id) => [id, { status: 'UNVERIFIED', summary: 'Not executed on the named physical device.', evidence: [] }])),
    overallStatus: 'UNVERIFIED',
    operatorSignature: 'ABSENT'
  };
}

async function main() {
  const args = process.argv.slice(2);
  const command = args[0];
  if (command === 'template') {
    const outputDir = resolve(args[1] || fail('template requires an output directory'));
    const deviceSlot = args.find((arg) => arg.startsWith('--device-slot='))?.slice('--device-slot='.length) || 'AETHER-M4-B6-IPHONE13MINI-01';
    if (!DEVICE_MODELS.has(deviceSlot)) fail(`unknown device slot: ${deviceSlot}`);
    const sourceCommit = args.find((arg) => arg.startsWith('--source-commit='))?.slice('--source-commit='.length) || null;
    await mkdir(outputDir, { recursive: true });
    await writeFile(join(outputDir, 'b6-manifest.json'), `${JSON.stringify(templateManifest(deviceSlot, sourceCommit), null, 2)}\n`);
    await writeFile(join(outputDir, 'README.txt'), 'Template only. Do not treat this directory as acceptance evidence until a physical-device operator completes the manifest, captures, hashes and signature.\n');
    console.log(JSON.stringify({ ok: true, status: 'UNVERIFIED', outputDir, deviceSlot }, null, 2));
    return;
  }
  if (command !== 'validate') fail('usage: node scripts/m4-b6-evidence.mjs template <dir> [--device-slot=...] | validate <dir> [--expected-commit=...]');
  const bundleDir = args[1] || fail('validate requires a bundle directory');
  const expectedCommit = args.find((arg) => arg.startsWith('--expected-commit='))?.slice('--expected-commit='.length) || null;
  const result = await validateBundle(bundleDir, expectedCommit);
  console.log(JSON.stringify(result, null, 2));
  if (!result.ok) process.exitCode = 2;
}

try {
  await main();
} catch (error) {
  console.error(JSON.stringify({ ok: false, status: 'UNVERIFIED', errors: [String(error?.message || error)] }, null, 2));
  process.exitCode = 2;
}
