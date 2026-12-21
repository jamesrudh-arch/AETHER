#!/usr/bin/env node

/**
 * AETHER persistent project-memory and self-verification utility.
 *
 * The repository's docs/ files remain the human-facing source of truth. The
 * .aether/ directory is a machine-readable, derived continuity projection so
 * the next authorized agent can resume without relying on chat history.
 * This utility never invents PASS results and never stores secrets.
 */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const CONTROL_DIR = join(ROOT, '.aether');
export const REQUIREMENTS_SOURCE = join(ROOT, 'docs/AETHER_REQUIREMENTS.json');
export const ALLOWED_STATUSES = Object.freeze(['PASS', 'FAIL', 'BLOCKED', 'UNVERIFIED']);

const CONTROL_FILES = Object.freeze({
  project: join(CONTROL_DIR, 'PROJECT_STATE.json'),
  requirements: join(CONTROL_DIR, 'REQUIREMENTS.json'),
  decisions: join(CONTROL_DIR, 'DECISIONS.md'),
  log: join(CONTROL_DIR, 'EXECUTION_LOG.md'),
  artifacts: join(CONTROL_DIR, 'ARTIFACT_REGISTRY.json'),
  verification: join(CONTROL_DIR, 'VERIFICATION.json'),
  blockers: join(CONTROL_DIR, 'BLOCKERS.json'),
  handoff: join(CONTROL_DIR, 'HANDOFF.md'),
  evidenceReadme: join(CONTROL_DIR, 'evidence/README.md')
});

const SOURCE_STATUS_MAP = Object.freeze({
  PASS: 'PASS',
  FAIL: 'FAIL',
  BLOCKED: 'BLOCKED',
  UNVERIFIED: 'UNVERIFIED',
  'AUTOMATED TESTED': 'PASS',
  'PARTIALLY VERIFIED': 'UNVERIFIED',
  UNAVAILABLE: 'BLOCKED',
  'NOT TESTED': 'UNVERIFIED',
  'DEFERRED / OUT OF SCOPE': 'UNVERIFIED'
});

function git(args, { allowFailure = false } = {}) {
  try {
    return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }).trim();
  } catch (error) {
    if (allowFailure) return '';
    throw new Error(`git ${args.join(' ')} failed: ${error?.message || error}`);
  }
}

export function sha256(value) {
  return createHash('sha256').update(value).digest('hex');
}

export async function sha256File(path) {
  return sha256(await readFile(path));
}

async function readJson(path) {
  return JSON.parse(await readFile(path, 'utf8'));
}

async function writeJson(path, value) {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, `${JSON.stringify(value, null, 2)}\n`);
}

function normalizeStatus(status) {
  const normalized = SOURCE_STATUS_MAP[String(status || '').trim().toUpperCase()];
  return normalized || 'UNVERIFIED';
}

function sourceRequirementRecord(requirement) {
  return {
    id: requirement.id,
    canonical_text: requirement.exactRequirement,
    source_document: 'docs/AETHER_REQUIREMENTS.json',
    source_location: {
      canonSection: requirement.canonSection || null,
      canonSubsection: requirement.canonSubsection || null
    },
    mandatory: true,
    acceptance_criteria: requirement.acceptanceCriteria || null,
    status: normalizeStatus(requirement.status),
    source_status: requirement.status || null,
    implementation_paths: requirement.sourceFiles || [],
    change_commits: [],
    verification_ids: [],
    last_verified_commit: null,
    last_verified_utc: null,
    known_gaps: requirement.remainingDefects || [],
    notes: {
      functionalObjective: requirement.functionalObjective || null,
      technicalStrategy: requirement.technicalStrategy || null,
      testCoverage: requirement.testCoverage || [],
      runtimeEvidence: requirement.runtimeEvidence || [],
      nextOperation: requirement.nextOperation || null
    }
  };
}

