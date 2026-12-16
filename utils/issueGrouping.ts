import type { AuditIssue } from './types';

type IssueGroupIdentity = Pick<AuditIssue, 'severity' | 'category' | 'description'>;

/**
 * Findings are deliberately grouped by validation root cause, not by the symptom
 * text emitted by an individual validator. Keep this map conservative: only
 * findings in the same category and with an explicitly related failure family
 * should share a bug.
 */
function issueType(issue: IssueGroupIdentity): string {
  const description = issue.description.trim();

  if (issue.category === 'Images' && /^(Missing Image Source|Image Request Failed|Image HTTP \d+|Empty Image Response|Unrecognized Image Payload|Broken Image Rendering|Failed Above-Fold Lazy Loading)\b/i.test(description)) {
    return 'image-quality-or-delivery-validation-failed';
  }

  // ButtonValidator and ComponentAssertionAudit describe the same visibility
  // defect differently. Keep this family limited to visibility wording so
  // missing, unlabeled, undersized, and non-functional buttons remain separate.
  if (issue.category === 'Buttons' && (
    description === 'Button is present but not visible.' ||
    description === 'Button visibility: Button is not visible.'
  )) {
    return 'button-visibility-validation-failed';
  }

  const isTargetSpecificLinkFinding = issue.category === 'Links' && (
    description.startsWith('Internal link has a failure:') ||
    description.startsWith('Header logo link has a failure:') ||
    description.includes('has a long redirect chain:') ||
    description.startsWith('Header logo navigates outside the audited website:')
  );
  const titleMatch = description.match(/^([^:.]{3,48}):\s+(.+)$/s);
  return (isTargetSpecificLinkFinding ? description : (titleMatch?.[1] ?? description)).trim().toLowerCase();
}

export function issueGroupKey(issue: IssueGroupIdentity, targetScope = ''): string {
  // Severity is an attribute of the consolidated bug, not part of its identity.
  // This allows one root-cause bug to retain the highest severity observed.
  return [targetScope, issue.category, issueType(issue)].join('\u0000');
}
