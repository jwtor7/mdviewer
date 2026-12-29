/**
 * useFileWatcher Hook
 *
 * Watches all open file-backed documents for external changes.
 * When a file changes on disk and the document has no local edits (not dirty),
 * the content is automatically reloaded from disk.
 * Dirty documents are left untouched to preserve user edits.
 */

import { useEffect, useRef, useLayoutEffect } from 'react';
import type { Document } from '../types/document';
import type { DocumentUpdate } from './useDocuments';

export interface UseFileWatcherProps {
  documents: Document[];
  updateExistingDocument: (id: string, updates: DocumentUpdate) => void;
}

export const useFileWatcher = ({
  documents,
  updateExistingDocument,
}: UseFileWatcherProps): void => {
  // Use ref to access current documents in the file-changed callback
  // without re-registering the listener on every documents change
  const documentsRef = useRef(documents);
  useLayoutEffect(() => { documentsRef.current = documents; }, [documents]);

  const watchedPathsRef = useRef<Set<string>>(new Set());

  // Sync watched paths with open documents
  useEffect(() => {
    if (!window.electronAPI?.watchFile || !window.electronAPI?.unwatchFile) return;

    const currentPaths = new Set(
      documents.filter(d => d.filePath && !d.isConverted).map(d => d.filePath!)
    );

    // Watch newly opened files
    for (const p of currentPaths) {
      if (!watchedPathsRef.current.has(p)) {
        window.electronAPI.watchFile(p);
      }
    }

    // Unwatch closed files
    for (const p of watchedPathsRef.current) {
      if (!currentPaths.has(p)) {
        window.electronAPI.unwatchFile(p);
      }
    }

    watchedPathsRef.current = currentPaths;
  }, [documents]);

  // Cleanup all watchers on unmount
  useEffect(() => {
    return () => {
      if (!window.electronAPI?.unwatchFile) return;
      for (const p of watchedPathsRef.current) {
        window.electronAPI.unwatchFile(p);
      }
      watchedPathsRef.current.clear();
    };
  }, []);

  // Listen for file-changed events from main process
  useEffect(() => {
    if (!window.electronAPI?.onFileChanged) return;

    const reads = new Map<string, symbol>();
    const cleanup = window.electronAPI.onFileChanged(async ({ filePath }) => {
      const clean = documentsRef.current.filter(d => d.filePath === filePath && !d.dirty && !d.isConverted);
      if (!clean.length) return;
      const request = Symbol();
      reads.set(filePath, request);

      try {
        const result = await window.electronAPI.readFile(filePath);
        if (!result.success || reads.get(filePath) !== request) return;

        const { content, revision } = result.data;
        // Save As can leave two tabs showing this path. Apply the read only
        // to the exact clean snapshots that requested it.
        for (const doc of clean) {
          if (!documentsRef.current.includes(doc)) continue;
          const binding = doc.binding && { ...doc.binding, revision };
          if (content !== doc.content) {
            updateExistingDocument(doc.id, { content, binding });
          } else if (binding && doc.binding?.revision !== revision) {
            updateExistingDocument(doc.id, { binding });
          }
        }
      } catch {
        // The next Save checks disk independently even if a watch read fails.
      } finally {
        if (reads.get(filePath) === request) reads.delete(filePath);
      }
    });

    return () => { reads.clear(); cleanup(); };
  }, [updateExistingDocument]);
};