export async function loadCanonicalRequirements() {
  const source = await readJson(REQUIREMENTS_SOURCE);
  if (!Array.isArray(source.requirements)) throw new Error('canonical requirement register has no requirements array');
  const ids = new Set();
  const requirements = source.requirements.map((requirement) => {
    if (!requirement?.id || ids.has(requirement.id)) throw new Error(`duplicate or missing canonical requirement ID: ${requirement?.id || '(missing)'}`);
    ids.add(requirement.id);
    return sourceRequirementRecord(requirement);
  });
  return {
    schema_version: 1,
    generated_from: 'docs/AETHER_REQUIREMENTS.json',
    source_sha256: await sha256File(REQUIREMENTS_SOURCE),
    source_schema_version: source.schemaVersion || null,
    requirement_count: requirements.length,
    status_vocabulary: [...ALLOWED_STATUSES],
    status_mapping: SOURCE_STATUS_MAP,
    generated_by: 'scripts/aether-continuity.mjs',
    requirements
  };
}

function summarizeRequirements(requirements) {
  const counts = Object.fromEntries(ALLOWED_STATUSES.map((status) => [status, 0]));
  for (const requirement of requirements) counts[requirement.status] += 1;
  return counts;
}

function environmentSnapshot() {
  return {
    node: process.version,
    platform: process.platform,
    arch: process.arch,
    cwd: ROOT
  };
}

function repositorySnapshot() {
  const statusLines = git(['status', '--porcelain'], { allowFailure: true }).split('\n').filter(Boolean);
  return {
    remote_identity: git(['remote', 'get-url', 'origin'], { allowFailure: true }) || null,
    branch: git(['branch', '--show-current'], { allowFailure: true }) || null,
    head_commit: git(['rev-parse', 'HEAD'], { allowFailure: true }) || null,
    base_commit: git(['merge-base', 'HEAD', 'main'], { allowFailure: true }) || null,
    working_tree: statusLines.length ? 'DIRTY' : 'CLEAN',
    untracked_files: statusLines.filter((line) => line.startsWith('?? ')).map((line) => line.slice(3)),
    submodules: git(['submodule', 'status'], { allowFailure: true }).split('\n').filter(Boolean),
    status_entries: statusLines
  };
}

function isoDateOnly() {
  // The canonical project date is supplied by the project ledger. We avoid
  // fabricating a wall-clock timestamp when the environment clock disagrees.
  return '2026-12-05';
}

