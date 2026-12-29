import { useEffect, useRef } from 'react';
import { DEFAULT_DOCUMENT, RENDERER_SECURITY } from '../constants/index.js';
import type { Document } from '../types/document.js';
import type { FileOpenData } from '../types/electron.js';
import type { DocumentUpdate } from './useDocuments.js';

export const useFileHandler = (
  addDocument: (doc: Partial<Document>) => string,
  updateExistingDocument: (id: string, updates: DocumentUpdate) => void,
  findDocumentByPath: (filePath: string) => Document | undefined,
  setActiveTabId: (id: string) => void,
  documents: Document[],
  closeTab: (id: string) => void,
  showError: (message: string) => void,
  onSave?: () => void,
  onNewFile?: () => void,
  onSaveAs?: () => void
): void => {
  const pending = useRef<Document | null>(null);
  useEffect(() => {
    const expected = pending.current;
    if (!expected) return;
    const tab = documents.find(doc => doc.id === expected.id);
    if (tab && tab.content === expected.content && tab.filePath === expected.filePath &&
        tab.dirty === expected.dirty && tab.lastSavedContent === expected.lastSavedContent) {
      pending.current = null;
      window.electronAPI.acknowledgeTab();
    }
  }, [documents]);

  useEffect(() => {
    // Listen for file content from main process
    if (window.electronAPI) {
      const cleanupFileOpen = window.electronAPI.onFileOpen((value: FileOpenData | string) => {
        // value is { filePath, content, name } or just string (legacy)
        const isFileOpenData = (val: FileOpenData | string): val is FileOpenData => {
          return typeof val === 'object' && 'content' in val;
        };

        const filePath = isFileOpenData(value) ? value.filePath : null;
        const fileContent = isFileOpenData(value) ? value.content : value;
        const fileName = isFileOpenData(value) ? value.name : 'Untitled';

        const binding = isFileOpenData(value) ? value.binding : undefined;
        const metadata = {
          ...(binding ? { binding } : {}),
          ...(isFileOpenData(value) && value.isConverted ? { isConverted: true } : {}),
        };
        const decline = () => {
          if (binding) window.electronAPI.setDocumentActive(binding.token, false);
        };

        // Security: Defense-in-depth validation of content size (HIGH-2 fix)
        // Main process already validates, but renderer should also verify
        if (fileContent.length > RENDERER_SECURITY.MAX_CONTENT_LENGTH) {
          decline();
          showError(`File too large. Maximum size is ${RENDERER_SECURITY.MAX_CONTENT_SIZE_MB}MB.`);
          return;
        }

        // A transferred draft carries its own baseline. Never reload it as disk content.
        const transfer = isFileOpenData(value) ? value.transfer : undefined;
        const existing = filePath && !transfer ? findDocumentByPath(filePath) : undefined;
        if (existing && filePath) {
          // Guard against overwriting unsaved changes
          if (existing.dirty && existing.content !== fileContent) {
            // If the disk content matches what we last saved, the user's local
            // edits are simply ahead of disk — no need to ask. useFileWatcher
            // already skips reloads on dirty docs, so just leave it alone.
            if (
              existing.lastSavedContent !== undefined &&
              fileContent === existing.lastSavedContent
            ) {
              decline();
              return;
            }
            const confirmReload = window.confirm(
              `"${existing.name}" has unsaved changes. Reload from disk and discard changes?`
            );
            if (!confirmReload) {
              decline();
              return;
            }
          }

          // Update existing document
          updateExistingDocument(existing.id, {
            content: fileContent, ...metadata,
            ...(existing.binding && !binding ? { binding: undefined } : {}),
          });
          setActiveTabId(existing.id);
        } else {
          const tab = { name: fileName, content: fileContent, filePath, ...metadata, ...transfer };
          const first = documents[0];
          let id: string;
          if (documents.length === 1 && first.id === 'default' && first.filePath === null &&
              !first.dirty && first.content === DEFAULT_DOCUMENT.content) {
            id = first.id;
            updateExistingDocument(id, tab);
          } else {
            id = addDocument(tab);
          }
          if (transfer) pending.current = { id, ...tab };
        }
      });

      // Listen for file-new event from main process (File → New menu)
      const cleanupFileNew = window.electronAPI.onFileNew(() => {
        // Generate unique "Untitled" name
        const untitledDocs = documents.filter(d => d.name.startsWith('Untitled'));
        let newName = 'Untitled';
        if (untitledDocs.length > 0) {
          // Find the highest number in existing "Untitled N" documents
          const numbers = untitledDocs
            .map(d => {
              // eslint-disable-next-line security/detect-unsafe-regex
              const match = d.name.match(/^Untitled(?: (\d+))?$/);
              return match ? (match[1] ? parseInt(match[1], 10) : 1) : 0;
            })
            .filter(n => n > 0);
          const maxNumber = numbers.length > 0 ? Math.max(...numbers) : 0;
          newName = `Untitled ${maxNumber + 1}`;
        }

        // Create new empty document
        addDocument({
          name: newName,
          content: '',
          filePath: null,
        });

        // Switch to Raw view when creating new document
        if (onNewFile) {
          onNewFile();
        }
      });

      // Listen for file-save event from main process (File → Save menu)
      const cleanupFileSave = onSave ? window.electronAPI.onFileSave(() => {
        onSave();
      }) : null;

      // Listen for file-save-as event from main process (File → Save As... menu)
      const cleanupFileSaveAs = onSaveAs && window.electronAPI.onFileSaveAs ? window.electronAPI.onFileSaveAs(() => {
        onSaveAs();
      }) : null;

      // Cleanup listeners on unmount or dependency change
      return () => {
        cleanupFileOpen();
        cleanupFileNew();
        if (cleanupFileSave) cleanupFileSave();
        if (cleanupFileSaveAs) cleanupFileSaveAs();
      };
    }
  }, [addDocument, updateExistingDocument, findDocumentByPath, setActiveTabId, documents, closeTab, showError, onSave, onNewFile, onSaveAs]);
};
