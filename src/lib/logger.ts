/**
 * Structured Application Logger
 * Emits JSON log entries with automatic redaction of sensitive fields (comments, secrets, keys).
 */

const SENSITIVE_KEYS = new Set([
  'comment',
  'commentText',
  'rawComment',
  'csvText',
  'apiKey',
  'AI_API_KEY',
  'DATABASE_URL',
  'authorization',
  'password',
]);

function redactObject(obj: Record<string, unknown>): Record<string, unknown> {
  const safe: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (SENSITIVE_KEYS.has(key)) {
      safe[key] = '[REDACTED]';
    } else if (value && typeof value === 'object' && !Array.isArray(value)) {
      safe[key] = redactObject(value as Record<string, unknown>);
    } else {
      safe[key] = value;
    }
  }
  return safe;
}

export type LogLevel = 'info' | 'warn' | 'error';

export function logEvent(
  level: LogLevel,
  event: string,
  meta: Record<string, unknown> = {}
): void {
  const entry = {
    timestamp: new Date().toISOString(),
    level,
    event,
    ...redactObject(meta),
  };
  const serialized = JSON.stringify(entry);
  if (level === 'error') {
    console.error(serialized);
  } else if (level === 'warn') {
    console.warn(serialized);
  } else {
    console.log(serialized);
  }
}
