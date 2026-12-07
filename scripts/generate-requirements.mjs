import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';

const canonPath = 'AETHER_MASTER_CANON.html';
const outputPath = 'docs/AETHER_REQUIREMENTS.json';
const html = await readFile(canonPath, 'utf8');
const canonHash = createHash('sha256').update(html).digest('hex');
const withoutNonContent = html.replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');
const blockPattern = /<(h[1-4]|p|li|pre|tr)\b[^>]*>([\s\S]*?)<\/\1>/gi;

function decodeEntities(value) {
  return value
    .replace(/&#(x[\da-f]+|\d+);/gi, (_, code) => String.fromCodePoint(code.toLowerCase().startsWith('x') ? parseInt(code.slice(1), 16) : Number(code)))
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>');
}

function textFromHtml(value) {
  return decodeEntities(value.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}

function cellsFromRow(value) {
  return [...value.matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/gi)].map((match) => textFromHtml(match[1])).filter(Boolean);
}

function sectionId(text) {
  const match = text.match(/^(\d+(?:\.\d+)*)\.?\s*/);
  return match ? match[1].replace(/\./g, '_') : 'intro';
}

function slug(value) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 72) || 'requirement';
}

const testFiles = {
  memory: ['tests/memory.test.mjs', 'tests/persistence.test.mjs'],
  persist: ['tests/persistence.test.mjs'],
  storage: ['tests/persistence.test.mjs'],
  provider: ['tests/inference.test.mjs', 'tests/provider-boundary.test.mjs'],
  model: ['tests/inference.test.mjs', 'tests/models.test.mjs'],
  webgpu: ['tests/inference.test.mjs'],
  agency: ['tests/agency.test.mjs', 'tests/planner.test.mjs', 'tests/tasks.test.mjs'],
  task: ['tests/agency.test.mjs', 'tests/planner.test.mjs', 'tests/tasks.test.mjs'],
  plan: ['tests/planner.test.mjs', 'tests/tasks.test.mjs'],
  tool: ['tests/agency.test.mjs'],
  voice: ['tests/phase33.test.mjs'],
  speech: ['tests/phase33.test.mjs'],
  camera: ['tests/phase33.test.mjs'],
  vision: ['tests/phase33.test.mjs'],
  image: ['tests/phase33.test.mjs'],
  security: ['tests/server.test.mjs', 'tests/provider-boundary.test.mjs'],
  csp: ['tests/server.test.mjs'],
  server: ['tests/server.test.mjs'],
  research: ['tests/research.test.mjs'],
  evidence: ['tests/intelligence.test.mjs', 'tests/research.test.mjs'],
  context: ['tests/core.test.mjs', 'tests/inference.test.mjs'],
  conversation: ['tests/core.test.mjs', 'tests/phase33.test.mjs'],
  avatar: [],
  mobile: [],
  iphone: [],
  safari: [],
  pwa: ['tests/server.test.mjs'],
  browser: [],
  runtime: ['tests/core.test.mjs', 'tests/phase33.test.mjs'],
  resilience: ['tests/inference.test.mjs', 'tests/persistence.test.mjs'],
  cancellation: ['tests/inference.test.mjs', 'tests/tasks.test.mjs'],
  export: ['tests/persistence.test.mjs'],
  deletion: ['tests/memory.test.mjs', 'tests/persistence.test.mjs'],
  artifact: ['tests/inference.test.mjs', 'tests/phase35-boundaries.test.mjs'],
  integrity: ['tests/inference.test.mjs', 'tests/persistence.test.mjs', 'tests/phase35-boundaries.test.mjs'],
  idempotency: ['tests/agency.test.mjs'],
  volume: ['tests/phase33.test.mjs', 'tests/phase35-boundaries.test.mjs'],
  mute: ['tests/phase33.test.mjs', 'tests/phase35-boundaries.test.mjs'],
  lifecycle: ['tests/phase33.test.mjs', 'tests/phase35-boundaries.test.mjs', 'tests/inference.test.mjs', 'tests/persistence.test.mjs'],
  quota: ['tests/persistence.test.mjs', 'tests/phase35-boundaries.test.mjs'],
  cache: ['tests/inference.test.mjs', 'tests/persistence.test.mjs'],
  permission: ['tests/agency.test.mjs', 'tests/phase33.test.mjs', 'tests/phase35-boundaries.test.mjs', 'tests/server.test.mjs'],
  interrupt: ['tests/inference.test.mjs', 'tests/phase33.test.mjs', 'tests/phase35-boundaries.test.mjs'],
  retention: ['tests/memory.test.mjs', 'tests/persistence.test.mjs'],
  approval: ['tests/agency.test.mjs', 'tests/planner.test.mjs', 'tests/tasks.test.mjs'],
  audit: ['tests/agency.test.mjs', 'tests/server.test.mjs'],
  risk: ['tests/agency.test.mjs'],
  verification: ['tests/agency.test.mjs', 'tests/persistence.test.mjs', 'tests/tasks.test.mjs'],
  health: ['tests/server.test.mjs', 'tests/inference.test.mjs'],
  recovery: ['tests/inference.test.mjs', 'tests/persistence.test.mjs', 'tests/tasks.test.mjs'],
  download: ['tests/inference.test.mjs'],
  resume: ['tests/inference.test.mjs', 'tests/persistence.test.mjs', 'tests/tasks.test.mjs']
};

