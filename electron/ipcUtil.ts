import { ipcMain, type IpcMainInvokeEvent } from 'electron';
import type { IpcErrorInfo, IpcResult } from '../src/types';
import { AppError } from './errors';

export { AppError };

export function toErrorInfo(err: unknown): IpcErrorInfo {
  if (err instanceof AppError) {
    return { message: err.message, kind: err.kind, status: err.status, code: err.code };
  }
  if (err instanceof Error) return { message: err.message, kind: 'unknown', status: null, code: null };
  return { message: String(err), kind: 'unknown', status: null, code: null };
}

/** Registra un handler IPC que siempre responde con IpcResult (nunca rechaza la promesa). */
export function handle<A extends unknown[], R>(
  channel: string,
  fn: (event: IpcMainInvokeEvent, ...args: A) => Promise<R> | R,
): void {
  ipcMain.handle(channel, async (event, ...args): Promise<IpcResult<R>> => {
    try {
      const data = await fn(event, ...(args as A));
      return { ok: true, data };
    } catch (err) {
      const info = toErrorInfo(err);
      if (info.kind === 'unknown') console.error(`[ipc] ${channel}`, err);
      return { ok: false, error: info };
    }
  });
}
