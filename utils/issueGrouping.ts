import type { AuditIssue } from './types';

type IssueGroupIdentity = Pick<AuditIssue, 'severity' | 'category' | 'description'>;

export function issueGroupKey(issue: IssueGroupIdentity, targetScope = ''): string {
  const isTargetSpecificLinkFinding = issue.category === 'Links' && (
    issue.description.startsWith('Internal link has a failure:') ||
    issue.description.startsWith('Header logo link has a failure:') ||
    issue.description.includes('has a long redirect chain:') ||
    issue.description.startsWith('Header logo navigates outside the audited website:')
  );
  const titleMatch = issue.description.match(/^([^:.]{3,48}):\s+(.+)$/s);
  const issueType = isTargetSpecificLinkFinding
    ? issue.description.trim()
    : (titleMatch?.[1] ?? issue.description).trim().toLowerCase();

  return [targetScope, issue.severity, issue.category, issueType].join('\u0000');
}
