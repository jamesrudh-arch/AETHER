import { createId, nowIso } from './id.js';
import { claimFromMemory, detectContradictions, tokenize } from './intelligence.js';

export const EVIDENCE_CLASSES = Object.freeze(['user-approved-fact', 'user-statement', 'assumption', 'research-finding', 'model-interpretation', 'working-note']);

export const RETENTION_POLICIES = Object.freeze({
  working: { label: 'Working', days: 1, defaultImportance: 0.45 },
  episodic: { label: 'Episodic', days: 180, defaultImportance: 0.55 },
  project: { label: 'Project', days: null, defaultImportance: 0.72 },
  semantic: { label: 'Semantic', days: null, defaultImportance: 0.7 },
  procedural: { label: 'Procedural', days: null, defaultImportance: 0.75 },
  environmental: { label: 'Environmental', days: 90, defaultImportance: 0.5 },
  reflective: { label: 'Reflective', days: 365, defaultImportance: 0.6 }
});

function clamp(value, minimum = 0, maximum = 1) {
  return Math.max(minimum, Math.min(maximum, Number.isFinite(value) ? value : minimum));
}

function daysSince(value, nowMs) {
  const time = new Date(value || 0).getTime();
  if (!Number.isFinite(time) || time <= 0) return 0;
  return Math.max(0, (nowMs - time) / 86400000);
}

function tokenOverlap(query, content) {
  const queryTokens = new Set(tokenize(query));
  const contentTokens = new Set(tokenize(content));
  if (!queryTokens.size || !contentTokens.size) return 0;
  let intersection = 0;
  for (const token of queryTokens) if (contentTokens.has(token)) intersection += 1;
  return intersection / queryTokens.size;
}

