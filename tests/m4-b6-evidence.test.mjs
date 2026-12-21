import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import test from 'node:test';

const execFileAsync = promisify(execFile);
const commit = 'a'.repeat(40);

function hash(content) {
  return createHash('sha256').update(content).digest('hex');
}

async function createBundle() {
  const dir = await mkdtemp(join(tmpdir(), 'aether-m4-b6-'));
  const capture = 'physical device manifest screenshot placeholder for validator fixture\n';
  await writeFile(join(dir, 'device-capture.txt'), capture);
  const captureHash = hash(capture);
  const now = '2026-12-05T12:00:00.000Z';
  const manifest = {
    schemaVersion: 1,
    requirement: 'B6',
    bundleId: 'm4-b6-fixture',
    device: {
      slot: 'AETHER-M4-B6-IPHONE13MINI-01',
      model: 'Apple iPhone 13 mini',
      assetId: 'fixture-device',
      storageCapacity: '128 GB',
      iosVersion: '26.1',
      iosBuild: 'fixture-build',
      safariVersion: '26.1',
      webkitBuild: 'fixture-webkit'
    },
    origin: 'https://m4.example.test',
    launchMode: 'Safari tab',
    sourceCommitUnderReview: commit,
    testedCommit: commit,
    operator: { name: 'Fixture Operator', authorizationReference: 'fixture-authorization' },
    startedAtUtc: now,
    finishedAtUtc: now,
    captureFiles: [{ path: 'device-capture.txt', sha256: captureHash, bytes: Buffer.byteLength(capture), capturedAtUtc: now }],
    caseResults: {
      'B6-1': { status: 'PASS', summary: 'Origin and device identity captured.', evidence: ['device-capture.txt'] },
      'B6-2': { status: 'BLOCKED', summary: 'Fixture does not execute persistence.', evidence: [] },
      'B6-3': { status: 'UNVERIFIED', summary: 'Fixture does not execute private browsing.', evidence: [] },
      'B6-4': { status: 'BLOCKED', summary: 'No native quota pressure was attempted.', evidence: [] },
      'B6-5': { status: 'BLOCKED', summary: 'No eviction trigger was attempted.', evidence: [] },
      'B6-6': { status: 'BLOCKED', summary: 'No interruption boundary was attempted.', evidence: [] },
      'B6-7': { status: 'UNVERIFIED', summary: 'No offline lifecycle observation was executed.', evidence: [] }
    },
    overallStatus: 'BLOCKED',
    operatorSignature: 'Fixture Operator signed fixture disposition'
  };
  await writeFile(join(dir, 'b6-manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  await writeFile(join(dir, 'SHA256SUMS'), `${captureHash}  device-capture.txt\n`);
  return dir;
}

test('B6 evidence validator accepts a complete negative bundle without promoting it to PASS', async () => {
  const dir = await createBundle();
  const { stdout } = await execFileAsync(process.execPath, ['scripts/m4-b6-evidence.mjs', 'validate', dir, `--expected-commit=${commit}`]);
  const result = JSON.parse(stdout);
  assert.equal(result.ok, true);
  assert.equal(result.status, 'BLOCKED');
  assert.equal(result.verifiedCaptureCount, 1);
});

test('B6 evidence validator rejects a capture hash mismatch', async () => {
  const dir = await createBundle();
  const manifestPath = join(dir, 'b6-manifest.json');
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  manifest.captureFiles[0].sha256 = '0'.repeat(64);
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  await assert.rejects(
    execFileAsync(process.execPath, ['scripts/m4-b6-evidence.mjs', 'validate', dir, `--expected-commit=${commit}`]),
    (error) => {
      const result = JSON.parse(error.stdout);
      return result.ok === false && result.errors.some((item) => item.includes('SHA-256 mismatch'));
    }
  );
});
