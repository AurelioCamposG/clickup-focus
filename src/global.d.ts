import type { FocusApi } from './types';

declare global {
  interface Window {
    api: FocusApi;
  }
}

export {};
