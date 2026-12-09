/**
 * Minimal structured logger with PII redaction.
 *
 * Production logs are single-line JSON so Cloud Logging/Vercel can index them.
 * Known-sensitive keys are redacted, and error objects are reduced to a safe
 * message/stack summary — never the whole request or Firestore document.
 */

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface LogFields {
  [key: string]: unknown;
}

const SENSITIVE_KEY = /(authorization|password|secret|token|api[_-]?key|email|phone|uid|useragent|ip|cookie)/i;
const MAX_STRING = 500;

function redactValue(key: string, value: unknown, depth = 0): unknown {
  if (SENSITIVE_KEY.test(key)) {
    return '[redacted]';
  }
  if (depth > 4) return '[depth-limit]';
  if (value instanceof Error) {
    return { name: value.name, message: value.message.slice(0, MAX_STRING) };
  }
  if (typeof value === 'string') {
    return value.length > MAX_STRING ? `${value.slice(0, MAX_STRING)}…` : value;
  }
  if (Array.isArray(value)) {
    return value.slice(0, 20).map((item) => redactValue(key, item, depth + 1));
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [childKey, childValue] of Object.entries(value as Record<string, unknown>)) {
      out[childKey] = redactValue(childKey, childValue, depth + 1);
    }
    return out;
  }
  return value;
}

export function redactFields(fields: LogFields = {}): LogFields {
  const out: LogFields = {};
  for (const [key, value] of Object.entries(fields)) {
    out[key] = redactValue(key, value);
  }
  return out;
}

export function createLogger(base: LogFields = {}) {
  function write(level: LogLevel, event: string, fields: LogFields = {}) {
    const entry = {
      ts: new Date().toISOString(),
      level,
      event,
      ...redactFields(base),
      ...redactFields(fields),
    };
    const line = JSON.stringify(entry);
    if (level === 'error') console.error(line);
    else if (level === 'warn') console.warn(line);
    else console.log(line);
  }

  return {
    debug: (event: string, fields?: LogFields) => write('debug', event, fields),
    info: (event: string, fields?: LogFields) => write('info', event, fields),
    warn: (event: string, fields?: LogFields) => write('warn', event, fields),
    error: (event: string, fields?: LogFields) => write('error', event, fields),
    child: (extra: LogFields) => createLogger({ ...base, ...extra }),
  };
}

export type Logger = ReturnType<typeof createLogger>;
