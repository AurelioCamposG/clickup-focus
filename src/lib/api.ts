import type { IpcErrorInfo, IpcResult } from '../types';

/** Error lanzado en el Renderer cuando una llamada IPC devuelve ok:false. */
export class ApiError extends Error {
  readonly kind: IpcErrorInfo['kind'];
  readonly status: number | null;
  readonly code: string | null;

  constructor(info: IpcErrorInfo) {
    super(info.message);
    this.name = 'ApiError';
    this.kind = info.kind;
    this.status = info.status;
    this.code = info.code;
  }
}

/** Desenvuelve un IpcResult y lanza ApiError si falló. */
export async function call<T>(promise: Promise<IpcResult<T>>): Promise<T> {
  const result = await promise;
  if (!result.ok) throw new ApiError(result.error);
  return result.data;
}

export function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err);
}

export const api = (): Window['api'] => window.api;
