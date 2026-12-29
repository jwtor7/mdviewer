import type { CreateWindowForTabDataInput, DocumentBinding, SaveFileDataInput } from './ipc-schemas';

export interface ImageTextLine {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface FileOpenData {
  filePath: string | null;
  content: string;
  name: string;
  transfer?: Pick<CreateWindowForTabDataInput, 'dirty' | 'lastSavedContent'>;
  isConverted?: boolean;
  originalFormat?: string;
  binding?: DocumentBinding;
}

export interface PDFExportData {
  content: string;
  filename: string;
}

export type SaveFileData = SaveFileDataInput;

export type SaveFileResult =
  | { kind: 'saved'; filePath: string; binding: DocumentBinding }
  | { kind: 'reloaded'; filePath: string; binding: DocumentBinding; content: string }
  | { kind: 'exported'; filePath: string; format: 'pdf' | 'txt' };

export type IPCResult<T> =
  | { success: true; data: T }
  | { success: false; error: string; errorCode?: string };

/** Which TTS engine is narrating and how to label its voice in the UI. */
export interface TTSEngineStatusData {
  engine: 'kokoro' | 'say';
  voiceLabel: string;
}

/**
 * Discriminated union representing all IPC message types in the application.
 *
 * This type provides compile-time safety for IPC communication between the main
 * and renderer processes. Each message type includes:
 * - channel: The IPC channel identifier
 * - data: The payload type for that specific channel
 *
 * @example
 * // In main process handler:
 * ipcMain.handle('file-open', (event, data: Extract<IPCMessage, { channel: 'file-open' }>['data']) => {
 *   // data is correctly typed as FileOpenData
 * });
 */
export type IPCMessage =
  /** Sent when a file should be opened in the renderer */
  | { channel: 'file-open'; data: FileOpenData }
  /** Request to create a new window for a tab that was dragged out */
  | { channel: 'create-window-for-tab'; data: CreateWindowForTabDataInput }
  /** Request to close the current window */
  | { channel: 'close-window'; data: void }
  | { channel: 'document-history'; data: 'undo' | 'redo' }
  | { channel: 'save-all-result'; data: boolean }
  /** Request to open an external URL in the default browser */
  | { channel: 'open-external-url'; data: string }
  /** Request to export document as PDF */
  | { channel: 'export-pdf'; data: PDFExportData }
  /** Request to save file to disk */
  | { channel: 'save-file'; data: SaveFileData }
  | { channel: 'word-wrap-state'; data: boolean }
  | { channel: 'file-save'; data: void }
  | { channel: 'file-save-as'; data: void }
  | { channel: 'document-active'; data: { token: string; active: boolean } }
  /** Request to read a file securely */
  | { channel: 'read-file'; data: { filePath: string } }
  /** Show confirmation dialog for unsaved changes */
  | { channel: 'show-unsaved-dialog'; data: { filename: string } }
  /** Reveal file in Finder (macOS), Explorer (Windows), or file manager (Linux) */
  | { channel: 'reveal-in-finder'; data: { filePath: string } }
  /** Request to close the active tab */
  | { channel: 'close-tab'; data: void }
  /** Start watching a file for external changes */
  | { channel: 'watch-file'; data: { filePath: string } }
  /** Stop watching a file for external changes */
  | { channel: 'unwatch-file'; data: { filePath: string } }
  /** Notification that a watched file changed on disk */
  | { channel: 'file-changed'; data: { filePath: string } }
  | { channel: 'recognize-image-text'; data: Uint8Array }
  | { channel: 'image-menu'; data: { x: number; y: number; textSelected: boolean } }
  /** Read an image file and return as base64 data URI */
  | { channel: 'read-image-file'; data: { imagePath: string; markdownFilePath: string } }
  /** Copy an image file to the document's images directory */
  | { channel: 'copy-image-to-document'; data: { imagePath: string; markdownFilePath: string } }
  /** Open a mermaid diagram in a dedicated zoomable window */
  | { channel: 'open-mermaid-window'; data: { svg: string; theme: string } }
  /** Request main process to open a file (handles conversion for non-markdown) */
  | { channel: 'open-file-path'; data: { filePath: string } }
  /** Start narrating text (Kokoro neural engine with macOS `say` fallback) */
  | { channel: 'tts:speak'; data: { text: string; voice?: string; rate?: number; nextText?: string } }
  /** Stop any active narration */
  | { channel: 'tts:stop'; data: void }
  /** Notification that narration finished (naturally or via stop) */
  | { channel: 'tts:ended'; data: void }
  /** List installed macOS `say` voices */
  | { channel: 'tts:list-voices'; data: void }
  /** Pause active narration via SIGSTOP */
  | { channel: 'tts:pause'; data: void }
  /** Resume paused narration via SIGCONT */
  | { channel: 'tts:resume'; data: void }
  /** Report which TTS engine will narrate (probes/warms Kokoro) */
  | { channel: 'tts:engine-status'; data: void }
  /** Notification that narration fell back from Kokoro to `say` */
  | { channel: 'tts:engine-changed'; data: TTSEngineStatusData };

export interface ElectronAPI {
  acknowledgeTab: () => void;
  onFileOpen: (callback: (data: FileOpenData) => void) => () => void;
  onFileNew: (callback: () => void) => () => void;
  onDocumentHistory: (callback: (action: 'undo' | 'redo') => void) => () => void;
  onFileSave: (callback: () => void) => () => void;
  onFileSaveAs: (callback: () => void) => () => void;
  onSaveAllAndQuit: (callback: () => Promise<boolean>) => () => void;
  onFormatText: (callback: (format: string) => void) => () => void;
  setWordWrap: (value: boolean) => void;
  onToggleWordWrap: (callback: () => void) => () => void;
  onCloseTab: (callback: () => void) => () => void;
  setDocumentActive: (token: string, active: boolean) => void;
  watchFile: (filePath: string) => void;
  unwatchFile: (filePath: string) => void;
  onFileChanged: (callback: (data: { filePath: string }) => void) => () => void;
  onRequestUnsavedDocs: (callback: () => string[]) => () => void;
  createWindowForTab: (data: CreateWindowForTabDataInput) => Promise<IPCResult<void>>;
  closeWindow: () => Promise<void>;
  openExternalUrl: (url: string) => Promise<IPCResult<void>>;
  exportPDF: (data: PDFExportData) => Promise<IPCResult<{ filePath?: string }>>;
  saveFile: (data: SaveFileData) => Promise<IPCResult<SaveFileResult>>;
  readFile: (filePath: string) => Promise<IPCResult<{ content: string; revision: string }>>;
  getPathForFile: (file: File) => string;
  showUnsavedDialog: (filename: string) => Promise<IPCResult<{ response: 'save' | 'dont-save' | 'cancel' }>>;
  revealInFinder: (filePath: string) => Promise<IPCResult<void>>;
  recognizeImageText: (png: Uint8Array) => Promise<IPCResult<ImageTextLine[]>>;
  imageMenu: (x: number, y: number, textSelected: boolean) => Promise<IPCResult<void>>;
  readImageFile: (imagePath: string, markdownFilePath: string) => Promise<IPCResult<{ dataUri: string }>>;
  copyImageToDocument: (imagePath: string, markdownFilePath: string) => Promise<IPCResult<{ relativePath: string }>>;
  saveImageFromData: (imageData: string, markdownFilePath: string) => Promise<IPCResult<{ relativePath: string }>>;
  openMermaidWindow: (data: { svg: string; theme: string }) => Promise<IPCResult<void>>;
  openFilePath: (filePath: string) => Promise<IPCResult<void>>;
  startSpeech: (data: { text: string; voice?: string; rate?: number; nextText?: string }) => Promise<IPCResult<void>>;
  stopSpeech: () => Promise<IPCResult<void>>;
  pauseSpeech: () => Promise<IPCResult<void>>;
  resumeSpeech: () => Promise<IPCResult<void>>;
  listVoices: () => Promise<IPCResult<Array<{ name: string; language: string; sampleText: string }>>>;
  onSpeechEnd: (callback: () => void) => () => void;
  getTTSEngineStatus: () => Promise<IPCResult<TTSEngineStatusData>>;
  onTTSEngineChanged: (callback: (status: TTSEngineStatusData) => void) => () => void;
  logDebug: (message: string, data?: unknown) => void;
}

declare global {
  interface Window {
    electronAPI: ElectronAPI;
    MAIN_WINDOW_VITE_DEV_SERVER_URL: string;
    MAIN_WINDOW_VITE_NAME: string;
  }
}

// Vite global constants injected by Electron Forge
declare const MAIN_WINDOW_VITE_DEV_SERVER_URL: string | undefined;
declare const MAIN_WINDOW_VITE_NAME: string;

// Make these available in main process as well
declare global {
  const MAIN_WINDOW_VITE_DEV_SERVER_URL: string | undefined;
  const MAIN_WINDOW_VITE_NAME: string;
}
