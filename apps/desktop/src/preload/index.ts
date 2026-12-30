import { contextBridge, ipcRenderer } from 'electron';
import { IPC_GET_SERVER_URL, IPC_TABLETOP, type KosterBridge } from '../shared/ipc';

const bridge: KosterBridge = {
  exportTable: (request) => ipcRenderer.invoke(IPC_TABLETOP, request) as Promise<string | null>,
  getServerUrl: () => ipcRenderer.invoke(IPC_GET_SERVER_URL) as Promise<string>,
};

contextBridge.exposeInMainWorld('koster', bridge);
