import fs from 'fs';
import os from 'os';
import path from 'path';
import { expect, test } from '@playwright/test';
import { auditConfig } from '../config/auditConfig';
import { HtmlReportGenerator } from '../reporters/HtmlReportGenerator';
import { createIssue } from '../utils/issueFactory';
import { AuditResult } from '../utils/types';

function brokenLinkResult(pageUrl: string, viewport: string, statusCode = 500): AuditResult {
  const targetName = 'grouping-test';
  const targetBaseUrl = 'https://example.test';
  const destinationUrl = `${targetBaseUrl}/unavailable`;
  const issue = createIssue({
    category: 'Links',
    targetName,
    targetBaseUrl,
    url: pageUrl,
    viewport,
    description: `Internal link has a failure: ${destinationUrl}`,
    severity: 'High',
    selector: '#primary-link',
    expected: 'The link should reach an available destination.',
    actual: `Received HTTP ${statusCode}.`,
    suggestedFix: 'Restore the destination page.',
    details: {
      sourceUrl: pageUrl,
      destinationUrl,
      statusCode,
      selector: '#primary-link',
      linkText: 'Primary link'
    }
  });
  return {
    targetName,
    targetBaseUrl,
    page: { targetName, targetBaseUrl, url: pageUrl, depth: 0, source: 'crawl' },
    viewport,
    startedAt: '2026-12-02T00:00:00.000Z',
    finishedAt: '2026-12-02T00:00:01.000Z',
    screenshots: [],
    issues: [issue]
  };
}

function anchorMissingResult(pageUrl: string, viewport: string, hash: string, selector: string): AuditResult {
  const targetName = 'grouping-test';
  const targetBaseUrl = 'https://example.test';
  const issue = createIssue({
    category: 'Links',
    targetName,
    targetBaseUrl,
    url: pageUrl,
    viewport,
    description: `Anchor target is missing: ${hash}`,
    severity: 'Medium',
    selector,
    suggestedFix: 'Create the target element id or update the anchor link.',
    details: { hash, selector }
  });
  return {
    targetName,
    targetBaseUrl,
    page: { targetName, targetBaseUrl, url: pageUrl, depth: 0, source: 'crawl' },
    viewport,
    startedAt: '2026-12-02T00:00:00.000Z',
    finishedAt: '2026-12-02T00:00:01.000Z',
    screenshots: [],
    issues: [issue]
  };
}

function videoFailureResult(pageUrl: string, viewport: string, selector: string, actual: string): AuditResult {
  const targetName = 'grouping-test';
  const targetBaseUrl = 'https://example.test';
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
    startedAt: '2026-12-02T00:00:00.000Z',
    finishedAt: '2026-12-02T00:00:01.000Z',
    screenshots: [],
    issues: [issue]
  };
}