function verificationRecords() {
  return [
    {
      id: 'm4-local-focused-125bd24',
      requirement_ids: ['M4-01', 'M4-02', 'M4-03', 'M4-04', 'M4-05', 'M4-06', 'M4-07', 'M4-08', 'M4-09', 'M4-10', 'M4-11', 'M4-12', 'M4-13', 'M4-14', 'M4-15', 'M4-16', 'M4-17', 'M4-18', 'M4-19'],
      command: 'node --test tests/encrypted-outbox.test.mjs',
      working_directory: '.',
      commit: '125bd2456fc199e639e9cb5645f009c562e3fe41',
      created_at: isoDateOnly(),
      environment: { runtime: 'Node.js', storage: 'fake-indexeddb', evidence_level: 'local-contract-only' },
      exit_status: 0,
      result: 'PASS',
      summary: '11 focused encrypted-outbox fixtures passed; this does not establish browser/device acceptance.',
      evidence_path: 'docs/M4_TRACEABILITY.md',
      evidence_sha256: null,
      reviewer: null
    },
    {
      id: 'm4-regression-125bd24',
      requirement_ids: ['M4-01', 'M4-19'],
      command: 'npm test',
      working_directory: '.',
      commit: '125bd2456fc199e639e9cb5645f009c562e3fe41',
      created_at: isoDateOnly(),
      environment: { runtime: 'Node.js', evidence_level: 'repository-regression' },
      exit_status: 0,
      result: 'PASS',
      summary: '169 tests passed; the original 167-test regression baseline remained green.',
      evidence_path: 'docs/AETHER_EXECUTION_STATUS.md',
      evidence_sha256: null,
      reviewer: null
    },
    {
      id: 'canon-20-361-full-regression-e7baf59',
      requirement_ids: ['CANON-20-361-all-existing-tests-must-be-r'],
      command: 'npm test',
      working_directory: '.',
      commit: 'e7baf5947c94bb67983c9fb462fc1c5bb08a074b',
      created_at: isoDateOnly(),
      environment: { runtime: 'Node.js v22.22.3; npm 10.9.8; 24 test files', evidence_level: 'repository-regression' },
      exit_status: 0,
      result: 'PASS',
      summary: 'The complete node --test tests/*.test.mjs suite passed 179/179 tests with zero failures, cancellations or skips at the exact verified checkpoint commit. This closes the local regression requirement only; external browser/device/reviewer gates remain separate.',
      evidence_path: 'docs/M4_SOFTWARE_VERIFICATION_EVIDENCE/e7baf5947c94bb67983c9fb462fc1c5bb08a074b/npm-test.json',
      evidence_sha256: 'd240a7249a0a3083a2b356b272d17822a5f7dbea4b832cd115be71109b5ec35a',
      reviewer: null
    },
    {
      id: 'agency-acceptance-boundaries-4e0a033',
      requirement_ids: [
        'CANON-6-104-classify-risk-and-side-effec',
        'CANON-13-214-build-a-modular-registry-rat',
        'CANON-13-217-tool-results-are-untrusted-d',
        'CANON-13-218-use-idempotency-keys-for-ope',
        'CANON-14-244-require-a-human-approval-gat'
      ],
      command: 'node --test tests/agency-acceptance-boundaries.test.mjs',
      working_directory: '.',
      commit: '4e0a033e33863396f06db07471dfc6bc946b17b3',
      created_at: isoDateOnly(),
      environment: { runtime: 'Node.js v22.22.3; focused repository boundary suite', evidence_level: 'repository-software-acceptance' },
      exit_status: 0,
      result: 'PASS',
      summary: 'Focused agency boundary tests passed 5/5: modular tool registry, risk/side-effect classification, untrusted output validation, idempotency propagation/deduplication and exact human approval gating. These are repository-local criteria only.',
      evidence_path: 'docs/M4_SOFTWARE_VERIFICATION_EVIDENCE/4e0a033e33863396f06db07471dfc6bc946b17b3/agency-boundaries.json',
      evidence_sha256: '7d65e22d919d63d2c1c0ea71cf058557dfe20cb794d70d7205dbd1ac26206642',
      reviewer: null
    },
    {
      id: 'm4-browser-preflight-125bd24',
      requirement_ids: ['B1', 'B2', 'B3', 'B4', 'B5', 'B6'],
      command: 'M4_RUN_ID=m4-browser-preflight-2026-12-05 node scripts/m4-browser-acceptance.mjs --preflight',
      working_directory: '.',
      commit: '125bd2456fc199e639e9cb5645f009c562e3fe41',
      created_at: isoDateOnly(),
      environment: { runtime: 'Playwright 1.65.2 package', browser: 'no executable installed', device: 'no named physical iOS device' },
      exit_status: null,
      result: 'BLOCKED',
      summary: 'No approved Playwright browser executable, device bridge or named physical device was available.',
      evidence_path: 'docs/M4_BROWSER_ACCEPTANCE_EVIDENCE.json',
      evidence_sha256: null,
      reviewer: null
    },
    {
      id: 'm4-browser-installability-2cb3429',
      requirement_ids: ['B1', 'B2', 'B3', 'B5'],
      command: './node_modules/.bin/playwright install --dry-run chromium',
      working_directory: '.',
      commit: '2cb3429829c8a84a17f9e6957cc739b958813b76',
      created_at: isoDateOnly(),
      environment: { npm_registry: 'reachable', required_download_hosts: ['cdn.playwright.dev', 'playwright.download.prss.microsoft.com'] },
      exit_status: null,
      result: 'BLOCKED',
      summary: 'Browser artifacts require hosts outside the authorized outbound allowlist; no disallowed-host download was attempted.',
      evidence_path: 'docs/M4_BROWSER_ACCEPTANCE_EVIDENCE.json',
      evidence_sha256: null,
      reviewer: null
    },
    {
      id: 'm4-independent-review-package-a593271',
      requirement_ids: ['C1', 'C2', 'C3', 'C4'],
      command: null,
      working_directory: '.',
      commit: 'a5932715908f658f7619af21f22c65866c87e268',
      created_at: isoDateOnly(),
      environment: { evidence_level: 'package-prepared; independent execution absent', review_target: 'a5932715908f658f7619af21f22c65866c87e268', manifest: 'docs/M4_INDEPENDENT_REVIEW_MANIFEST.json', reviewer: 'not assigned' },
      exit_status: null,
      result: 'UNVERIFIED',
      summary: 'Exact current implementation commit, machine-readable artifact/hash manifest, applicable authentication/enrollment/E2EE/trust-boundary scope and signed-report validator are prepared; no named independent reviewer, conflict disclosure or signed report exists.',
      evidence_path: 'docs/M4_INDEPENDENT_REVIEW_PACKAGE.md',
      evidence_sha256: null,
      reviewer: null
    },
    {
      id: 'm4-browser-gha-47968405390',
      requirement_ids: ['B1', 'B2', 'B3', 'B4', 'B5', 'B6'],
      command: 'gh run 47968405390; GitHub Actions workflow m4-browser-acceptance.yml',
      working_directory: '.',
      commit: '8a1eed3a55d88b8dedeed5cf3ecabfebc76e7be0',
      created_at: isoDateOnly(),
      environment: {
        runtime: 'GitHub Actions ubuntu-latest',
        browser: 'Playwright Chromium 159.0.8154.6',
        origin: 'http://127.0.0.1:4173',
        evidence_level: 'genuine-browser-remote-evidence'
      },
      exit_status: 1,
      result: 'UNVERIFIED',
      summary: 'B1, B3 and B5 PASS in genuine Chromium; B2 remains UNVERIFIED; the separate B4 native filesystem-pressure attempt did not evict the record and B4/B6 remain BLOCKED. Aggregate M4 acceptance remains open.',
      evidence_path: 'docs/M4_BROWSER_ACCEPTANCE_REMOTE_EVIDENCE/47968405390/evidence.json',
      evidence_sha256: '9bc070cde119ecefa4dd2bbadcef824259e8d2200850761e8ffecd7d292cac3d',
      reviewer: null
    },
    {
      id: 'm4-browser-gha-47996905042',
      requirement_ids: ['B1', 'B2', 'B3', 'B4', 'B5', 'B6'],
      command: 'gh run 47996905042; GitHub Actions workflow m4-browser-acceptance.yml',
      working_directory: '.',
      commit: '1ffe19a75a569d437ceed8423f8d7debe5bfb329',
      created_at: isoDateOnly(),
      environment: {
        runtime: 'GitHub Actions ubuntu-latest',
        browser: 'Playwright Chromium 159.0.8154.6',
        origin: 'http://127.0.0.1:4173',
        evidence_level: 'genuine-browser-remote-evidence',
        evidence_commit: '7749de7afe786a12bfa63329972159e57fea2457'
      },
      exit_status: 0,
      result: 'UNVERIFIED',
      summary: 'B1, B2, B3 and B5 PASS in genuine Chromium under the explicit persistent-profile-only outbox policy; B4 and B6 remain BLOCKED. Aggregate M4 acceptance remains open.',
      evidence_path: 'docs/M4_BROWSER_ACCEPTANCE_REMOTE_EVIDENCE/47996905042/evidence.json',
      evidence_sha256: '742db0957fad37498537a27c31734e987b7e5cf433bb6257ce6090242f52263f',
      reviewer: null
    },
    {
      id: 'm4-b4-disk-gha-48009200106',
      requirement_ids: ['B4'],
      command: 'gh run 48009200106; GitHub Actions workflow_dispatch run_mode=b4-disk-backed',
      working_directory: '.',
      commit: '950da4561b847f61c50146a91efe930c39f82e2e',
      created_at: isoDateOnly(),
      environment: {
        runtime: 'GitHub Actions ubuntu-latest; Ubuntu 26.04.1 LTS; Linux 7.0.0-1020-azure',
        browser: 'Playwright Chromium 159.0.8154.6',
        storage: 'ext4 /dev/nvme0n1p1 mounted at /; 10 GiB fallocate pressure target with 2 GiB target-free threshold',
        origin: 'http://127.0.0.1:4173',
        evidence_level: 'genuine-disk-backed-browser-remote-evidence',
        evidence_commit: '529d937a20e148e083f65207fed7c9a571a6af24'
      },
      exit_status: 0,
      result: 'BLOCKED',
      summary: 'Disk-backed Chromium B4 execution completed on ext4 with CDP usage/quota and fresh-context recovery capture; the encrypted record survived reload and fresh restart, no browser diagnostic was available, and no attributable eviction occurred.',
      evidence_path: 'docs/M4_BROWSER_ACCEPTANCE_REMOTE_EVIDENCE/48009200106/evidence.json',
      evidence_sha256: 'd4fb90500e1b3ea08dea007e0c9cbdfac8a981c32441fa067c4ec3ce73d7ef36',
      reviewer: null
    },
    {
      id: 'm4-b4-loopback-setup-gha-48031962525',
      requirement_ids: ['B4'],
      command: 'gh run 48031962525; GitHub Actions workflow_dispatch run_mode=b4-loopback-ext4',
      working_directory: '.',
      commit: '45fcfb486e562a3c6857387dd3272e860772de9c',
      created_at: isoDateOnly(),
      environment: {
        runtime: 'GitHub Actions ubuntu-latest; loopback-ext4 setup route',
        evidence_level: 'genuine-browser-route-setup-failed-before-harness',
        route: 'b4-loopback-ext4',
        no_acceptance_artifact: true
      },
      exit_status: 1,
      result: 'BLOCKED',
      summary: 'The materially different loopback-ext4 workflow failed during environment preparation and raw-evidence persistence before the server or B4 harness ran; no pressure case, record observation or evidence hash exists.',
      evidence_path: 'docs/M4_B4_EVICTION_ANALYSIS.md',
      evidence_sha256: null,
      reviewer: null
    },
    {
      id: 'm4-b4-loopback-setup-gha-48032519696',
      requirement_ids: ['B4'],
      command: 'gh run 48032519696; GitHub Actions workflow_dispatch run_mode=b4-loopback-ext4',
      working_directory: '.',
      commit: 'de9986514e06911e4f7a97bd8fa8fa5fa4eba50b',
      created_at: isoDateOnly(),
      environment: {
        runtime: 'GitHub Actions ubuntu-latest; loopback-ext4 setup route after explicit losetup fallback correction',
        evidence_level: 'genuine-browser-route-setup-failed-before-harness',
        route: 'b4-loopback-ext4',
        no_acceptance_artifact: true
      },
      exit_status: 1,
      result: 'BLOCKED',
      summary: 'The corrected loopback-ext4 workflow again failed during environment preparation and raw-evidence persistence before the server or B4 harness ran; no pressure case, record observation or evidence hash exists. No failure cause is inferred because the runner log host was inaccessible.',
      evidence_path: 'docs/M4_B4_EVICTION_ANALYSIS.md',
      evidence_sha256: null,
      reviewer: null
    }
  ];
}

