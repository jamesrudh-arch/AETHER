import { createId, nowIso } from './id.js';
import { detectContradictions, extractClaims, tokenize } from './intelligence.js';

export const SOURCE_TYPES = Object.freeze({
  official: { label: 'Official / primary', baseReliability: 0.9 },
  peerReviewed: { label: 'Peer reviewed', baseReliability: 0.86 },
  reputableSecondary: { label: 'Reputable secondary', baseReliability: 0.72 },
  documentation: { label: 'Technical documentation', baseReliability: 0.78 },
  userProvided: { label: 'User provided', baseReliability: 0.5 },
  unknown: { label: 'Unknown', baseReliability: 0.3 }
});

function clamp(value, minimum = 0, maximum = 1) {
  return Math.max(minimum, Math.min(maximum, Number.isFinite(value) ? value : minimum));
}

function clean(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

function validUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch {
    return false;
  }
}

function daysSince(value, nowMs) {
  const time = new Date(value || 0).getTime();
  if (!Number.isFinite(time) || time <= 0) return null;
  return Math.max(0, (nowMs - time) / 86400000);
}

export function createResearchSource({ url, title, excerpt, notes = '', sourceType = 'unknown', author = '', publishedAt = null, retrievedAt = nowIso(), license = '', tags = [] } = {}, { id = createId('source'), now = nowIso() } = {}) {
  const source = {
    id,
    url: clean(url),
    title: clean(title),
    excerpt: clean(excerpt),
    notes: clean(notes),
    sourceType: SOURCE_TYPES[sourceType] ? sourceType : 'unknown',
    author: clean(author),
    publishedAt: publishedAt || null,
    retrievedAt: retrievedAt || now,
    license: clean(license),
    tags: Array.isArray(tags) ? tags.map(clean).filter(Boolean) : [],
    createdAt: now,
    updatedAt: now,
    fetchStatus: 'user-ingested',
    claims: [],
    verified: false
  };
  const validation = validateResearchSource(source);
  if (!validation.valid) throw new Error(`Invalid research source: ${validation.errors.join('; ')}`);
  return source;
}

export function validateResearchSource(source) {
  const errors = [];
  if (!source?.title?.trim()) errors.push('title is required');
  if (!source?.excerpt?.trim() && !source?.notes?.trim()) errors.push('an excerpt or note is required');
  if (source?.url && !validUrl(source.url)) errors.push('url must be http(s)');
  if (source?.publishedAt && Number.isNaN(new Date(source.publishedAt).getTime())) errors.push('publishedAt must be a date');
  if (source?.retrievedAt && Number.isNaN(new Date(source.retrievedAt).getTime())) errors.push('retrievedAt must be a date');
  return { valid: errors.length === 0, errors };
}

export function assessSourceReliability(source, { now = Date.now() } = {}) {
  const type = SOURCE_TYPES[source?.sourceType] || SOURCE_TYPES.unknown;
  const ageDays = daysSince(source?.publishedAt, now);
  const freshnessPenalty = ageDays === null ? 0.05 : ageDays > 1095 ? 0.2 : ageDays > 365 ? 0.1 : 0;
  const urlBonus = source?.url && validUrl(source.url) ? 0.05 : -0.1;
  const metadataBonus = source?.author || source?.publishedAt ? 0.03 : 0;
  const score = clamp(type.baseReliability + urlBonus + metadataBonus - freshnessPenalty);
  const reasons = [type.label];
  if (source?.url && validUrl(source.url)) reasons.push('reference URL supplied');
  else reasons.push('no verifiable URL');
  if (ageDays === null) reasons.push('publication date unknown');
  else if (freshnessPenalty) reasons.push('possibly stale');
  else reasons.push('publication date appears current');
  return { score, label: score >= 0.8 ? 'strong' : score >= 0.6 ? 'moderate' : 'weak', ageDays, reasons };
}

