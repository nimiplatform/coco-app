import { contextBridge, ipcRenderer } from 'electron';
import { installNimiElectronRuntimeBridge } from '@nimiplatform/kit/shell/electron/preload-cjs';

installNimiElectronRuntimeBridge({ contextBridge, ipcRenderer });

contextBridge.exposeInMainWorld('cocoNimiHost', {
  getConnection: () => ipcRenderer.invoke('coco:get-connection'),
  getReconnectHint: () => ipcRenderer.invoke('coco:get-reconnect-hint'),
  testConnection: (input: { serverUrl: string; apiToken: string }) =>
    ipcRenderer.invoke('coco:test-connection', input),
  saveConnection: (input: { serverUrl: string; apiToken: string; label?: string }) =>
    ipcRenderer.invoke('coco:save-connection', input),
  openDocumentUrl: (url: string) => ipcRenderer.invoke('coco:open-document-url', { url }),
  disconnect: () => ipcRenderer.invoke('coco:disconnect'),
});
