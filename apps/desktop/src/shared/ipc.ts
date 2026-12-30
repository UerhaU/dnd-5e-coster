import type { TableExport } from '@koster/shared';

export const IPC_TABLETOP = 'koster:tabletop';
/** Каналы между окном и главным процессом. Других нет. */
export const IPC_GET_SERVER_URL = 'koster:get-server-url';

/** Что preload открывает окну как `window.koster`. */
export interface KosterBridge {
  exportTable: TableExport;
  getServerUrl: () => Promise<string>;
}