function blockerRecords() {
  return [
    {
      id: 'ENV-PLAYWRIGHT-DOWNLOAD-HOST',
      status: 'PASS',
      requirement_ids: ['B1', 'B3', 'B4', 'B5'],
      category: 'RESOLVED_BY_APPROVED_REMOTE_ENVIRONMENT',
      observed: 'The local sandbox still cannot download the pinned browser artifacts, but the authorized GitHub Actions route supplied real Playwright Chromium and produced inspectable B1/B3/B4-attempt/B5 evidence.',
      evidence: 'docs/M4_BROWSER_ACCEPTANCE_REMOTE_EVIDENCE/47968405390/evidence.json',
      impact: 'No local browser is available; this no longer blocks the approved remote B1/B3/B4-attempt/B5 run.',
      alternatives_attempted: ['npm registry package inspection', 'Playwright install dry-run', 'local/system browser inventory', 'authorized GitHub Actions Chromium run'],
      next_action: 'Use the approved remote route for any subsequent genuine browser case; do not treat local absence as a browser PASS.',
      owner: 'Environment owner'
    },
    {
      id: 'B2-PRIVATE-MODE-POLICY',
      status: 'PASS',
      requirement_ids: ['B2'],
      category: 'RESOLVED_BY_OWNER_POLICY_AND_IMPLEMENTATION',
      observed: 'The owner-authorized policy is persistent profiles only for durable M4 outbox use; private/incognito is ephemeral-only and unsupported for durable use. The updated genuine Chromium run rejected the operation before key/record persistence with OUTBOX_DURABILITY_UNAVAILABLE, empty local/session storage keys and no ordinary persistence fallback.',
      evidence: 'docs/M4_BROWSER_ACCEPTANCE_REMOTE_EVIDENCE/47996905042/m4-B2.json',
      impact: 'B2 is closed only for the explicit policy and tested Chromium boundary; other browsers/devices remain unverified.',
      alternatives_attempted: ['genuine Chromium private-context observation', 'explicit no-fallback diagnostics', 'focused persistent-profile-only implementation test'],
      next_action: 'Preserve the policy implementation and run evidence; do not rerun without a material browser/runtime/policy change.',
      owner: 'Existing owner-authorized M4 closure mandate'
    },
    {
      id: 'B3-NATIVE-QUOTA',
      status: 'PASS',
      requirement_ids: ['B3'],
      category: 'RESOLVED_BY_APPROVED_REMOTE_ENVIRONMENT',
      observed: 'Real Chromium on a constrained native tmpfs profile reported QuotaExceededError with noncompressible IndexedDB pressure; the pre-created encrypted outbox key remained available and the outbox transaction failed closed without a stored record or plaintext.',
      evidence: 'docs/M4_BROWSER_ACCEPTANCE_REMOTE_EVIDENCE/47968405390/evidence.json',
      impact: 'B3 native quota-pressure behavior is verified for the recorded Chromium/profile boundary; other browsers/devices remain unverified.',
      alternatives_attempted: ['genuine Chromium IndexedDB pressure attempt with storage estimate capture', 'constrained native tmpfs profile', 'pre-created M2 key and post-pressure outbox write'],
      next_action: 'Preserve the exact evidence and do not generalize beyond the recorded browser/profile boundary.',
      owner: 'Environment owner'
    },
    {
      id: 'ENV-BROWSER-EVICTION',
      status: 'BLOCKED',
      requirement_ids: ['B4'],
      category: 'WAITING_ON_ATTRIBUTABLE_EVICTION_EVENT',
      observed: 'Disk-backed B4 run 48009200106 executed on ext4 /dev/nvme0n1p1 with Chromium 159.0.8154.6, a 10 GiB fallocate pressure allocation, web/CDP usage-quota captures and a fresh-context recovery check. The encrypted record remained ready with the same redacted digest after reload and restart; the pressure cap left approximately 81 GiB free, no browser diagnostic was available and no attributable quota-manager/OS eviction occurred.',
      evidence: 'docs/M4_BROWSER_ACCEPTANCE_REMOTE_EVIDENCE/48009200106/evidence.json',
      impact: 'B4 cannot be accepted from filesystem pressure, record survival/loss alone or absent browser/OS attribution.',
      alternatives_attempted: ['genuine Chromium tmpfs negative attempts', 'genuine Chromium large-root ext4 pressure attempt', 'CDP Storage.getUsageAndQuota and web storage observability', 'browser diagnostic capture with no attributable event', 'loopback-ext4 dispatch 48031962525 failed before harness execution with no acceptance artifact', 'corrected loopback-ext4 dispatch 48032519696 again failed before harness execution with no acceptance artifact'],
      next_action: 'Do not dispatch another B4 route from this checkpoint. The Browser/OS acceptance environment owner must obtain the runner setup logs/root cause for 48031962525 and 48032519696 and, only if a materially different approved environment can execute the harness, decide whether to run the same no-clearing/no-profile-deletion procedure. Any future result must include the exact-origin diagnostic, encrypted-record loss and fresh-context recovery; otherwise retain BLOCKED. Do not repeat tmpfs or unchanged large-root ext4.',
      owner: 'Browser/OS acceptance environment owner (existing M4 mandate; individual identity not recorded)'
    },
    {
      id: 'ENV-PHYSICAL-IOS',
      status: 'BLOCKED',
      requirement_ids: ['B6', 'M4-22'],
      category: 'WAITING_ON_ENVIRONMENT',
      observed: 'No adb, xcrun, ios-deploy, simulator or named physical iPhone is available. The required iPhone 13 mini and iPhone 16 manifests, captures and hashes do not exist.',
      evidence: 'docs/M4_B6_PHYSICAL_DEVICE_PROCEDURE.md',
      impact: 'Named-device Safari/PWA evidence cannot be produced or accepted.',
      alternatives_attempted: ['local device-tool inventory', 'desktop Chromium evidence (insufficient for named iOS coverage)', 'complete physical-device procedure and capture/hash checklist'],
      next_action: 'Physical-device acceptance owner must assign AETHER-M4-B6-IPHONE13MINI-01 and AETHER-M4-B6-IPHONE16-01 (or record an approved narrower scope), provide iOS/Safari/WebKit builds, execute persistence/restart/private/quota/eviction/interruption/offline-reconnection cases and validate the signed bundles with scripts/m4-b6-evidence.mjs.',
      owner: 'Physical-device acceptance owner (named person not provided)'
    },
    {
      id: 'REVIEW-C1-C4',
      status: 'UNVERIFIED',
      requirement_ids: ['C1', 'C2', 'C3', 'C4'],
      category: 'WAITING_ON_INDEPENDENT_REVIEW',
      observed: 'The exact review target and source/test hashes are prepared, but no named qualified independent reviewer, conflict disclosure, remediation tracker or signed C1-C4 report exists.',
      evidence: 'docs/M4_INDEPENDENT_REVIEW_PACKAGE.md',
      impact: 'Cryptographic/protocol acceptance cannot close; internal or unsigned review is not acceptance.',
      alternatives_attempted: ['exact-commit review package and signed-report template', 'requirement-level appointment escalation'],
      next_action: 'Project owner must appoint a named reviewer independent of the implementation/acceptance authors; reviewer verifies commit a5932715908f658f7619af21f22c65866c87e268 and docs/M4_INDEPENDENT_REVIEW_MANIFEST.json, discloses conflicts, examines applicable authentication/enrollment/E2EE/trust boundaries, signs all C1-C4 sections, and tracks/remediates/retests critical/high findings.',
      owner: 'Project owner (named person not provided)'
    }
  ];
}

