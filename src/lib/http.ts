// Bộ helper HTTP dùng chung cho mọi Pages Function.
// Error envelope khớp format admin.html đang dùng: { success:false, error }

export type RouteContext = {
  request: Request;
  params: Record<string, string | string[]>;
  env: { DB: D1Database; [k: string]: string | undefined | unknown };
  data: { current: unknown };
};

export class ApiError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function ok(data: unknown, init?: ResponseInit): Response {
  return Response.json(data, { status: 200, ...init });
}

export function fail(status: number, message: string, code = 'ERROR'): Response {
  return Response.json({ success: false, error: message, code }, { status });
}

export async function readJson<T = unknown>(request: Request): Promise<T> {
  try {
    return (await request.json()) as T;
  } catch {
    throw new ApiError(400, 'BAD_JSON', 'Body phải là JSON hợp lệ');
  }
}

// Validation primitives — không kéo dependency ngoài
export function requireString(v: unknown, field: string, maxLen = 200): string {
  if (typeof v !== 'string' || !v.trim()) throw new ApiError(422, 'VALIDATION', `${field} là bắt buộc`);
  if (v.length > maxLen) throw new ApiError(422, 'VALIDATION', `${field} quá dài (max ${maxLen})`);
  return v.trim();
}

export function requireInt(v: unknown, field: string, min = 0, max = 1_000_000): number {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN;
  if (!Number.isInteger(n) || n < min || n > max) throw new ApiError(422, 'VALIDATION', `${field} phải là số nguyên ${min}..${max}`);
  return n;
}

export function requireDate(v: unknown, field = 'date'): string {
  const s = requireString(v, field);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(new Date(s + 'T00:00:00Z').getTime())) {
    throw new ApiError(422, 'VALIDATION', `${field} phải đúng định dạng YYYY-MM-DD`);
  }
  return s;
}

export function requireEnum<T extends string>(v: unknown, field: string, values: readonly T[]): T {
  const s = requireString(v, field);
  if (!values.includes(s as T)) throw new ApiError(422, 'VALIDATION', `${field} phải là một trong: ${values.join(', ')}`);
  return s as T;
}
