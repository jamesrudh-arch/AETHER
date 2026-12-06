import { access, readFile } from 'node:fs/promises';

const requiredFiles = [
  'AETHER_MASTER_CANON.html',
  'docs/AETHER_REQUIREMENTS.json',
  'docs/PHASE3_5_REQUIREMENT_MATRIX.json',
  'docs/PHASE3_5_ACCEPTANCE_RUNBOOK.md',
  'docs/PHASE3_5_EXTERNAL_ACCEPTANCE_PACKAGE.md',
  'docs/PHASE3_5_EXTERNAL_ACCEPTANCE_REGISTER.md',
  'docs/PHASE4_READINESS.md',
  'PHASE3_5_AUDIT.md',
  'TEST_REPORT.md',
  'docs/AETHER_EXECUTION_STATUS.md',
  'docs/AETHER_EXECUTION_STATE.json',
  'docs/real-webllm-evidence/47707574234/evidence.json'
];
for (const file of requiredFiles) await access(file);
const matrix = JSON.parse(await readFile('docs/PHASE3_5_REQUIREMENT_MATRIX.json', 'utf8'));
const inventory = JSON.parse(await readFile('docs/AETHER_REQUIREMENTS.json', 'utf8'));
if (matrix.source.requirementCount !== 408 || matrix.requirements.length !== inventory.requirementCount) throw new Error('Phase 3.5 matrix and canon inventory counts are not synchronized.');
const inventoryIds = inventory.requirements.map((row) => row.id);
const matrixIds = matrix.requirements.map((row) => row.requirementId);
if (new Set(matrixIds).size !== matrixIds.length || matrixIds.some((id, index) => id !== inventoryIds[index])) throw new Error('Phase 3.5 matrix requirement IDs are missing, duplicated or out of canon order.');
if (matrix.manualReview?.reviewer !== 'Arena Agent Mode' || !matrix.manualReview?.reviewedAt || !matrix.manualReview?.method) throw new Error('Matrix is missing top-level manual-review metadata.');
const allowed = new Set(['VERIFIED', 'PARTIALLY VERIFIED', 'BLOCKED BY EXTERNAL REQUIREMENT', 'NOT TESTED', 'FAILED']);
if (matrix.requirements.some((row) => !allowed.has(row.finalClassification))) throw new Error('Matrix contains a classification outside the required vocabulary.');
if (matrix.requirements.some((row, index) => !row.requirementId || !row.originalCriterion || row.originalCriterion !== inventory.requirements[index].exactRequirement || row.inventoryStatus !== inventory.requirements[index].status || !Array.isArray(row.evidence) || row.manualReview?.reviewer !== 'Arena Agent Mode' || !row.manualReview?.basis || !row.manualReview?.limitation || !row.result)) throw new Error('Matrix contains an incomplete, stale or unaudited row.');
if (matrix.requirements.some((row) => row.finalClassification === 'VERIFIED' && row.manualReview.basis === 'external-prerequisite-unavailable')) throw new Error('An externally blocked row is marked VERIFIED.');
const counts = Object.fromEntries([...allowed].map((status) => [status, matrix.requirements.filter((row) => row.finalClassification === status).length]));
for (const status of allowed) if (counts[status] !== matrix.counts?.[status]) throw new Error(`Matrix count mismatch for ${status}.`);
const evidencePaths = [...new Set(matrix.requirements.flatMap((row) => row.evidence.map((entry) => entry.path)).filter(Boolean))];
for (const evidencePath of evidencePaths) await access(evidencePath);
const mappedPaths = [...new Set(matrix.requirements.flatMap((row) => [...row.implementationLocation, ...row.testCoverage]).filter(Boolean))];
for (const mappedPath of mappedPaths) await access(mappedPath);
console.log(`Phase 3.5 acceptance package is reproducible: ${matrix.requirements.length} manually reviewed requirement rows, ${requiredFiles.length} required artifacts.`);
console.log(JSON.stringify(matrix.counts));
console.log(`Validated ${evidencePaths.length} referenced evidence paths and ${mappedPaths.length} mapped source/test paths.`);
console.log('External physical-device/provider gates remain evidence-blocked until their named prerequisites are supplied.');