export async function buildProjection() {
  const canonical = await loadCanonicalRequirements();
  const repository = repositorySnapshot();
  const verification = { schema_version: 1, generated_by: 'scripts/aether-continuity.mjs', records: verificationRecords() };
  const blockers = { schema_version: 1, generated_by: 'scripts/aether-continuity.mjs', blockers: blockerRecords() };
  const requirementsDigest = sha256(JSON.stringify(canonical));
  const verificationDigest = sha256(JSON.stringify(verification));
  const blockerDigest = sha256(JSON.stringify(blockers));
  const counts = summarizeRequirements(canonical.requirements);
  const project = {
    schema_version: 1,
    project: 'AETHER',
    last_updated_utc: null,
    generated_by: 'scripts/aether-continuity.mjs',
    repository,
    execution: {
      current_milestone: 'Master Canon implementation continuation',
      current_task_id: 'CANON-CONTINUATION',
      next_action: 'Preserve B1/B2/B3/B5 and the disk-backed B4 BLOCKED evidence; preserve CANON-20-361 and the five focused agency boundary requirements as repository-local PASS evidence; await the Browser/OS environment-owner response in issue #4 and do not dispatch another B4 route without complete setup/persistence diagnostics or a materially different approved environment. Execute B6 on the named physical devices through issue #2 and appoint the independent C1-C4 reviewer through issue #3. Do not repeat unchanged B4 pressure paths, browser cases or passed local tests.',
      mode: 'IMPLEMENTATION',
      last_session_summary: 'Genuine disk-backed B4 run 48009200106 on large-root ext4 captured browser/CDP/filesystem evidence and fresh-context recovery; the record survived with no attributable eviction, so B4 remains BLOCKED. Loopback-ext4 runs 48031962525 and 48032519696 both failed before the server/harness and produced no acceptance artifact; no failure cause is inferred because runner logs were inaccessible. CANON-20-361 is PASS from npm test 179/179 at e7baf5947c94bb67983c9fb462fc1c5bb08a074b, and five repository-local agency boundary requirements are PASS from focused 5/5 tests at 4e0a033e33863396f06db07471dfc6bc946b17b3. B1/B2/B3/B5 remain bounded PASS, B6 remains BLOCKED, C1-C4 remain UNVERIFIED and M4 remains NOT ACCEPTED.'
    },
    completion: {
      mandatory_requirements_total: canonical.requirement_count,
      pass: counts.PASS,
      fail: counts.FAIL,
      blocked: counts.BLOCKED,
      unverified: counts.UNVERIFIED,
      owner_decisions_pending: ['independent C1-C4 reviewer appointment'],
      release_authorized: false
    },
    integrity: {
      requirements_register_sha256: requirementsDigest,
      source_requirements_sha256: canonical.source_sha256,
      verification_index_sha256: verificationDigest,
      blocker_register_sha256: blockerDigest,
      last_consistency_check_utc: null
    },
    evidence_level: 'derived-project-memory; not acceptance evidence'
  };
  return { canonical, project, verification, blockers };
}

