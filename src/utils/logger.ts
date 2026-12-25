export type LogLevel = 'debug' | 'info' | 'warn' | 'error' | 'fatal';

export interface LogEntry {
  timestamp: string;
  level: LogLevel;
  env: 'development' | 'production';
  service: string;
  event: string;
  requestId?: string;
  durationMs?: number;
  context?: Record<string, unknown>;
  error?: {
    name: string;
    message: string;
    stack?: string;
  };
}

const SENSITIVE_KEY_RE = /^(password|pass|token|access_token|refresh_token|apikey|api_key|secret|authorization|cookie|set-cookie|jwt)$/i;
const SENSITIVE_URL_PARAM_RE = /([?&](?:token|access_token|refresh_token|apikey|api_key|secret)=)[^&\s#]+/gi;
const MAX_BUFFER_SIZE = 200;
const logBuffer: LogEntry[] = [];
let globalHandlersInstalled = false;

function getEnvName(): 'development' | 'production' {
  return typeof __DEV__ !== 'undefined' && __DEV__ ? 'development' : 'production';
}

export function scrubUrlTokens(text: string): string {
  return text.replace(SENSITIVE_URL_PARAM_RE, '$1[REDACTED]');
}

export function createRequestId(prefix = 'req'): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export function redactSensitive(value: unknown, depth = 0): unknown {
  if (depth > 4) return '[truncated]';
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') return scrubUrlTokens(value);
  if (Array.isArray(value)) {
    return value.slice(0, 20).map((item) => redactSensitive(item, depth + 1));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_RE.test(k)) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = redactSensitive(v, depth + 1);
      }
    }
    return out;
  }
  return value;
}

export function serializeError(err: unknown): LogEntry['error'] | undefined {
  if (!err) return undefined;
  if (err instanceof Error) {
    return {
      name: err.name || 'Error',
      message: scrubUrlTokens(err.message || 'Unknown error'),
      stack: err.stack ? scrubUrlTokens(err.stack) : undefined,
    };
  }
  return {
    name: 'NonError',
    message: scrubUrlTokens(String(err)),
  };
}

export function emitLog(
  level: LogLevel,
  service: string,
  event: string,
  opts?: {
    requestId?: string;
    durationMs?: number;
    context?: Record<string, unknown>;
    error?: unknown;
  },
): LogEntry {
  const entry: LogEntry = {
    timestamp: new Date().toISOString(),
    level,
    env: getEnvName(),
    service,
    event,
  };
  if (opts?.requestId) entry.requestId = opts.requestId;
  if (typeof opts?.durationMs === 'number') entry.durationMs = Math.round(opts.durationMs);
  if (opts?.context) entry.context = redactSensitive(opts.context) as Record<string, unknown>;
  if (opts?.error !== undefined) entry.error = serializeError(opts.error);

  if (logBuffer.length >= MAX_BUFFER_SIZE) {
    logBuffer.shift();
  }
  logBuffer.push(entry);

  const line = JSON.stringify(entry);
  if (level === 'fatal' || level === 'error') {
    console.error(line);
  } else if (level === 'warn') {
    console.warn(line);
  } else if (level === 'info') {
    console.info(line);
  } else if (typeof __DEV__ !== 'undefined' && __DEV__) {
    console.debug(line);
  }

  return entry;
}

export const logger = {
  debug: (service: string, event: string, opts?: Parameters<typeof emitLog>[3]) =>
    emitLog('debug', service, event, opts),
  info: (service: string, event: string, opts?: Parameters<typeof emitLog>[3]) =>
    emitLog('info', service, event, opts),
  warn: (service: string, event: string, opts?: Parameters<typeof emitLog>[3]) =>
    emitLog('warn', service, event, opts),
  error: (service: string, event: string, opts?: Parameters<typeof emitLog>[3]) =>
    emitLog('error', service, event, opts),
  fatal: (service: string, event: string, opts?: Parameters<typeof emitLog>[3]) =>
    emitLog('fatal', service, event, opts),
};

export function getRecentLogs(limit = 50): LogEntry[] {
  return logBuffer.slice(-Math.max(1, limit));
}

export function clearRecentLogs(): void {
  logBuffer.length = 0;
}

export function exportDiagnostics(limit = 100): {
  exportedAt: string;
  env: 'development' | 'production';
  count: number;
  logs: LogEntry[];
} {
  const logs = getRecentLogs(limit);
  return {
    exportedAt: new Date().toISOString(),
    env: getEnvName(),
    count: logs.length,
    logs,
  };
}

export async function withTiming<T>(
  service: string,
  event: string,
  fn: (requestId: string) => Promise<T>,
  context?: Record<string, unknown>,
): Promise<T> {
  const requestId = createRequestId();
  const start = Date.now();
  try {
    const result = await fn(requestId);
    logger.info(service, `${event}.ok`, {
      requestId,
      durationMs: Date.now() - start,
      context,
    });
    return result;
  } catch (err) {
    logger.error(service, `${event}.error`, {
      requestId,
      durationMs: Date.now() - start,
      context,
      error: err,
    });
    throw err;
  }
}

export function installGlobalErrorHandlers(): void {
  if (globalHandlersInstalled) return;
  globalHandlersInstalled = true;

  const g = globalThis as unknown as {
    ErrorUtils?: {
      getGlobalHandler?: () => ((error: unknown, isFatal?: boolean) => void) | undefined;
      setGlobalHandler?: (handler: (error: unknown, isFatal?: boolean) => void) => void;
    };
    addEventListener?: (type: string, listener: (ev: any) => void) => void;
  };

  if (g.ErrorUtils?.setGlobalHandler) {
    const prev = g.ErrorUtils.getGlobalHandler?.();
    g.ErrorUtils.setGlobalHandler((error: unknown, isFatal?: boolean) => {
      logger[isFatal ? 'fatal' : 'error']('app', 'global.uncaught_error', {
        context: { isFatal: Boolean(isFatal) },
        error,
      });
      if (typeof prev === 'function') prev(error, isFatal);
    });
  }

  if (typeof g.addEventListener === 'function') {
    g.addEventListener('error', (ev: { error?: unknown; message?: string }) => {
      logger.error('web', 'window.error', {
        context: { message: ev?.message },
        error: ev?.error ?? ev?.message,
      });
    });
    g.addEventListener('unhandledrejection', (ev: { reason?: unknown }) => {
      logger.error('web', 'window.unhandled_rejection', {
        error: ev?.reason ?? 'Unhandled promise rejection',
      });
    });
  }
}
