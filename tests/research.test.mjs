import test from 'node:test';
import assert from 'node:assert/strict';
import { assessSourceReliability, compareResearchSources, createResearchReport, createResearchSource, validateResearchSource } from '../src/core/research.js';

const now = '2026-12-05T00:00:00.000Z';

function source(id, title, excerpt, overrides = {}) {
  return createResearchSource({
    url: `https://example.com/${id}`,
    title,
    excerpt,
    sourceType: 'official',
    publishedAt: '2026-11-01T00:00:00.000Z',
    ...overrides
  }, { id, now });
}

test('research source validation requires traceable content and safe URL shape', () => {
  assert.equal(validateResearchSource({ title: 'Missing content' }).valid, false);
  assert.equal(validateResearchSource({ title: 'Bad URL', excerpt: 'A claim', url: 'file:///secret' }).valid, false);
  const valid = source('one', 'Official note', 'The focus window is morning.');
  assert.equal(valid.fetchStatus, 'user-ingested');
  assert.equal(valid.verified, false);
});

test('research reliability is explicit and date-sensitive', () => {
  const strong = source('strong', 'Official current note', 'The focus window is morning.');
  const stale = source('stale', 'Old unknown note', 'The focus window is morning.', { sourceType: 'unknown', publishedAt: '2020-01-01T00:00:00.000Z' });
  assert.ok(assessSourceReliability(strong, { now: Date.parse(now) }).score > assessSourceReliability(stale, { now: Date.parse(now) }).score);
});

test('research comparison flags conflicting evidence and preserves source references', () => {
  const sources = [
    source('morning', 'Source morning', 'The focus window is morning.'),
    source('evening', 'Source evening', 'The focus window is evening.')
  ];
  const comparison = compareResearchSources(sources, { question: 'What is the focus window?', now: Date.parse(now) });
  assert.equal(comparison.conflicts.length, 1);
  assert.deepEqual(comparison.conflicts[0].sourceIds.sort(), ['evening', 'morning']);
  assert.equal(comparison.evidenceSufficient, false);
  assert.ok(comparison.claims.every((claim) => claim.sourceUrl.startsWith('https://')));
});

test('research report refuses to present insufficient evidence as a conclusion', () => {
  const report = createResearchReport({ question: 'What is the focus window?', sources: [source('one', 'One source', 'The focus window is morning.')] }, { now });
  assert.equal(report.status, 'insufficient-evidence');
  assert.ok(report.warnings.some((warning) => /fewer than two/i.test(warning)));
  assert.equal(report.findings[0].sourceId, 'one');
});