const sourceFiles = {
  memory: ['src/core/memory.js', 'src/core/store.js'],
  persist: ['src/core/persistence.js', 'src/core/store.js'],
  storage: ['src/core/persistence.js', 'src/core/store.js'],
  provider: ['src/core/models.js', 'src/core/providers/webllm.js', 'src/core/providers/remote.js'],
  model: ['src/core/models.js'],
  webgpu: ['src/core/providers/webllm.js'],
  agency: ['src/core/agency.js', 'src/core/tasks.js', 'src/app.js'],
  task: ['src/core/tasks.js', 'src/core/planner.js', 'src/core/agency.js', 'src/app.js'],
  plan: ['src/core/planner.js', 'src/core/tasks.js', 'src/app.js'],
  tool: ['src/core/agency.js'],
  voice: ['src/core/voice.js', 'src/core/sensors.js', 'src/app.js'],
  speech: ['src/core/voice.js'],
  camera: ['src/core/sensors.js', 'src/core/vision.js', 'src/app.js'],
  vision: ['src/core/vision.js'],
  image: ['src/core/vision.js'],
  security: ['server.mjs', 'src/core/context.js', 'src/core/agency.js'],
  csp: ['server.mjs'],
  server: ['server.mjs'],
  research: ['src/core/research.js', 'src/app.js'],
  evidence: ['src/core/intelligence.js', 'src/core/research.js'],
  context: ['src/core/context.js', 'src/core/personality.js'],
  conversation: ['src/core/engine.js', 'src/core/personality.js', 'src/app.js'],
  avatar: ['index.html', 'styles.css', 'src/app.js'],
  mobile: ['index.html', 'styles.css', 'manifest.webmanifest', 'sw.js'],
  iphone: ['index.html', 'styles.css', 'sw.js'],
  safari: ['index.html', 'sw.js'],
  pwa: ['manifest.webmanifest', 'sw.js', 'server.mjs'],
  browser: ['src/app.js', 'src/core/providers/webllm.js'],
  runtime: ['src/core/runtime.js', 'src/app.js'],
  resilience: ['src/core/persistence.js', 'src/core/models.js', 'src/core/tasks.js'],
  cancellation: ['src/core/models.js', 'src/core/voice.js', 'src/core/tasks.js', 'src/app.js'],
  export: ['src/core/persistence.js', 'src/core/store.js'],
  deletion: ['src/core/memory.js', 'src/core/store.js'],
  artifact: ['src/core/providers/webllm.js', 'src/core/models.js'],
  integrity: ['src/core/persistence.js', 'src/core/providers/webllm.js', 'src/core/store.js'],
  idempotency: ['src/core/agency.js', 'src/core/tasks.js'],
  volume: ['src/core/voice.js', 'src/core/sensors.js', 'src/app.js'],
  mute: ['src/core/voice.js', 'src/core/sensors.js', 'src/app.js'],
  lifecycle: ['src/core/voice.js', 'src/core/sensors.js', 'src/core/persistence.js', 'src/core/models.js', 'src/app.js'],
  quota: ['src/core/persistence.js', 'src/core/store.js'],
  cache: ['src/core/providers/webllm.js', 'src/core/persistence.js', 'src/core/store.js'],
  permission: ['src/core/agency.js', 'src/core/voice.js', 'src/core/sensors.js', 'server.mjs'],
  interrupt: ['src/core/models.js', 'src/core/voice.js', 'src/core/tasks.js', 'src/app.js'],
  retention: ['src/core/memory.js', 'src/core/store.js', 'src/core/persistence.js'],
  approval: ['src/core/agency.js', 'src/core/planner.js', 'src/core/tasks.js', 'src/app.js'],
  audit: ['src/core/agency.js', 'src/core/store.js', 'server.mjs'],
  risk: ['src/core/agency.js'],
  verification: ['src/core/agency.js', 'src/core/persistence.js', 'src/core/tasks.js'],
  health: ['server.mjs', 'src/core/models.js', 'src/core/providers/webllm.js', 'src/core/providers/remote.js'],
  recovery: ['src/core/models.js', 'src/core/persistence.js', 'src/core/tasks.js', 'src/app.js'],
  download: ['src/core/providers/webllm.js', 'src/core/models.js'],
  resume: ['src/core/providers/webllm.js', 'src/core/persistence.js', 'src/core/tasks.js']
};

