import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import test from 'node:test';

const execFileAsync = promisify(execFile);
const commit = 'b'.repeat(40);

function finding(status = 'PASS') {
  return {
    status,
    summary: 'Independent fixture finding with reproducible evidence.',
    severity: 'NONE',
    evidence: ['artifact.txt'],
    remediation: 'No remediation required for this fixture.',
    retestDisposition: 'Retest recorded as complete for this fixture.'
  };
}

async function fixtureManifest(dir) {
  const manifest = {
    schemaVersion: 1,
    requirement: 'C1-C4',
    reviewTargetCommit: commit,
    artifacts: [{ path: 'artifact.txt', sha256: 'c'.repeat(64) }]
  };
  const path = join(dir, 'manifest.json');
  await writeFile(path, `${JSON.stringify(manifest, null, 2)}\n`);
  return path;
}

test('independent review validator rejects an unsigned or unbound report', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'aether-m4-review-'));
  const manifest = await fixtureManifest(dir);
  const report = join(dir, 'report.json');
  await writeFile(report, JSON.stringify({ reviewedCommit: 'd'.repeat(40) }));
  await assert.rejects(
    execFileAsync(process.execPath, ['scripts/m4-review-package.mjs', 'validate-report', report, `--manifest=${manifest}`]),
    (error) => {
      const result = JSON.parse(error.stdout);
      return result.ok === false && result.status === 'UNVERIFIED' && result.errors.length > 0;
    }
  );
});

test('independent review validator accepts only a complete hash-bound signed fixture report', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'aether-m4-review-'));
  const manifest = await fixtureManifest(dir);
  const report = join(dir, 'report.json');
  await writeFile(report, JSON.stringify({
    reviewer: {
      identity: 'Independent Fixture Reviewer',
      qualifications: 'Cryptography and browser storage qualifications',
      independenceDeclaration: 'No author, employer or financial conflict for this fixture.'
    },
    methodology: 'Reviewed exact artifact hash and executed the declared fixture method.',
    reviewedCommit: commit,
    verifiedArtifactHashes: { 'artifact.txt': 'c'.repeat(64) },
    findings: { C1: finding(), C2: finding(), C3: finding(), C4: finding() },
    remediation: 'No unresolved findings.',
    retest: 'No remediation required; fixture retest complete.',
    signature: 'Independent Fixture Reviewer signed 2026-12-05'
  }));
  const { stdout } = await execFileAsync(process.execPath, ['scripts/m4-review-package.mjs', 'validate-report', report, `--manifest=${manifest}`]);
  const result = JSON.parse(stdout);
  assert.equal(result.ok, true);
  assert.equal(result.status, 'PASS');
});
