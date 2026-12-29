/**
 * useIPCListeners Hook
 *
 * Consolidates IPC event subscriptions from the main process.
 * Handles: onRequestUnsavedDocs, onSaveAllAndQuit, onFormatText,
 * onToggleWordWrap, and onCloseTab events.
 */

import { useEffect, useLayoutEffect, useRef } from 'react';
import type { Document } from '../types/document';

export interface UseIPCListenersProps {
  documents: Document[];
  saveDocument: (doc: Document) => Promise<boolean>;
  setActiveTabId: (id: string) => void;
  handleFormat: (format: 'bold' | 'italic' | 'list' | 'code' | 'quote' | 'hr' | 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6') => void;
  toggleWordWrap: () => void;
  handleCloseTab: (e: React.MouseEvent<HTMLButtonElement>, id: string) => Promise<void>;
  activeTabId: string;
}

/**
 * Hook to manage IPC event listeners from the Electron main process.
 * This is a side-effect only hook that sets up listeners on mount
 * and cleans them up on unmount or when dependencies change.
 */
export const useIPCListeners = ({
  documents,
  saveDocument,
  setActiveTabId,
  handleFormat,
  toggleWordWrap,
  handleCloseTab,
  activeTabId,
}: UseIPCListenersProps): void => {
  // Electron needs the veto synchronously. A window close event cannot wait
  // for the editor to reply with the list of unsaved documents.
  const dirty = documents.some(doc => doc.dirty);
  const current = useRef(documents);
  useLayoutEffect(() => { current.current = documents; }, [documents]);
  useLayoutEffect(() => {
    if (!dirty) return;
    const preventClose = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = false;
    };
    window.addEventListener('beforeunload', preventClose);
    return () => window.removeEventListener('beforeunload', preventClose);
  }, [dirty]);

  useLayoutEffect(() => {
    const cleanup = window.electronAPI?.onRequestUnsavedDocs?.(() => {
      return current.current.filter(d => d.dirty).map(d => d.name);
    });

    return () => cleanup?.();
  }, []);

  // Handle save-all-and-quit event from main process
  useLayoutEffect(() => {
    if (!window.electronAPI?.onSaveAllAndQuit) return;

    const cleanup = window.electronAPI.onSaveAllAndQuit(async () => {
      // Save all dirty documents
      const dirtyDocs = current.current.filter(d => d.dirty);

      for (const doc of dirtyDocs) {
        setActiveTabId(doc.id);
        if (!await saveDocument(doc)) return false;
      }
      // A different tab may have become dirty while a native prompt was open.
      return !current.current.some(doc => doc.dirty);
    });

    return cleanup;
  }, [saveDocument, setActiveTabId]);

  // Listen for format-text IPC events from context menu
  useEffect(() => {
    const cleanup = window.electronAPI.onFormatText((format) => {
      handleFormat(format as 'bold' | 'italic' | 'list');
    });
    return cleanup;
  }, [handleFormat]);

  // Listen for toggle-word-wrap IPC events from View menu
  useEffect(() => {
    const cleanup = window.electronAPI.onToggleWordWrap(() => {
      toggleWordWrap();
    });
    return cleanup;
  }, [toggleWordWrap]);

  // Listen for close-tab IPC events from File menu
  useEffect(() => {
    if (!window.electronAPI?.onCloseTab) return;
    const cleanup = window.electronAPI.onCloseTab(() => {
      // Close the currently active tab
      handleCloseTab({ stopPropagation: () => { } } as React.MouseEvent<HTMLButtonElement>, activeTabId);
    });
    return cleanup;
  }, [activeTabId, handleCloseTab]);

};

export default useIPCListeners;