test('groups the same broken internal destination across source pages and viewports', async ({ page }) => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'audit-report-grouping-'));
  const originalConfig = {
    reportsDir: auditConfig.reportsDir,
    historyDir: auditConfig.historyDir,
    rawResultsDir: auditConfig.rawResultsDir
  };
  const reportsDir = path.join(tempDir, 'reports');
  const rawResultsDir = path.join(reportsDir, 'raw-results');

  try {
    auditConfig.reportsDir = reportsDir;
    auditConfig.historyDir = path.join(reportsDir, 'history');
    auditConfig.rawResultsDir = rawResultsDir;
    fs.mkdirSync(rawResultsDir, { recursive: true });
    const firstPageResult = brokenLinkResult('https://example.test/page-one', 'Desktop');
    firstPageResult.issues.push(createIssue({
      category: 'Visual',
      targetName: firstPageResult.targetName,
      targetBaseUrl: firstPageResult.targetBaseUrl,
      url: firstPageResult.page.url,
      viewport: firstPageResult.viewport,
      description: 'Layout overlap: A visible card overlaps adjacent content.',
      severity: 'Low',
      selector: '.card',
      suggestedFix: 'Adjust the card layout so it does not overlap adjacent content.'
    }));
    fs.writeFileSync(
      path.join(rawResultsDir, 'page-one-desktop.json'),
      JSON.stringify(firstPageResult)
    );
    fs.writeFileSync(
      path.join(rawResultsDir, 'page-two-mobile.json'),
      JSON.stringify(brokenLinkResult('https://example.test/page-two', 'Mobile Portrait', 404))
    );

    await new HtmlReportGenerator().generate();

    const report = fs.readFileSync(path.join(reportsDir, 'website-audit-report.html'), 'utf8');
    const spreadsheet = fs.readFileSync(path.join(reportsDir, 'website-audit-report.xls'), 'utf8');
    const reportData = JSON.parse(fs.readFileSync(path.join(reportsDir, 'website-audit-report.json'), 'utf8')) as {
      summary: { totalIssues: number; criticalIssues: number };
    };

    expect(report.match(/<article class="issue sev-high"/g)).toHaveLength(1);
    expect(report).toContain('https://example.test/page-one');
    expect(report).toContain('https://example.test/page-two');
    expect(report).toContain('data-filter-page="https://example.test/page-two"');
    expect(report.indexOf('Layout overlap')).toBeLessThan(report.indexOf('Internal link has a failure'));
    expect(spreadsheet.match(/Internal link has a failure/g)).toHaveLength(1);
    expect(reportData.summary).toMatchObject({ totalIssues: 2, highIssues: 1, lowIssues: 1 });

    await page.setContent(report);
    await page.locator('article.issue button[data-filter-page="https://example.test/page-two"]').click();
    await expect(page.locator('article.issue:visible')).toHaveCount(1);
  } finally {
    auditConfig.reportsDir = originalConfig.reportsDir;
    auditConfig.historyDir = originalConfig.historyDir;
    auditConfig.rawResultsDir = originalConfig.rawResultsDir;
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('groups repeated missing-anchor findings into one issue across components, pages, and viewports', async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'audit-anchor-grouping-'));
  const originalConfig = {
    reportsDir: auditConfig.reportsDir,
    historyDir: auditConfig.historyDir,
    rawResultsDir: auditConfig.rawResultsDir
  };
  const reportsDir = path.join(tempDir, 'reports');
  const rawResultsDir = path.join(reportsDir, 'raw-results');
  const results = [
    anchorMissingResult('https://example.test/page-one', 'Desktop', '#missing-one', '#links a:nth-of-type(1)'),
    anchorMissingResult('https://example.test/page-one', 'Desktop', '#missing-two', '#links a:nth-of-type(2)'),
    anchorMissingResult('https://example.test/page-one', 'Mobile Portrait', '#missing-two', '#links a:nth-of-type(2)'),
    anchorMissingResult('https://example.test/page-two', 'Mobile Portrait', '#missing-three', '#footer a:nth-of-type(1)'),
    videoFailureResult('https://example.test/page-one', 'Desktop', '#video-one', 'HTTP 404 for first player.'),
    videoFailureResult('https://example.test/page-two', 'Mobile Portrait', '#video-two', 'Provider reports the second video unavailable.')
  ];

  try {
    auditConfig.reportsDir = reportsDir;
    auditConfig.historyDir = path.join(reportsDir, 'history');
    auditConfig.rawResultsDir = rawResultsDir;
    fs.mkdirSync(rawResultsDir, { recursive: true });
    results.forEach((result, index) => {
      fs.writeFileSync(path.join(rawResultsDir, `anchor-${index}.json`), JSON.stringify(result));
    });

    await new HtmlReportGenerator().generate();

    const report = fs.readFileSync(path.join(reportsDir, 'website-audit-report.html'), 'utf8');
    const reportData = JSON.parse(fs.readFileSync(path.join(reportsDir, 'website-audit-report.json'), 'utf8')) as {
      summary: { totalIssues: number; mediumIssues: number; highIssues: number };
    };

    expect(report.match(/data-title="Anchor target is missing/g)).toHaveLength(1);
    expect(report.match(/data-title="Embedded Video Failed To Load/g)).toHaveLength(1);
    expect(report.match(/across 2 components, 2 source pages and 2 viewports/g)).toHaveLength(1);
    expect(report).toContain('#video-one');
    expect(report).toContain('#video-two');
    expect(report).toContain('Reported instances (3)');
    expect(report).toContain('https://example.test/page-two');
    expect(report).toContain('#missing-three');
    expect(reportData.summary).toMatchObject({ totalIssues: 2, mediumIssues: 1, highIssues: 1 });
  } finally {
    auditConfig.reportsDir = originalConfig.reportsDir;
    auditConfig.historyDir = originalConfig.historyDir;
    auditConfig.rawResultsDir = originalConfig.rawResultsDir;
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});
