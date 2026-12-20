/**
 * Privacy Shield & PII Scrubber
 * Masks emails, phone numbers, account IDs, and identifiable credit card sequences
 * before text is sent to any external AI/LLM model.
 */

const EMAIL_REGEX = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
const PHONE_REGEX = /(\+?\d{1,3}[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}/g;
const SSN_CREDIT_REGEX = /\b(?:\d{4}[-\s]?){3}\d{4}\b|\b\d{3}-\d{2}-\d{4}\b/g;

export const RETENTION_POLICY = {
  activeDatasetDays: 365,
  auditEventDays: 730,
  backupRetentionNote:
    'Active database records, sentiments, themes, insights, and report metadata are purged immediately on dataset deletion via relational cascade. Automated infrastructure backups expire on the database provider backup cycle (typically 7-30 days).',
};

export function scrubPII(text: string): { scrubbedText: string; maskedCount: number } {
  if (!text) return { scrubbedText: '', maskedCount: 0 };

  let maskedCount = 0;

  let result = text.replace(EMAIL_REGEX, () => {
    maskedCount++;
    return '[REDACTED_EMAIL]';
  });

  result = result.replace(PHONE_REGEX, () => {
    maskedCount++;
    return '[REDACTED_PHONE]';
  });

  result = result.replace(SSN_CREDIT_REGEX, () => {
    maskedCount++;
    return '[REDACTED_ACCOUNT]';
  });

  return { scrubbedText: result, maskedCount };
}

export function containsPII(text: string): boolean {
  if (!text) return false;
  return scrubPII(text).maskedCount > 0;
}

export function maskCommentForExternalAI(text: string): string {
  return scrubPII(text).scrubbedText;
}
