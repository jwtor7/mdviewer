/**
 * useSaveFile Hook
 *
 * Orchestrates file saving with format-specific success messages.
 * Handles the save dialog, document updates, and dirty flag management.
 */

import { useCallback, useRef, useLayoutEffect } from 'react';
import { flushSync } from 'react-dom';
import type { Document } from '../types/document';

export interface UseSaveFileProps {
  activeDoc: Document;
  documents: Document[];
  updateExistingDocument: (id: string, updates: Partial<Document>) => void;
  markDocumentSaved: (id: string, saved?: string) => void;
  showError: (message: string, type?: 'error' | 'info') => void;
}

export interface UseSaveFileReturn {
  handleSave: () => Promise<boolean>;
  handleSaveAs: () => Promise<boolean>;
  saveDocument: (doc: Document, options?: { saveAs?: boolean }) => Promise<boolean>;
}

export const useSaveFile = ({
  activeDoc,
  documents,
  updateExistingDocument,
  markDocumentSaved,
  showError,
}: UseSaveFileProps): UseSaveFileReturn => {
  const latest = useRef(documents);
  useLayoutEffect(() => { latest.current = documents; }, [documents]);
  const queues = useRef(new Map<string, Promise<boolean>>());

  const persist = useCallback(async (doc: Document, saveAs: boolean): Promise<boolean> => {
    if (!window.electronAPI?.saveFile) {
      showError('Save functionality not available');
      return false;
    }

    try {
      const result = await window.electronAPI.saveFile({
        content: doc.content, filename: doc.name, filePath: doc.filePath,
        binding: doc.binding, saveAs,
      });
      if (!result.success) {
        if (result.error !== 'Cancelled') showError(result.error || 'Failed to save file');
        return false;
      }
      const saved = result.data;
      if (saved.kind === 'exported') {
        showError(saved.format === 'pdf' ? 'PDF exported' : 'Text exported', 'info');
        return false;
      }

      const current = latest.current.find(item => item.id === doc.id);
      if (!current || current.filePath !== doc.filePath || current.binding?.token !== doc.binding?.token) {
        if (saved.binding.token !== doc.binding?.token) window.electronAPI.setDocumentActive(saved.binding.token, false);
        return false;
      }
      if (saved.kind === 'reloaded') {
        if (current !== doc) {
          showError('The draft changed during reload. Your edits were kept.');
          return false;
        }
        flushSync(() => updateExistingDocument(doc.id, { content: saved.content, binding: saved.binding }));
        showError('Reloaded from disk', 'info');
        return false;
      }

      // Install the destination and baseline together before any queued Save or window close.
      flushSync(() => {
        updateExistingDocument(doc.id, {
          name: saved.filePath.split('/').pop() || 'Untitled',
          filePath: saved.filePath, binding: saved.binding, isConverted: false,
        });
        markDocumentSaved(doc.id, doc.content);
      });
      showError('Markdown saved', 'info');
      const updated = latest.current.find(item => item.id === doc.id);
      return updated?.content === doc.content && !updated.dirty;
    } catch {
      showError('Failed to save file');
      return false;
    }
  }, [showError, updateExistingDocument, markDocumentSaved]);

  const saveDocument = useCallback((doc: Document, options?: { saveAs?: boolean }): Promise<boolean> => {
    const previous = queues.current.get(doc.id);
    const run = () => {
      const current = latest.current.find(item => item.id === doc.id);
      // A pending Save As can change the destination. Never write an obsolete snapshot.
      if (!current || current.content !== doc.content) return false;
      return persist(current, !!options?.saveAs);
    };
    const pending = previous ? previous.then(run) : Promise.resolve(run());
    queues.current.set(doc.id, pending);
    return pending.finally(() => {
      if (queues.current.get(doc.id) === pending) queues.current.delete(doc.id);
    });
  }, [persist]);

  const handleSave = useCallback(() => saveDocument(activeDoc), [saveDocument, activeDoc]);
  const handleSaveAs = useCallback(() => saveDocument(activeDoc, { saveAs: true }), [saveDocument, activeDoc]);
  return { handleSave, handleSaveAs, saveDocument };
};

export default useSaveFile;
