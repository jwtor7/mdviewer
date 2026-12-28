/**
 * useSaveFile Hook
 *
 * Orchestrates file saving with format-specific success messages.
 * Handles the save dialog, document updates, and dirty flag management.
 */

import { useCallback, useRef } from 'react';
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
  saveDocument: (doc: Document) => Promise<boolean>;
}

export const useSaveFile = ({
  activeDoc,
  documents,
  updateExistingDocument,
  markDocumentSaved,
  showError,
}: UseSaveFileProps): UseSaveFileReturn => {
  const latest = useRef(documents);
  latest.current = documents;
  const saveDocument = useCallback(async (doc: Document): Promise<boolean> => {
    if (!window.electronAPI?.saveFile) {
      showError('Save functionality not available');
      return false;
    }

    try {
      const result = await window.electronAPI.saveFile({
        content: doc.content,
        filename: doc.name,
        filePath: doc.filePath,
      });

      if (result.success) {
        // Show format-specific success message based on file extension
        const filePath = result.data.filePath?.toLowerCase() || '';
        let message = 'Markdown saved successfully!';
        if (filePath.endsWith('.pdf')) {
          message = 'PDF exported successfully!';
        } else if (filePath.endsWith('.txt')) {
          message = 'Text file saved successfully!';
        }
        showError(message, 'info');

        // Exporting a rendered copy cannot save pending Markdown edits.
        if (!filePath || filePath.endsWith('.pdf') || filePath.endsWith('.txt')) return false;

        // Update document with new filepath and filename
        if (result.data.filePath) {
          const filename = result.data.filePath.split('/').pop() || 'Untitled';
          updateExistingDocument(doc.id, {
            filePath: result.data.filePath,
            name: filename
          });
        }

        // Install the saved baseline before a pending close retries unload.
        flushSync(() => markDocumentSaved(doc.id, doc.content));
        // A successful write only permits closing the revision that was written.
        const current = latest.current.find(item => item.id === doc.id);
        return current?.content === doc.content && !current.dirty;
      } else {
        if (result.error !== 'Cancelled') {
          showError(result.error || 'Failed to save file');
        }
      }
    } catch {
      showError('Failed to save file');
    }
    return false;
  }, [showError, updateExistingDocument, markDocumentSaved]);

  const handleSave = useCallback(() => saveDocument(activeDoc), [saveDocument, activeDoc]);
  return { handleSave, saveDocument };
};

export default useSaveFile;