function normalizedContent(value) {
  return String(value || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

export function duplicateMemoryScore(left, right) {
  const leftText = normalizedContent(typeof left === 'string' ? left : left?.content);
  const rightText = normalizedContent(typeof right === 'string' ? right : right?.content);
  if (!leftText || !rightText) return 0;
  if (leftText === rightText) return 1;
  const overlap = tokenOverlap(leftText, rightText);
  const reverseOverlap = tokenOverlap(rightText, leftText);
  return Math.max(overlap, reverseOverlap) * 0.85;
}

export function findDuplicateMemory(memories = [], candidate = {}, { threshold = 0.78, projectId = null } = {}) {
  const candidateScope = projectId || null;
  return memories
    .filter((memory) => memory?.status === 'active')
    .filter((memory) => (memory.projectId || null) === candidateScope)
    .map((memory) => ({ memory, score: duplicateMemoryScore(memory, candidate) }))
    .filter((match) => match.score >= threshold)
    .sort((left, right) => right.score - left.score)[0] || null;
}

function inferEvidenceClass(source = '', requested = '') {
  if (EVIDENCE_CLASSES.includes(requested)) return requested;
  const value = String(source).toLowerCase();
  if (value.includes('research')) return 'research-finding';
  if (value.includes('inference') || value.includes('model')) return 'model-interpretation';
  if (value.includes('assumption')) return 'assumption';
  if (value.includes('user-approved') || value.includes('user-correction') || value.includes('user-edited')) return 'user-approved-fact';
  return 'user-statement';
}

function authorityFor(memory) {
  const source = String(memory.source || '').toLowerCase();
  if (source.includes('user-correction')) return 1;
  if (source.includes('user-approved') || source.includes('user-edited')) return 0.95;
  if (source.includes('import')) return 0.7;
  if (source.includes('research')) return 0.65;
  if (source.includes('inference') || source.includes('model')) return 0.35;
  return 0.55;
}

export function retentionPolicy(type = 'semantic') {
  return RETENTION_POLICIES[type] || RETENTION_POLICIES.semantic;
}

export function isRetentionEligible(memory, { now = Date.now(), currentSessionId = '', projectId = '' } = {}) {
  if (!memory || memory.status !== 'active') return false;
  if (memory.retention === 'session' && currentSessionId && memory.sessionId && memory.sessionId !== currentSessionId) return false;
  if (projectId && memory.projectId && memory.projectId !== projectId) return false;
  const policy = retentionPolicy(memory.type);
  return policy.days === null || daysSince(memory.updatedAt || memory.createdAt, now) <= policy.days;
}

export function createMemoryRecord({ content, type = 'semantic', source = 'user-approved', evidenceClass = '', confidence = 1, context = '', importance, retention, provenance = [], sessionId = '', projectId = null } = {}, { id = createId('mem'), now = nowIso() } = {}) {
  const normalizedType = RETENTION_POLICIES[type] ? type : 'semantic';
  const policy = retentionPolicy(normalizedType);
  const cleanContent = String(content ?? '').trim();
  if (!cleanContent) throw new Error('Memory content cannot be empty');
  return {
    id,
    content: cleanContent,
    type: normalizedType,
    source: String(source || 'user-approved'),
    evidenceClass: inferEvidenceClass(source, evidenceClass),
    confidence: clamp(Number(confidence)),
    importance: clamp(Number(importance ?? policy.defaultImportance)),
    context: String(context || ''),
    provenance: Array.isArray(provenance) ? provenance : [],
    sessionId: String(sessionId || ''),
    projectId: projectId ? String(projectId) : null,
    createdAt: now,
    updatedAt: now,
    lastAccessedAt: null,
    accessCount: 0,
    retention: retention || (policy.days === null ? 'persistent' : `${policy.days}-days`),
    status: 'active',
    editable: true,
    conflictGroup: null,
    supersedes: null,
    correctionOf: null
  };
}

export function normalizeMemoryRecord(memory, { now = nowIso() } = {}) {
  const policy = retentionPolicy(memory?.type);
  const base = createMemoryRecord({
    ...memory,
    content: memory?.content || '',
    type: memory?.type || 'semantic',
    source: memory?.source || 'migrated-record',
    evidenceClass: memory?.evidenceClass || '',
    confidence: memory?.confidence ?? 0.5,
    importance: memory?.importance ?? policy.defaultImportance,
    provenance: memory?.provenance || (memory?.context ? [{ kind: 'legacy-context', detail: memory.context }] : []),
    retention: memory?.retention,
    sessionId: memory?.sessionId,
    projectId: memory?.projectId
  }, { id: memory?.id || createId('mem'), now: memory?.createdAt || now });
  return {
    ...base,
    ...memory,
    content: String(memory?.content || '').trim(),
    type: RETENTION_POLICIES[memory?.type] ? memory.type : 'semantic',
    evidenceClass: inferEvidenceClass(memory?.source, memory?.evidenceClass || base.evidenceClass),
    confidence: clamp(Number(memory?.confidence ?? base.confidence)),
    importance: clamp(Number(memory?.importance ?? base.importance)),
    provenance: Array.isArray(memory?.provenance) ? memory.provenance : base.provenance,
    projectId: memory?.projectId ? String(memory.projectId) : base.projectId,
    status: memory?.status || 'active',
    updatedAt: memory?.updatedAt || memory?.createdAt || now,
    lastAccessedAt: memory?.lastAccessedAt || null,
    accessCount: Number.isFinite(memory?.accessCount) ? memory.accessCount : 0,
    editable: memory?.editable !== false,
    conflictGroup: memory?.conflictGroup || null,
    supersedes: memory?.supersedes || null,
    correctionOf: memory?.correctionOf || null
  };
}

export function scoreMemory(memory, query, { now = Date.now(), currentSessionId = '', projectId = '', type, context = '' } = {}) {
  if (!isRetentionEligible(memory, { now, currentSessionId, projectId })) return { score: 0, eligible: false, reasons: ['inactive-expired-or-out-of-scope'] };
  const lexical = tokenOverlap(query, memory.content);
  const exact = String(query || '').toLowerCase().includes(String(memory.content || '').toLowerCase()) ? 1 : 0;
  const ageDays = daysSince(memory.updatedAt || memory.createdAt, now);
  const policy = retentionPolicy(memory.type);
  const recency = policy.days === null ? 1 / (1 + ageDays / 365) : 1 / (1 + ageDays / Math.max(policy.days, 1));
  const importance = clamp(memory.importance ?? policy.defaultImportance);
  const confidence = clamp(memory.confidence ?? 0.5);
  const typeBoost = type && memory.type === type ? 0.12 : 0;
  const contextBoost = context && tokenOverlap(context, memory.context) > 0 ? 0.08 : 0;
  const accessBoost = Math.min(0.05, (memory.accessCount || 0) * 0.005);
  const score = clamp(lexical * 0.55 + exact * 0.15 + recency * 0.1 + importance * 0.1 + confidence * 0.1 + typeBoost + contextBoost + accessBoost);
  const reasons = [];
  if (lexical > 0) reasons.push(`${Math.round(lexical * 100)}% query overlap`);
  if (exact) reasons.push('exact phrase match');
  if (recency > 0.6) reasons.push('recent');
  if (importance >= 0.7) reasons.push('important');
  if (confidence >= 0.8) reasons.push('high confidence');
  if (typeBoost) reasons.push(`type:${type}`);
  return { score, eligible: true, reasons, factors: { lexical, exact, recency, importance, confidence, typeBoost, contextBoost, accessBoost } };
}

export function searchMemories(memories = [], query = '', options = {}) {
  const limit = options.limit || 5;
  const ranked = memories
    .map((memory) => ({ memory, ranking: scoreMemory(memory, query, options) }))
    .filter(({ ranking }) => ranking.eligible && ranking.score > 0 && (ranking.factors?.lexical > 0 || ranking.factors?.exact > 0))
    .sort((a, b) => b.ranking.score - a.ranking.score || new Date(b.memory.updatedAt) - new Date(a.memory.updatedAt));
  return {
    query: String(query),
    considered: memories.length,
    matches: ranked.slice(0, limit).map(({ memory, ranking }) => ({ memory, score: ranking.score, reasons: ranking.reasons, factors: ranking.factors })),
    records: ranked.slice(0, limit).map(({ memory }) => memory)
  };
}

export function findMemoryConflicts(memories = []) {
  const claims = memories.filter((memory) => memory.status === 'active').map(claimFromMemory);
  return detectContradictions(claims).map((conflict) => ({
    ...conflict,
    memoryIds: conflict.claimIds.map((id) => claims.find((claim) => claim.id === id)?.memoryId).filter(Boolean)
  }));
}

export function resolveMemoryConflict(memories = [], conflict) {
  const candidates = memories.filter((memory) => conflict.memoryIds?.includes(memory.id) && memory.status === 'active');
  const ranked = candidates.map((memory) => ({
    memory,
    authority: authorityFor(memory),
    score: authorityFor(memory) * clamp(memory.confidence ?? 0.5) * (1 + clamp(memory.importance ?? 0.5) * 0.2)
  })).sort((a, b) => b.score - a.score || new Date(b.memory.updatedAt) - new Date(a.memory.updatedAt));
  const winner = ranked[0]?.memory || null;
  const runnerUp = ranked[1]?.memory || null;
  return {
    conflictId: conflict?.id || null,
    winner,
    candidates: ranked,
    requiresConfirmation: Boolean(runnerUp && Math.abs(ranked[0].score - ranked[1].score) < 0.15),
    resolution: winner ? (runnerUp ? 'authority-and-confidence-ranking' : 'single-record') : 'no-active-candidate'
  };
}

export function buildCorrection(previous, content, { source = 'user-correction', context = '', provenance = [] } = {}) {
  const replacement = createMemoryRecord({
    content,
    type: previous.type,
    source,
    evidenceClass: source === 'user-correction' ? 'user-approved-fact' : previous.evidenceClass,
    confidence: 1,
    importance: previous.importance,
    context: context || previous.context,
    provenance: [...(previous.provenance || []), ...provenance, { kind: 'correction', supersedes: previous.id }],
    retention: previous.retention,
    sessionId: previous.sessionId,
    projectId: previous.projectId
  });
  replacement.correctionOf = previous.id;
  replacement.conflictGroup = previous.conflictGroup || `conflict:${previous.id}`;
  return replacement;
}
