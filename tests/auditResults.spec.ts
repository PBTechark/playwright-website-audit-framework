import { expect, test } from '@playwright/test';
import { buildFindings, buildPages, buildSummary } from '../backend/src/auditResults';
import { createIssue } from '../utils/issueFactory';
import { AuditResult } from '../utils/types';

function resultWithSuggestion(viewport: string): AuditResult {
  const url = 'https://example.com/';
  const issue = createIssue({
    category: 'Buttons',
    url,
    viewport,
    description: 'Clickable button target is smaller than recommended touch size.',
    severity: 'Suggestion',
    suggestedFix: 'Increase the button target size.'
  });
  return {
    targetName: 'example',
    targetBaseUrl: url,
    page: { targetName: 'example', targetBaseUrl: url, url, depth: 0, source: 'seed' },
    viewport,
    startedAt: '2026-01-01T00:00:00.000Z',
    finishedAt: '2026-01-01T00:00:01.000Z',
    screenshots: [],
    issues: [issue]
  };
}

function resultWithMissingAnchor(pageUrl: string, viewport: string, hash: string, selector: string): AuditResult {
  const targetName = 'example';
  const targetBaseUrl = 'https://example.com';
  const issue = createIssue({
    category: 'Links',
    targetName,
    targetBaseUrl,
    url: pageUrl,
    viewport,
    description: `Anchor target is missing: ${hash}`,
    severity: 'Medium',
    selector,
    suggestedFix: 'Create the target element id or update the anchor link.'
  });
  return {
    targetName,
    targetBaseUrl,
    page: { targetName, targetBaseUrl, url: pageUrl, depth: 0, source: 'crawl' },
    viewport,
    startedAt: '2026-01-01T00:00:00.000Z',
    finishedAt: '2026-01-01T00:00:01.000Z',
    screenshots: [],
    issues: [issue]
  };
}

function resultWithVideoFailure(pageUrl: string, viewport: string, selector: string, actual: string): AuditResult {
  const targetName = 'example';
  const targetBaseUrl = 'https://example.com';
  const issue = createIssue({
    category: 'Videos',
    targetName,
    targetBaseUrl,
    url: pageUrl,
    viewport,
    description: `Embedded Video Failed To Load: ${actual}`,
    severity: 'High',
    selector,
    actual,
    suggestedFix: 'Restore or publish the video and resolve failed media requests.'
  });
  return {
    targetName,
    targetBaseUrl,
    page: { targetName, targetBaseUrl, url: pageUrl, depth: 0, source: 'crawl' },
    viewport,
    startedAt: '2026-01-01T00:00:00.000Z',
    finishedAt: '2026-01-01T00:00:01.000Z',
    screenshots: [],
    issues: [issue]
  };
}

test('suggestions remain separate from bug totals and severity counts', () => {
  const results = [resultWithSuggestion('Desktop'), resultWithSuggestion('Mobile')];
  const summary = buildSummary(
    results,
    ['Desktop', 'Mobile'],
    100
  );

  expect(summary).toMatchObject({
    totalIssues: 0,
    suggestions: 1,
    critical: 0,
    high: 0,
    medium: 0,
    low: 0,
    healthScore: 100
  });
  expect(buildFindings(results)).toHaveLength(2);
  expect(buildFindings(results).every((finding) => finding.severity === 'Suggestion')).toBe(true);
  expect(buildPages(results, ['Desktop', 'Mobile'])[0]).toMatchObject({
    issues: 0,
    suggestions: 1,
    viewports: [
      { viewport: 'Desktop', issues: 0, suggestions: 1 },
      { viewport: 'Mobile', issues: 0, suggestions: 1 }
    ]
  });
});

test('counts and groups repeated missing-anchor findings once while retaining component and page details', () => {
  const results = [
    resultWithMissingAnchor('https://example.com/page-one', 'Desktop', '#missing-one', '#links a:nth-of-type(1)'),
    resultWithMissingAnchor('https://example.com/page-one', 'Mobile Portrait', '#missing-one', '#links a:nth-of-type(1)'),
    resultWithMissingAnchor('https://example.com/page-one', 'Desktop', '#missing-two', '#links a:nth-of-type(2)'),
    resultWithMissingAnchor('https://example.com/page-two', 'Desktop', '#missing-three', '#footer a:nth-of-type(1)')
  ];

  const summary = buildSummary(results, ['Desktop', 'Mobile Portrait'], 95);
  const pages = buildPages(results, ['Desktop', 'Mobile Portrait']);
  const findings = buildFindings(results);

  expect(summary).toMatchObject({ totalIssues: 1, medium: 1 });
  expect(pages.map((page) => page.issues)).toEqual([1, 1]);
  expect(findings).toHaveLength(4);
});

test('counts repeated embedded-video failures once across components, pages, and viewports', () => {
  const results = [
    resultWithVideoFailure('https://example.com/page-one', 'Desktop', '#video-one', 'HTTP response 404 for video one.'),
    resultWithVideoFailure('https://example.com/page-one', 'Mobile Portrait', '#video-one', 'HTTP response 404 for video one.'),
    resultWithVideoFailure('https://example.com/page-two', 'Desktop', '#video-two', 'Provider reports video unavailable.')
  ];

  const summary = buildSummary(results, ['Desktop', 'Mobile Portrait'], 90);
  const pages = buildPages(results, ['Desktop', 'Mobile Portrait']);

  expect(summary).toMatchObject({ totalIssues: 1, high: 1 });
  expect(pages.map((page) => page.issues)).toEqual([1, 1]);
  expect(buildFindings(results)).toHaveLength(3);
});
