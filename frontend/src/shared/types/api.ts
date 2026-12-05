export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
  message?: string;
}

export interface ServerConfig {
  port: number;
  debug: boolean;
  limits?: Record<string, unknown>;
  socket: Record<string, unknown>;
  rateLimit: { windowMs: number; maxRequests: number };
  build: { timeout: number };
  security: { sessionTimeout: number; loginAttempts: number; loginLockout: number };
  logger: Record<string, unknown>;
}

export interface LogEntry {
  id: number;
  type: string;
  category: string;
  message: string;
  details: string | null;
  created_at: string;
}
