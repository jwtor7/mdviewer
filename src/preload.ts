import { contextBridge, ipcRenderer, IpcRendererEvent, webUtils } from 'electron';
import type { ElectronAPI, FileOpenData } from './types/electron';

// Only files from trusted native drop/paste events can authorize a path.
function registerNativeFiles(event: DragEvent | ClipboardEvent): void {
  if (!event.isTrusted) return;
  const transfer = 'dataTransfer' in event ? event.dataTransfer : event.clipboardData;
  if (!transfer) return;
  const paths = Array.from(transfer.files, (file) => webUtils.getPathForFile(file)).filter(Boolean);
  if (paths.length) ipcRenderer.send('grant-native-files', paths);
}

window.addEventListener('drop', registerNativeFiles, true);
window.addEventListener('paste', registerNativeFiles, true);

let announcedReady = false;
contextBridge.exposeInMainWorld('electronAPI', {
  acknowledgeTab: () => ipcRenderer.send('tab-received'),
  onFileOpen: (callback: (data: FileOpenData) => void): (() => void) => {
    const subscription = (_: IpcRendererEvent, data: FileOpenData) => callback(data);
    ipcRenderer.on('file-open', subscription);
    if (!announcedReady) {
      announcedReady = true;
      ipcRenderer.send('file-listener-ready');
    }
    return () => ipcRenderer.removeListener('file-open', subscription);
  },
  onFileNew: (callback: () => void): (() => void) => {
    const subscription = () => callback();
    ipcRenderer.on('file-new', subscription);
    return () => ipcRenderer.removeListener('file-new', subscription);
  },
  onDocumentHistory: (callback) => {
    const listener = (_: IpcRendererEvent, action: 'undo' | 'redo') => callback(action);
    ipcRenderer.on('document-history', listener);
    return () => ipcRenderer.removeListener('document-history', listener);
  },
  onFileSave: (callback: () => void): (() => void) => {
    const subscription = () => callback();
    ipcRenderer.on('file-save', subscription);
    return () => ipcRenderer.removeListener('file-save', subscription);
  },
  onFileSaveAs: (callback: () => void): (() => void) => {
    const subscription = () => callback();
    ipcRenderer.on('file-save-as', subscription);
    return () => ipcRenderer.removeListener('file-save-as', subscription);
  },
  onSaveAllAndQuit: (callback: () => Promise<boolean>): (() => void) => {
    const subscription = async () => {
      let saved = false;
      try {
        saved = await callback();
      } finally {
        ipcRenderer.send('save-all-result', saved);
      }
    };
    ipcRenderer.on('save-all-and-quit', subscription);
    return () => ipcRenderer.removeListener('save-all-and-quit', subscription);
  },
  onFormatText: (callback: (format: string) => void): (() => void) => {
    const subscription = (_: IpcRendererEvent, format: string) => callback(format);
    ipcRenderer.on('format-text', subscription);
    return () => ipcRenderer.removeListener('format-text', subscription);
  },
  setWordWrap: value => ipcRenderer.send('word-wrap-state', value),
  onToggleWordWrap: (callback: () => void): (() => void) => {
    const subscription = () => callback();
    ipcRenderer.on('toggle-word-wrap', subscription);
    return () => ipcRenderer.removeListener('toggle-word-wrap', subscription);
  },
  onRequestUnsavedDocs: (callback: () => string[]): (() => void) => {
    const handler = (_event: IpcRendererEvent, payload?: { requestId?: string }): void => {
      const docs = callback();
      const requestId = payload && typeof payload === 'object' ? payload.requestId : undefined;
      ipcRenderer.send('unsaved-docs-response', { requestId, docs });
    };
    ipcRenderer.on('request-unsaved-docs', handler);
    // Return cleanup function to remove listener
    return (): void => {
      ipcRenderer.removeListener('request-unsaved-docs', handler);
    };
  },
  onCloseTab: (callback: () => void): (() => void) => {
    const handler = (_event: IpcRendererEvent): void => callback();
    ipcRenderer.on('close-tab', handler);
    // Return cleanup function to remove listener
    return (): void => {
      ipcRenderer.removeListener('close-tab', handler);
    };
  },
  setDocumentActive: (token, active) => ipcRenderer.send('document-active', { token, active }),
  watchFile: (filePath: string): void => {
    ipcRenderer.send('watch-file', { filePath });
  },
  unwatchFile: (filePath: string): void => {
    ipcRenderer.send('unwatch-file', { filePath });
  },
  onFileChanged: (callback: (data: { filePath: string }) => void): (() => void) => {
    const handler = (_event: IpcRendererEvent, data: { filePath: string }): void => callback(data);
    ipcRenderer.on('file-changed', handler);
    return (): void => {
      ipcRenderer.removeListener('file-changed', handler);
    };
  },
  createWindowForTab: (data): Promise<{ success: true; data: void } | { success: false; error: string }> =>
    ipcRenderer.invoke('create-window-for-tab', data),
  closeWindow: (): Promise<void> =>
    ipcRenderer.invoke('close-window'),
  openExternalUrl: (url: string): Promise<{ success: true; data: void } | { success: false; error: string }> =>
    ipcRenderer.invoke('open-external-url', url),
  exportPDF: (data: { content: string; filename: string }): Promise<{ success: true; data: { filePath?: string } } | { success: false; error: string }> =>
    ipcRenderer.invoke('export-pdf', data),
  saveFile: (data) => ipcRenderer.invoke('save-file', data),
  readFile: (filePath) => ipcRenderer.invoke('read-file', { filePath }),
  getPathForFile: (file: File): string => webUtils.getPathForFile(file),
  showUnsavedDialog: (filename: string): Promise<{ success: true; data: { response: 'save' | 'dont-save' | 'cancel' } } | { success: false; error: string }> =>
    ipcRenderer.invoke('show-unsaved-dialog', { filename }),
  revealInFinder: (filePath: string): Promise<{ success: true; data: void } | { success: false; error: string }> =>
    ipcRenderer.invoke('reveal-in-finder', { filePath }),
  recognizeImageText: (png: Uint8Array) => ipcRenderer.invoke('recognize-image-text', png),
  imageMenu: (x: number, y: number, textSelected: boolean) =>
    ipcRenderer.invoke('image-menu', { x, y, textSelected }),
  readImageFile: (imagePath: string, markdownFilePath: string): Promise<{ success: true; data: { dataUri: string } } | { success: false; error: string; errorCode?: string }> =>
    ipcRenderer.invoke('read-image-file', { imagePath, markdownFilePath }),
  copyImageToDocument: (imagePath: string, markdownFilePath: string): Promise<{ success: true; data: { relativePath: string } } | { success: false; error: string }> =>
    ipcRenderer.invoke('copy-image-to-document', { imagePath, markdownFilePath }),
  saveImageFromData: (imageData: string, markdownFilePath: string): Promise<{ success: true; data: { relativePath: string } } | { success: false; error: string }> =>
    ipcRenderer.invoke('save-image-from-data', { imageData, markdownFilePath }),
  openMermaidWindow: (data: { svg: string; theme: string }): Promise<{ success: true; data: void } | { success: false; error: string }> =>
    ipcRenderer.invoke('open-mermaid-window', data),
  openFilePath: (filePath: string): Promise<{ success: true; data: void } | { success: false; error: string }> =>
    ipcRenderer.invoke('open-file-path', { filePath }),
  startSpeech: (data: { text: string; voice?: string; rate?: number; nextText?: string }): Promise<{ success: true; data: void } | { success: false; error: string }> =>
    ipcRenderer.invoke('tts:speak', data),
  stopSpeech: (): Promise<{ success: true; data: void } | { success: false; error: string }> =>
    ipcRenderer.invoke('tts:stop'),
  pauseSpeech: (): Promise<{ success: true; data: void } | { success: false; error: string }> =>
    ipcRenderer.invoke('tts:pause'),
  resumeSpeech: (): Promise<{ success: true; data: void } | { success: false; error: string }> =>
    ipcRenderer.invoke('tts:resume'),
  listVoices: (): Promise<{ success: true; data: Array<{ name: string; language: string; sampleText: string }> } | { success: false; error: string }> =>
    ipcRenderer.invoke('tts:list-voices'),
  onSpeechEnd: (callback: () => void): (() => void) => {
    const handler = (): void => callback();
    ipcRenderer.on('tts:ended', handler);
    return (): void => {
      ipcRenderer.removeListener('tts:ended', handler);
    };
  },
  getTTSEngineStatus: (): Promise<{ success: true; data: { engine: 'kokoro' | 'say'; voiceLabel: string } } | { success: false; error: string }> =>
    ipcRenderer.invoke('tts:engine-status'),
  onTTSEngineChanged: (callback: (status: { engine: 'kokoro' | 'say'; voiceLabel: string }) => void): (() => void) => {
    const handler = (_: IpcRendererEvent, status: { engine: 'kokoro' | 'say'; voiceLabel: string }): void => callback(status);
    ipcRenderer.on('tts:engine-changed', handler);
    return (): void => {
      ipcRenderer.removeListener('tts:engine-changed', handler);
    };
  },
  logDebug: (message: string, data?: unknown): void => ipcRenderer.send('log-debug', { message, data }),
} satisfies ElectronAPI);
