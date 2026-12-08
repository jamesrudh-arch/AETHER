#!/usr/bin/env node

/**
 * Generate the exact C1-C4 review manifest and validate a returned signed
 * report. This tool does not perform an independent review and never turns an
 * absent report into PASS.
 */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const MANIFEST_PATH = 'docs/M4_INDEPENDENT_REVIEW_MANIFEST.json';
const REVIEW_FILES = [
  ['src/core/secure-sync.js', 'M1 cryptographic primitives, HKDF, AES-GCM, frame/AAD/nonce construction'],
  ['src/core/secure-key-store.js', 'M2 persistent key authority, lifecycle and non-extractability boundary'],
  ['src/core/secure-session.js', 'M3 authentication/session lifecycle and trust boundary'],
  ['src/core/encrypted-outbox.js', 'M4 encrypted persistence, migration, deletion and local-only boundary'],
  ['src/core/sync.js', 'Phase 4A authority and domain-separation context'],
  ['src/core/store.js', 'ordinary store versus encrypted-outbox separation'],
  ['tests/secure-sync.test.mjs', 'M1 adversarial and negative evidence'],
  ['tests/secure-key-store.test.mjs', 'M2 lifecycle evidence'],
  ['tests/secure-session.test.mjs', 'M3 authentication/lifecycle evidence'],
  ['tests/encrypted-outbox.test.mjs', 'M4 persistence, migration, deletion and failure evidence'],
  ['docs/AUTHENTICATED_SYNC_PROTOCOL.md', 'protocol and authentication boundary'],
  ['docs/AUTHENTICATED_SYNC_THREAT_MODEL.md', 'trust model and explicit exclusions'],
  ['docs/END_TO_END_ENCRYPTION_ADR.md', 'at-rest encryption claim and production E2EE non-claim'],
  ['docs/M4_TRACEABILITY.md', 'requirement matrix and owner decisions']
];
const FINDING_STATUSES = new Set(['PASS', 'FAIL', 'BLOCKED', 'UNVERIFIED']);
const SEVERITIES = new Set(['NONE', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL']);
const PLACEHOLDER = /^(?:NOT ASSIGNED|NOT PROVIDED|ABSENT|UNVERIFIED|TBD|TODO)$/iu;

function fail(message) {
  throw new Error(message);
}

function option(name) {
  return process.argv.find((arg) => arg.startsWith(`${name}=`))?.slice(name.length + 1) || null;
}

function isCommit(value) {
  return typeof value === 'string' && /^[0-9a-f]{40}$/u.test(value);
}

function gitBytes(commit, path) {
  return execFileSync('git', ['show', `${commit}:${path}`]);
}

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function currentCommit() {
  return execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
}

function artifactManifest(commit) {
  return REVIEW_FILES.map(([path, role]) => {
    const bytes = gitBytes(commit, path);
    return { path, role, bytes: bytes.byteLength, sha256: sha256(bytes) };
  });
}

function scope() {
  return {
    C1: {
      status: 'UNVERIFIED',
      title: 'M2-derived key handling and lifecycle binding',
      requiredFinding: 'key authority, scope/role/generation checks, non-extractability, missing/revoked/recovery-required behavior and absence of fallback'
    },
    C2: {
      status: 'UNVERIFIED',
      title: 'HKDF context separation and key rotation',
      requiredFinding: 'independent context-separation recomputation, canonical serialization, output constraints and rotation/data-availability disposition'
    },
    C3: {
      status: 'UNVERIFIED',
      title: 'AES-GCM, AAD, nonce and frame binding',
      requiredFinding: 'independent cryptographic analysis, positive/negative vectors, nonce assumptions, misuse resistance and declared endpoint/XSS limitations'
    },
    C4: {
      status: 'UNVERIFIED',
      title: 'Rotation, revocation, deletion, migration and recovery-required interactions',
      requiredFinding: 'lifecycle findings, migration atomicity/retry, tombstones, concurrent deletion, local acknowledgement and residual recovery risk'
    },
    applicableBoundaries: {
      authentication: 'Review the M3 authentication/session consumer and ensure M4 does not replace it; no production authorization is claimed.',
      enrollment: 'Verify enrollment is absent from the M4 local-only boundary and remains an explicit M6 dependency, not an implied PASS.',
      endToEndEncryption: 'Review M1/M2/M4 at-rest and frame encryption claims while preserving the explicit non-claim for production end-to-end transport encryption.',
      trustBoundaries: 'Review M1/M2/M3/M4/Phase 4A separation, origin/profile assumptions, ordinary-store separation and no-network/no-delivery boundary.'
    }
  };
}

function buildManifest(commit) {
  return {
    schemaVersion: 1,
    requirement: 'C1-C4',
    reviewTargetCommit: commit,
    status: 'UNVERIFIED',
    generatedAtUtc: new Date().toISOString(),
    scope: scope(),
    artifacts: artifactManifest(commit),
    requiredReportFields: [
      'reviewer.identity',
      'reviewer.qualifications',
      'reviewer.independenceDeclaration',
      'methodology',
      'reviewedCommit',
      'verifiedArtifactHashes',
      'findings.C1',
      'findings.C2',
      'findings.C3',
      'findings.C4',
      'remediation',
      'retest',
      'signature'
    ],
    acceptanceRule: 'C1-C4 remain UNVERIFIED until one independent qualified reviewer supplies a signed report bound to this commit and every artifact hash, with no unresolved critical/high findings.'
  };
}

function isConcrete(value) {
  return typeof value === 'string' && value.trim() !== '' && !PLACEHOLDER.test(value.trim());
}

function reportStatus(findings) {
  const values = ['C1', 'C2', 'C3', 'C4'].map((id) => findings?.[id]?.status);
  if (values.some((status) => status === 'FAIL')) return 'FAIL';
  if (values.some((status) => status === 'BLOCKED' || status === 'UNVERIFIED')) return 'UNVERIFIED';
  return 'PASS';
}

async function validateReport(reportPath, manifestPath = MANIFEST_PATH) {
  const manifest = JSON.parse(await readFile(resolve(manifestPath), 'utf8'));
  const report = JSON.parse(await readFile(resolve(reportPath), 'utf8'));
  const errors = [];
  const error = (message) => errors.push(message);
  const reviewer = report.reviewer || {};
  if (!isConcrete(reviewer.identity)) error('reviewer.identity is missing');
  if (!isConcrete(reviewer.qualifications)) error('reviewer.qualifications are missing');
  if (!isConcrete(reviewer.independenceDeclaration)) error('reviewer.independenceDeclaration is missing');
  if (!isConcrete(report.methodology)) error('methodology is missing');
  if (report.reviewedCommit !== manifest.reviewTargetCommit) error('reviewedCommit does not match the review manifest target');
  if (!report.verifiedArtifactHashes || typeof report.verifiedArtifactHashes !== 'object') {
    error('verifiedArtifactHashes is missing');
  } else {
    for (const artifact of manifest.artifacts) {
      if (report.verifiedArtifactHashes[artifact.path] !== artifact.sha256) error(`artifact hash is not verified for ${artifact.path}`);
    }
  }
  const findings = report.findings || {};
  for (const id of ['C1', 'C2', 'C3', 'C4']) {
    const finding = findings[id];
    if (!finding || !FINDING_STATUSES.has(finding.status)) error(`${id} must have PASS, FAIL, BLOCKED or UNVERIFIED status`);
    if (!isConcrete(finding?.summary)) error(`${id}.summary is missing`);
    if (!SEVERITIES.has(finding?.severity)) error(`${id}.severity must be NONE, LOW, MEDIUM, HIGH or CRITICAL`);
    if (!Array.isArray(finding?.evidence) || finding.evidence.length === 0) error(`${id}.evidence must list reproducible supporting artifacts`);
    if (!isConcrete(finding?.remediation)) error(`${id}.remediation is missing`);
    if (!isConcrete(finding?.retestDisposition)) error(`${id}.retestDisposition is missing`);
  }
  if (!isConcrete(report.remediation)) error('remediation disposition is missing');
  if (!isConcrete(report.retest)) error('retest disposition is missing');
  if (!isConcrete(report.signature)) error('signed final report signature is missing');
  const unresolvedCriticalHigh = ['C1', 'C2', 'C3', 'C4'].some((id) => {
    const finding = findings[id];
    return finding && (finding.severity === 'CRITICAL' || finding.severity === 'HIGH') && finding.status !== 'PASS';
  });
  if (unresolvedCriticalHigh) error('critical/high findings require remediation and retest before PASS');
  const status = errors.length > 0 ? 'UNVERIFIED' : reportStatus(findings);
  return { ok: errors.length === 0, status, reviewTargetCommit: manifest.reviewTargetCommit, errors };
}

async function main() {
  const command = process.argv[2];
  if (command === 'write') {
    const target = option('--target-commit') || currentCommit();
    if (!isCommit(target)) fail(`invalid target commit: ${target}`);
    const manifest = buildManifest(target);
    await writeFile(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`);
    console.log(JSON.stringify({ ok: true, status: 'UNVERIFIED', manifest: MANIFEST_PATH, reviewTargetCommit: target, artifactCount: manifest.artifacts.length }, null, 2));
    return;
  }
  if (command === 'validate-report') {
    const reportPath = process.argv[3] || fail('validate-report requires a JSON report path');
    const result = await validateReport(reportPath, option('--manifest') || MANIFEST_PATH);
    console.log(JSON.stringify(result, null, 2));
    if (!result.ok) process.exitCode = 2;
    return;
  }
  fail('usage: node scripts/m4-review-package.mjs write [--target-commit=<commit>] | validate-report <report.json> [--manifest=<path> ]');
}

try {
  await main();
} catch (error) {
  console.error(JSON.stringify({ ok: false, status: 'UNVERIFIED', errors: [String(error?.message || error)] }, null, 2));
  process.exitCode = 2;
}