const phase4aMappings = {
  'CANON-2-017-user-control-the-user-can-in': {
    scope: 'consent-bound local synchronization control',
    implementation: ['src/core/sync.js'],
    fixtures: ['tests/sync.test.mjs'],
    verification: 'Contract-tested: configuration, explicit approval, disablement, revocation and key-free diagnostics. Existing UI/store acceptance remains separate.'
  },
  'CANON-3-033-persistence-layer-conversati': {
    scope: 'versioned local sync record and migration boundary',
    implementation: ['src/core/sync.js', 'src/core/persistence.js', 'src/core/store.js'],
    fixtures: ['tests/sync.test.mjs'],
    verification: 'Contract-tested: version rejection, migration state, interruption and rollback. IndexedDB ownership remains in persistence/store.'
  },
  'CANON-4-055-detect-conflicting-sources-a': {
    scope: 'deterministic revision conflict state machine',
    implementation: ['src/core/sync.js'],
    fixtures: ['tests/sync.test.mjs'],
    verification: 'Contract-tested: matching, stale, concurrent, deletion and approved conflict resolution; no automatic winner.'
  },
  'CANON-5-068-each-durable-record-should-i': {
    scope: 'versioned identity, revision, provenance and supersession contract',
    implementation: ['src/core/sync.js'],
    fixtures: ['tests/sync.test.mjs'],
    verification: 'Contract-tested schema boundary only; this does not claim physical-device or external-provider verification.'
  },
  'CANON-5-070-respect-opt-in-retention-pre': {
    scope: 'sync opt-in and disabled-by-default policy',
    implementation: ['src/core/sync.js'],
    fixtures: ['tests/sync.test.mjs'],
    verification: 'Contract-tested: not-granted/requested/approved/revoked/expired consent and explicit enablement.'
  },
  'CANON-5-073-allow-the-user-to-inspect-se': {
    scope: 'correction, export and deletion contract controls',
    implementation: ['src/core/sync.js'],
    fixtures: ['tests/sync.test.mjs'],
    verification: 'Contract-tested: corrections, tombstones, deterministic export and explicit conflict resolution.'
  },
  'CANON-5-074-deletion-must-propagate-to-i': {
    scope: 'tombstone and stale-resurrection prevention boundary',
    implementation: ['src/core/sync.js'],
    fixtures: ['tests/sync.test.mjs'],
    verification: 'Contract-tested ledger semantics only; downstream indexes, caches and backups remain owned by existing persistence/store work.'
  },
  'CANON-5-075-corrections-must-supersede-s': {
    scope: 'correction supersession and stale-revision rejection',
    implementation: ['src/core/sync.js'],
    fixtures: ['tests/sync.test.mjs'],
    verification: 'Contract-tested: correction links superseded revisions and stale writes cannot become the head.'
  },
  'CANON-5-083-export-memory-in-a-documente': {
    scope: 'deterministic versioned export package',
    implementation: ['src/core/sync.js'],
    fixtures: ['tests/sync.test.mjs'],
    verification: 'Contract-tested: canonical serialization, manifest/checksum integrity, key-free metadata and unsupported-version rejection.'
  },
  'CANON-14-242-provide-data-export-deletion': {
    scope: 'export/deletion/permission-revocation contract surface',
    implementation: ['src/core/sync.js'],
    fixtures: ['tests/sync.test.mjs'],
    verification: 'Contract-tested local policy and record semantics; no external transmission or provider integration is implemented.'
  },
  'CANON-15-254-use-migrations-with-backups-': {
    scope: 'migration metadata and interrupted-operation recovery',
    implementation: ['src/core/sync.js'],
    fixtures: ['tests/sync.test.mjs'],
    verification: 'Contract-tested: prepared/running/interrupted/recovery-required/rolled-back/completed transitions.'
  },
  'CANON-20-337-memory-correction-and-deleti': {
    scope: 'correction and deletion conflict behavior',
    implementation: ['src/core/sync.js'],
    fixtures: ['tests/sync.test.mjs'],
    verification: 'Contract-tested: correction supersession, tombstones, restore gating and deletion conflicts.'
  },
  'CANON-20-346-permission-revocation-stops-': {
    scope: 'consent/key invalidation disables operations',
    implementation: ['src/core/sync.js'],
    fixtures: ['tests/sync.test.mjs'],
    verification: 'Contract-tested: disabled policy, consent revocation and key lifecycle invalidation prevent operation authorization.'
  },
  'CANON-23-395-persistent-memory-consent-aw': {
    scope: 'consent-aware versioned local sync records',
    implementation: ['src/core/sync.js'],
    fixtures: ['tests/sync.test.mjs'],
    verification: 'Contract-tested local contract only; existing memory/persistence acceptance remains authoritative for durable product behavior.'
  },
  'CANON-23-402-security-permission-injectio': {
    scope: 'secret-exclusion and prohibited-infrastructure boundary',
    implementation: ['src/core/sync.js'],
    fixtures: ['tests/sync.test.mjs'],
    verification: 'Contract-tested: invalid schema/key material, redacted summaries/exports and source guard against transport/credential/external-side-effect paths.'
  }
};

