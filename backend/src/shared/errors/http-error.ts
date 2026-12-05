export class HttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly code?: string,
  ) {
    super(message);
    this.name = 'HttpError';
  }

  static badRequest(message: string, code?: string): HttpError {
    return new HttpError(400, message, code ?? 'BAD_REQUEST');
  }

  static unauthorized(message: string = 'Authentication required', code?: string): HttpError {
    return new HttpError(401, message, code ?? 'UNAUTHORIZED');
  }

  static forbidden(message: string = 'Insufficient permissions', code?: string): HttpError {
    return new HttpError(403, message, code ?? 'FORBIDDEN');
  }

  static notFound(message: string = 'Not found', code?: string): HttpError {
    return new HttpError(404, message, code ?? 'NOT_FOUND');
  }

  static conflict(message: string, code?: string): HttpError {
    return new HttpError(409, message, code ?? 'CONFLICT');
  }

  static tooManyRequests(message: string, code?: string): HttpError {
    return new HttpError(429, message, code ?? 'RATE_LIMITED');
  }

  static internal(message: string = 'Internal server error', code?: string): HttpError {
    return new HttpError(500, message, code ?? 'INTERNAL');
  }

  toJSON(): { name: string; message: string; status: number; code?: string } {
    return { name: this.name, message: this.message, status: this.status, code: this.code };
  }
}

export function statusCodeOf(err: unknown): number {
  if (err instanceof HttpError) return err.status;
  if (err && typeof err === 'object' && 'statusCode' in err) {
    const s = (err as { statusCode?: number }).statusCode;
    if (typeof s === 'number') return s;
  }
  return 500;
}

export function clientMessageOf(err: unknown, status: number): string {
  if (err instanceof HttpError) return err.message;
  if (status >= 500) return 'Internal server error';
  if (status >= 400) return 'Bad request';
  return err instanceof Error ? err.message : String(err);
}
