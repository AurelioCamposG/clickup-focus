import type { IpcErrorInfo } from '../src/types';

/** Error con información estructurada que viaja intacta al Renderer. */
export class AppError extends Error {
  constructor(
    message: string,
    readonly kind: IpcErrorInfo['kind'] = 'unknown',
    readonly status: number | null = null,
    readonly code: string | null = null,
  ) {
    super(message);
    this.name = 'AppError';
  }
}