export function extractResearchClaims(source) {
  const content = [source.excerpt, source.notes].filter(Boolean).join(' ');
  return extractClaims(content, { source: 'research', context: `source:${source.id}` }).map((claim) => ({
    ...claim,
    sourceId: source.id,
    sourceTitle: source.title,
    sourceUrl: source.url,
    reliability: assessSourceReliability(source).score
  }));
}

function claimOverlap(question, claim) {
  const query = new Set(tokenize(question));
  const words = new Set(tokenize(claim.text));
  if (!query.size || !words.size) return 0;
  let hits = 0;
  for (const token of query) if (words.has(token)) hits += 1;
  return hits / query.size;
}

export function compareResearchSources(sources = [], { question = '', now = Date.now() } = {}) {
  const normalized = sources.map((source) => ({ source, reliability: assessSourceReliability(source, { now }), claims: extractResearchClaims(source) }));
  const claims = normalized.flatMap((entry) => entry.claims);
  const conflicts = detectContradictions(claims).map((conflict) => ({
    ...conflict,
    sourceIds: conflict.claimIds.map((id) => claims.find((claim) => claim.id === id)?.sourceId).filter(Boolean),
    sourceTitles: conflict.claimIds.map((id) => claims.find((claim) => claim.id === id)?.sourceTitle).filter(Boolean),
    status: 'requires-review'
  }));
  const relevantClaims = question ? claims.filter((claim) => claimOverlap(question, claim) > 0) : claims;
  const sourceScores = normalized.map((entry) => ({ id: entry.source.id, title: entry.source.title, reliability: entry.reliability.score, label: entry.reliability.label }));
  return {
    question,
    sources: sourceScores,
    claims: relevantClaims,
    conflicts,
    evidenceSufficient: relevantClaims.length >= 2 && conflicts.length === 0,
    warnings: [
      ...(relevantClaims.length < 2 ? ['Fewer than two relevant claims are available.'] : []),
      ...(conflicts.length ? ['Sources disagree on at least one structured claim; do not collapse the conflict.'] : []),
      ...(normalized.some((entry) => entry.reliability.label === 'weak') ? ['At least one source has weak reliability metadata.'] : [])
    ]
  };
}

export function createResearchReport({ question, sources = [], notes = '' } = {}, { now = nowIso() } = {}) {
  const comparison = compareResearchSources(sources, { question, now: new Date(now).getTime() });
  const status = !comparison.evidenceSufficient ? 'insufficient-evidence' : comparison.conflicts.length ? 'needs-review' : 'draft';
  const findings = comparison.claims.map((claim) => ({
    id: createId('finding'),
    statement: claim.text,
    sourceId: claim.sourceId,
    sourceTitle: claim.sourceTitle,
    sourceUrl: claim.sourceUrl,
    reliability: claim.reliability,
    confidence: clamp(claim.confidence ?? claim.reliability)
  }));
  return {
    id: createId('report'),
    question: clean(question),
    status,
    createdAt: now,
    updatedAt: now,
    sourceIds: sources.map((source) => source.id),
    findings,
    conflicts: comparison.conflicts,
    warnings: [...comparison.warnings, ...(notes ? [] : ['No analyst note was supplied; this is an evidence extract, not a verified conclusion.'])],
    analystNotes: clean(notes),
    limitations: ['Only source material explicitly ingested into AETHER is represented.', 'Reliability scores are heuristics and do not prove correctness.', 'The browser has not been allowed to claim that arbitrary URLs were fetched.']
  };
}

export class ResearchEngine {
  constructor({ clock = () => nowIso() } = {}) {
    this.clock = clock;
  }

  ingest(input) {
    return createResearchSource(input, { now: this.clock() });
  }

  compare(sources, question) {
    return compareResearchSources(sources, { question, now: new Date(this.clock()).getTime() });
  }

  report(question, sources, notes = '') {
    return createResearchReport({ question, sources, notes }, { now: this.clock() });
  }
}