async function trackedArtifactRegistry() {
  const files = git(['ls-files'], { allowFailure: true }).split('\n').filter(Boolean)
    .filter((path) => !path.startsWith('.aether/'));
  const artifacts = [];
  for (const path of files) {
    const absolute = join(ROOT, path);
    if (!existsSync(absolute)) continue;
    const stat = await import('node:fs/promises').then(({ stat }) => stat(absolute));
    if (!stat.isFile()) continue;
    artifacts.push({
      artifact_id: `path:${path}`,
      path,
      type: path.startsWith('tests/') ? 'test' : path.startsWith('docs/') ? 'documentation-or-evidence' : path.startsWith('src/') ? 'source' : path.startsWith('scripts/') ? 'tooling' : 'repository',
      provenance: 'PRE_EXISTING',
      first_seen_commit: null,
      change_commits: [],
      current_sha256: await sha256File(absolute),
      related_requirement_ids: [],
      verification_ids: [],
      generator: null,
      generation_command: null
    });
  }
  return { schema_version: 1, generated_by: 'scripts/aether-continuity.mjs', captured_commit: git(['rev-parse', 'HEAD'], { allowFailure: true }) || null, artifacts };
}

export async function snapshot() {
  const projection = await buildProjection();
  const registry = await trackedArtifactRegistry();
  await mkdir(join(CONTROL_DIR, 'evidence'), { recursive: true });
  await writeJson(CONTROL_FILES.requirements, projection.canonical);
  await writeJson(CONTROL_FILES.project, projection.project);
  await writeJson(CONTROL_FILES.verification, projection.verification);
  await writeJson(CONTROL_FILES.blockers, projection.blockers);
  await writeJson(CONTROL_FILES.artifacts, registry);
  return projection.project;
}

