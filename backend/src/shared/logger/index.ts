import pino from 'pino';

const isDev = process.env.NODE_ENV !== 'production';

export const logger = pino({
  ...(isDev
    ? {
        transport: {
          target: 'pino-pretty',
          options: {
            colorize: true,
            translateTime: 'SYS:yyyy-mm-dd HH:MM:ss',
            ignore: 'pid,hostname',
          },
        },
      }
    : {}),
  level: process.env.LOG_LEVEL || 'info',
});

function emit(level: 'info' | 'error' | 'warn' | 'debug', msg: string, ...args: unknown[]): void {
  const module = typeof args[0] === 'string' ? args[0] : 'APP';
  logger[level]({ module }, msg);
}

export const log = {
  info: (msg: string, ...args: unknown[]): void => emit('info', msg, ...args),
  error: (msg: string, ...args: unknown[]): void => emit('error', msg, ...args),
  warn: (msg: string, ...args: unknown[]): void => emit('warn', msg, ...args),
  debug: (msg: string, ...args: unknown[]): void => emit('debug', msg, ...args),
};

export function errMsg(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