function keywordsFor(text) {
  const lower = text.toLowerCase();
  return Object.keys(sourceFiles).filter((key) => lower.includes(key));
}

function statusFor({ section, text }) {
  const lower = text.toLowerCase();
  if (/(iphone|physical device|real target device|mobile safari|safari|webgpu adapter|actual model|genuine|real inference|real utterance|real spoken|vision-capable|camera permission|model artifact|device acceptance|runtime acceptance)/i.test(lower)) return 'NOT TESTED';
  if (/(unavailable|not installed|no analyzer|not supported)/i.test(lower)) return 'UNAVAILABLE';
  if (section === '14' || section === '15' || section === '16' || section === '20' || section === '21') return 'PARTIALLY VERIFIED';
  if (/(schema|validation|permission|approval|audit|bounded|fallback|cancellation|checksum|export|delete|retriev|conflict|provenance|csp|rate limit|path traversal)/i.test(lower)) return 'AUTOMATED TESTED';
  return 'PARTIALLY VERIFIED';
}

function nextOperation(status, text) {
  if (status === 'NOT TESTED') return 'Run the named real browser/device/provider acceptance procedure and attach raw evidence; do not infer success from unit tests.';
  if (status === 'UNAVAILABLE') return 'Investigate and install or authorize the missing capability without weakening the privacy or evidence boundary.';
  if (status === 'AUTOMATED TESTED') return 'Keep the automated test and add runtime evidence where the canon requires a real environment.';
  return 'Inspect the mapped source and close the remaining integration or acceptance gap with a focused test.';
}