function requiredFiles() {
  return Object.values(CONTROL_FILES);
}

export async function check() {
  const missing = requiredFiles().filter((path) => !existsSync(path));
  if (missing.length) throw new Error(`missing continuity files: ${missing.map((path) => relative(ROOT, path)).join(', ')}`);
  const project = await readJson(CONTROL_FILES.project);
  const requirements = await readJson(CONTROL_FILES.requirements);
  const verification = await readJson(CONTROL_FILES.verification);
  const blockers = await readJson(CONTROL_FILES.blockers);
  const artifacts = await readJson(CONTROL_FILES.artifacts);
  const canonical = await loadCanonicalRequirements();
  const errors = [];
  if (requirements.requirement_count !== canonical.requirement_count) errors.push('continuity requirement count does not match canonical register');
  if (requirements.source_sha256 !== canonical.source_sha256) errors.push('continuity requirement source hash is stale');
  if (new Set(requirements.requirements.map((item) => item.id)).size !== requirements.requirements.length) errors.push('continuity requirement IDs are not unique');
  for (const item of requirements.requirements) if (!ALLOWED_STATUSES.includes(item.status)) errors.push(`invalid requirement status ${item.id}: ${item.status}`);
  for (const item of verification.records || []) if (!ALLOWED_STATUSES.includes(item.result)) errors.push(`invalid verification result ${item.id}: ${item.result}`);
  for (const item of blockers.blockers || []) if (!['BLOCKED', 'UNVERIFIED', 'PASS', 'FAIL'].includes(item.status)) errors.push(`invalid blocker status ${item.id}: ${item.status}`);
  if (project.project !== 'AETHER') errors.push('project state is not for AETHER');
  if (project.completion?.mandatory_requirements_total !== requirements.requirement_count) errors.push('project completion count does not match requirements');
  const counts = summarizeRequirements(requirements.requirements);
  for (const status of ALLOWED_STATUSES) if (project.completion?.[status.toLowerCase()] !== counts[status]) errors.push(`project count mismatch for ${status}`);
  const result = { ok: errors.length === 0, errors, currentRepository: repositorySnapshot(), recordedRepository: project.repository, requirementCount: requirements.requirement_count, completion: project.completion };
  if (!result.ok) throw Object.assign(new Error('continuity check failed'), { details: result });
  return result;
}

function usage() {
  console.error('Usage: node scripts/aether-continuity.mjs <snapshot|check>');
}

async function main() {
  const command = process.argv[2] || 'check';
  if (command === 'snapshot') {
    const project = await snapshot();
    console.log(JSON.stringify({ ok: true, command, project }, null, 2));
    return;
  }
  if (command === 'check') {
    const result = await check();
    console.log(JSON.stringify(result, null, 2));
    return;
  }
  usage();
  process.exitCode = 2;
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  await main();
}
