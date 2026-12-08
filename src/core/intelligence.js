import { createId, nowIso } from './id.js';

const STOP_WORDS = new Set('a an and are as at be but by can could did do does for from had has have how i if in is it me might my of on or our please should tell that the their there these they this to us was we were what when where which who will with would you your'.split(' '));
const ASSUMPTION_MARKERS = /\b(i think|i assume|maybe|perhaps|probably|possibly|might|could be|seems like|it seems)\b/i;
const INTERPRETATION_MARKERS = /\b(means|suggests|implies|indicates|looks like|appears to|likely means)\b/i;
const UNKNOWN_MARKERS = /\b(i do not know|i don't know|unknown|unclear|not sure|unsure|cannot tell|can't tell|no evidence)\b/i;
const PREDICTION_MARKERS = /\b(will|going to|expected to|forecast|predict|should happen|may happen)\b/i;

function clamp(value, minimum = 0, maximum = 1) {
  return Math.max(minimum, Math.min(maximum, Number.isFinite(value) ? value : minimum));
}

export function tokenize(value) {
  return String(value ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9'\s-]/g, ' ')
    .split(/\s+/)
    .filter((token) => token && !STOP_WORDS.has(token));
}

export function normalizeText(value) {
  return tokenize(value).join(' ');
}

function splitStatements(input) {
  return String(input ?? '')
    .replace(/\s+/g, ' ')
    .split(/(?<=[.!?])\s+|\n+/)
    .map((statement) => statement.trim())
    .filter(Boolean);
}

function claimType(text, source) {
  const value = String(text).trim();
  if (/[?]$/.test(value) || /^(who|what|when|where|why|how|can|could|should|is|are|do|does|did)\b/i.test(value)) return 'question';
  if (UNKNOWN_MARKERS.test(value)) return 'unknown';
  if (ASSUMPTION_MARKERS.test(value)) return 'assumption';
  if (INTERPRETATION_MARKERS.test(value)) return 'interpretation';
  if (PREDICTION_MARKERS.test(value)) return 'prediction';
  if (source === 'observation') return 'observation';
  return 'fact';
}

function structureFor(text) {
  const value = String(text).trim().replace(/[.!?]+$/, '');
  const lower = value.toLowerCase();
  const explicit = lower.match(/^(?:my|our|the|this|that)\s+(.+?)\s+(?:is|are|was|were|equals?)\s+(.+)$/);
  if (explicit) return { key: normalizeText(explicit[1]), value: normalizeText(explicit[2]), displayKey: explicit[1].trim() };
  const preference = lower.match(/^(?:i|we)\s+(prefer|like|love|use|live in|work in)\s+(.+)$/);
  if (preference) return { key: `${preference[1]} preference`, value: normalizeText(preference[2]), displayKey: `${preference[1]} preference` };
  const named = lower.match(/^([a-z][a-z0-9 _-]{2,40})\s+(?:has|uses|needs|requires)\s+(.+)$/);
  if (named) return { key: normalizeText(named[1]), value: normalizeText(named[2]), displayKey: named[1].trim() };
  return null;
}

export function claimSignature(claim) {
  const structure = claim.structure || structureFor(claim.text);
  return structure ? `${structure.key}=${structure.value}` : normalizeText(claim.text);
}

export function extractClaims(input, { source = 'user', context = 'conversation' } = {}) {
  return splitStatements(input).map((text) => {
    const type = claimType(text, source);
    const structure = structureFor(text);
    return {
      id: createId('claim'),
      text,
      normalized: normalizeText(text),
      type,
      source,
      context,
      structure,
      evidenceStatus: type === 'fact' || type === 'observation' ? 'asserted-not-verified' : type,
      confidence: type === 'unknown' || type === 'question' ? 0.2 : type === 'assumption' || type === 'interpretation' ? 0.45 : 0.6
    };
  });
}

export function claimFromMemory(memory) {
  const claims = extractClaims(memory.content, { source: 'memory', context: memory.context || memory.type || 'memory' });
  const claim = claims[0] || {
    id: createId('claim'),
    text: memory.content,
    normalized: normalizeText(memory.content),
    type: 'fact',
    source: 'memory',
    context: memory.context || memory.type || 'memory'
  };
  return {
    ...claim,
    id: `memory-claim:${memory.id}`,
    memoryId: memory.id,
    confidence: clamp(memory.confidence ?? 0.5),
    evidenceStatus: memory.source?.includes('user') ? 'user-approved' : 'stored-uncertain',
    memorySource: memory.source,
    importance: clamp(memory.importance ?? 0.5)
  };
}

export function evidenceFromMemory(memory) {
  return {
    id: `memory:${memory.id}`,
    kind: memory.source?.includes('user') ? 'user-approved' : 'stored-record',
    content: memory.content,
    source: memory.source || 'memory',
    confidence: clamp(memory.confidence ?? 0.5),
    reliability: memory.source?.includes('user') ? 0.9 : 0.6,
    claim: claimFromMemory(memory),
    createdAt: memory.createdAt,
    updatedAt: memory.updatedAt
  };
}

export function detectContradictions(claims = []) {
  const grouped = new Map();
  for (const claim of claims) {
    const structure = claim.structure || structureFor(claim.text);
    if (!structure?.key || !structure.value || claim.type === 'question' || claim.type === 'unknown') continue;
    const list = grouped.get(structure.key) || [];
    list.push({ ...claim, structure });
    grouped.set(structure.key, list);
  }
  const contradictions = [];
  for (const [key, list] of grouped) {
    const distinct = [...new Map(list.map((claim) => [claim.structure.value, claim])).values()];
    if (distinct.length < 2) continue;
    for (let index = 1; index < distinct.length; index += 1) {
      const left = distinct[index - 1];
      const right = distinct[index];
      contradictions.push({
        id: createId('conflict'),
        key,
        claimIds: [left.id, right.id],
        claims: [left.text, right.text],
        values: [left.structure.value, right.structure.value],
        severity: left.source === 'memory' && right.source === 'memory' ? 'high' : 'medium',
        status: 'unresolved',
        explanation: `The records assign different values to ${left.structure.displayKey || key}.`
      });
    }
  }
  return contradictions;
}

function overlapScore(left, right) {
  const leftTokens = new Set(tokenize(left));
  const rightTokens = new Set(tokenize(right));
  if (!leftTokens.size || !rightTokens.size) return 0;
  let overlap = 0;
  for (const token of leftTokens) if (rightTokens.has(token)) overlap += 1;
  return overlap / Math.max(leftTokens.size, rightTokens.size);
}

export function evaluateClaim(claim, evidence = []) {
  if (claim.type === 'question') return { claimId: claim.id, verdict: 'needs-answer', evidenceIds: [], score: 0.2, confidence: 0.2, uncertainty: ['The statement is a question, not an established claim.'] };
  if (claim.type === 'unknown') return { claimId: claim.id, verdict: 'unknown', evidenceIds: [], score: 0, confidence: 0.1, uncertainty: ['The input explicitly signals missing knowledge or uncertainty.'] };

  const matches = evidence
    .map((item) => ({ item, overlap: overlapScore(claim.text, item.content) }))
    .filter(({ overlap }) => overlap >= 0.25)
    .sort((a, b) => b.overlap - a.overlap);
  const support = matches.reduce((total, match) => total + match.overlap * clamp(match.item.confidence ?? 0.5) * clamp(match.item.reliability ?? 0.5), 0);
  const evidenceIds = matches.map(({ item }) => item.id);
  const score = clamp(support);
  const uncertainty = [];
  if (!matches.length) uncertainty.push('No matching evidence is available in the current workspace.');
  if (claim.type === 'assumption') uncertainty.push('This is phrased as an assumption and needs confirmation.');
  if (claim.type === 'interpretation') uncertainty.push('This is an interpretation; the underlying observation should be checked.');
  if (claim.type === 'prediction') uncertainty.push('Predictions require later outcome verification.');
  return {
    claimId: claim.id,
    verdict: matches.length ? (score >= 0.55 ? 'supported-by-record' : 'weakly-supported') : 'unsupported',
    evidenceIds,
    score,
    confidence: clamp(matches.length ? 0.35 + score * 0.55 : 0.25),
    uncertainty
  };
}

function confidenceFromEvaluations(evaluations, contradictions) {
  if (!evaluations.length) return contradictions.length ? 0.35 : 0.5;
  const average = evaluations.reduce((total, item) => total + item.confidence, 0) / evaluations.length;
  return clamp(average - contradictions.length * 0.12);
}

export function selfCritique({ request = '', response = '', claims = [], evidence = [], contradictions = [] } = {}) {
  const responseClaims = response ? extractClaims(response, { source: 'assistant', context: 'response' }) : [];
  const evaluations = claims.map((claim) => evaluateClaim(claim, evidence));
  const responseEvaluations = responseClaims.map((claim) => evaluateClaim(claim, evidence));
  const requestTokens = new Set(tokenize(request));
  const responseTokens = new Set(tokenize(response));
  const covered = [...requestTokens].filter((token) => responseTokens.has(token)).length;
  const coverage = requestTokens.size ? covered / requestTokens.size : 1;
  const unsupportedResponse = responseEvaluations.filter((item) => item.verdict === 'unsupported');
  const checks = [
    {
      id: 'request-coverage',
      status: coverage >= 0.18 || !requestTokens.size ? 'pass' : 'review',
      detail: coverage >= 0.18 ? 'The response shares terms with the current request.' : 'The response may not address enough of the current request.',
      score: clamp(coverage)
    },
    {
      id: 'evidence-coverage',
      status: unsupportedResponse.length ? 'review' : 'pass',
      detail: unsupportedResponse.length ? `${unsupportedResponse.length} response claim(s) lack matching workspace evidence.` : 'Response claims have matching workspace evidence or are non-assertive.',
      score: unsupportedResponse.length ? 0.35 : 0.8
    },
    {
      id: 'contradiction-check',
      status: contradictions.length ? 'fail' : 'pass',
      detail: contradictions.length ? `${contradictions.length} unresolved contradiction(s) require clarification.` : 'No structured contradictions were found.',
      score: contradictions.length ? 0.2 : 0.9
    },
    {
      id: 'uncertainty-check',
      status: claims.some((claim) => claim.type === 'unknown' || claim.type === 'assumption') ? 'review' : 'pass',
      detail: claims.some((claim) => claim.type === 'unknown' || claim.type === 'assumption') ? 'The input contains explicit uncertainty or assumptions.' : 'No explicit uncertainty marker was found in the input.',
      score: claims.some((claim) => claim.type === 'unknown' || claim.type === 'assumption') ? 0.5 : 0.8
    }
  ];
  const confidence = clamp(checks.reduce((total, check) => total + check.score, 0) / checks.length - contradictions.length * 0.12);
  const warnings = [];
  if (contradictions.length) warnings.push('Do not present the conflicting values as one settled fact.');
  if (unsupportedResponse.length) warnings.push('Separate generated interpretation from verified evidence.');
  if (claims.some((claim) => claim.type === 'unknown')) warnings.push('Ask for or acquire evidence before concluding.');
  return {
    id: createId('critique'),
    verdict: contradictions.length ? 'needs-clarification' : unsupportedResponse.length ? 'needs-review' : 'ready-with-uncertainty',
    confidence,
    checks,
    responseClaims,
    responseEvaluations,
    warnings,
    suggestedAction: contradictions.length ? 'clarify-conflict' : unsupportedResponse.length ? 'label-uncertainty' : 'respond'
  };
}

export function analyzeContext({ userText = '', memories = [], evidence = [], source = 'user', context = 'conversation' } = {}) {
  const claims = extractClaims(userText, { source, context });
  const memoryEvidence = memories.map(evidenceFromMemory);
  const allEvidence = [...memoryEvidence, ...evidence];
  const memoryClaims = memories.map(claimFromMemory);
  const contradictions = detectContradictions([...claims, ...memoryClaims]);
  const evaluations = claims.map((claim) => evaluateClaim(claim, allEvidence));
  return {
    id: createId('analysis'),
    createdAt: nowIso(),
    input: String(userText),
    claims,
    evidence: allEvidence.map(({ id, kind, source, confidence, reliability }) => ({ id, kind, source, confidence, reliability })),
    evaluations,
    contradictions,
    uncertainty: evaluations.flatMap((evaluation) => evaluation.uncertainty),
    confidence: confidenceFromEvaluations(evaluations, contradictions),
    selfCritique: null
  };
}

export function evaluateResponse({ request = '', response = '', analysis } = {}) {
  const context = analysis || analyzeContext({ userText: request });
  const selfCritiqueResult = selfCritique({
    request,
    response,
    claims: context.claims,
    evidence: context.evidence,
    contradictions: context.contradictions
  });
  return { ...context, selfCritique: selfCritiqueResult, confidence: clamp((context.confidence + selfCritiqueResult.confidence) / 2) };
}