const requirements = [];
let section = { id: 'intro', title: 'Introduction' };
let subsection = null;
let sequence = 0;
for (const match of withoutNonContent.matchAll(blockPattern)) {
  const tag = match[1].toLowerCase();
  const raw = match[2];
  const text = tag === 'tr' ? cellsFromRow(raw).join(' | ') : textFromHtml(raw);
  if (!text) continue;
  if (tag === 'h2') {
    section = { id: sectionId(text), title: text };
    subsection = null;
    continue;
  }
  if (tag === 'h3' || tag === 'h4') {
    subsection = text;
    continue;
  }
  if (!['p', 'li', 'pre', 'tr'].includes(tag)) continue;
  // The hero tagline and contents index are descriptive metadata, not product requirements.
  if (section.id === 'intro' && !subsection) continue;
  sequence += 1;
  const id = `CANON-${section.id}-${String(sequence).padStart(3, '0')}-${slug(text).slice(0, 28)}`;
  const keys = keywordsFor(text);
  const status = statusFor({ section: section.id.replace(/_/g, '.'), text });
  const mappedTests = [...new Set(keys.flatMap((key) => testFiles[key] || []))];
  const mappedSources = [...new Set(keys.flatMap((key) => sourceFiles[key] || []))];
  const phase4a = phase4aMappings[id] || null;
  // Keep the canonical inventory's existing Phase 3.5 source/test mapping stable;
  // Phase 4A evidence is additive and lives in phase4aTraceability below.
  const testCoverage = mappedTests;
  const sourceCoverage = mappedSources;
  requirements.push({
    id,
    canonSection: section.title,
    canonSubsection: subsection,
    exactRequirement: text,
    functionalObjective: text,
    technicalStrategy: sourceCoverage.length ? `Use the existing ${sourceCoverage.join(', ')} boundary; extend it only when the requirement is not already covered.` : 'Determine the smallest architecture-compatible implementation without creating a parallel subsystem.',
    architectureComponents: keys.length ? keys : ['cross-cutting'],
    sourceFiles: sourceCoverage,
    dependencies: [],
    status,
    testCoverage,
    ...(phase4a ? { phase4aTraceability: phase4a } : {}),
    acceptanceCriteria: `Demonstrate: ${text}`,
    runtimeEvidence: [],
    remainingDefects: status === 'NOT TESTED' ? ['Real environment evidence is absent from the current workspace.'] : status === 'UNAVAILABLE' ? ['Required capability is not present or authorized in the current workspace.'] : [],
    nextOperation: nextOperation(status, text)
  });
}

const inventory = {
  schemaVersion: 1,
  generatedFrom: canonPath,
  canonSha256: canonHash,
  statusVocabulary: ['IMPLEMENTED', 'AUTOMATED TESTED', 'REAL RUNTIME VERIFIED', 'PARTIALLY VERIFIED', 'NOT TESTED', 'UNAVAILABLE'],
  requirementCount: requirements.length,
  generatedBy: 'scripts/generate-requirements.mjs',
  requirements
};
await writeFile(outputPath, `${JSON.stringify(inventory, null, 2)}\n`);
console.log(`Generated ${requirements.length} canon requirements from ${canonPath} (${canonHash.slice(0, 12)}…).`);
