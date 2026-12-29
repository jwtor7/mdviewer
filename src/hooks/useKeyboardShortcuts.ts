import { useEffect } from 'react';

export interface UseKeyboardShortcutsProps {
  onBold: () => void;
  onItalic: () => void;
  onToggleView: () => void;
  onToggleTheme: () => void;
  onToggleWordWrap?: () => void;
  onSave?: () => void;
  onSaveAs?: () => void;
  onFind?: () => void;
  onUndo?: () => void;
  onRedo?: () => void;
  nativeRedo?: boolean;
  onNew?: () => void;
  onReadAloud?: () => void;
  onStopReading?: () => void;
  onNextSentence?: () => void;
  onPrevSentence?: () => void;
  onNextChapter?: () => void;
  onPrevChapter?: () => void;
  onReadFromCursor?: () => void;
  onToggleOutline?: () => void;
  onSelectTabIndex?: (index: number) => void;
}

export const useKeyboardShortcuts = ({
  onBold,
  onItalic,
  onToggleView,
  onToggleTheme,
  onToggleWordWrap,
  onSave,
  onSaveAs,
  onFind,
  onUndo,
  onRedo,
  nativeRedo,
  onNew,
  onReadAloud,
  onStopReading,
  onNextSentence,
  onPrevSentence,
  onNextChapter,
  onPrevChapter,
  onReadFromCursor,
  onToggleOutline,
  onSelectTabIndex,
}: UseKeyboardShortcutsProps): void => {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent): void => {
      if (e.defaultPrevented || e.isComposing || (e.metaKey && e.ctrlKey)) return;
      const isMod = e.metaKey || e.ctrlKey;
      const simple = isMod && !e.altKey && !e.shiftKey;

      // Cmd/Ctrl + B: Bold
      if (simple && e.key === 'b') {
        e.preventDefault();
        onBold();
      }
      // Cmd/Ctrl + I: Italic
      if (simple && e.key === 'i') {
        e.preventDefault();
        onItalic();
      }
      // Cmd/Ctrl + E: Toggle view mode
      if (simple && e.key === 'e') {
        e.preventDefault();
        onToggleView();
      }
      // Cmd/Ctrl + T: Toggle theme
      if (simple && e.key === 't') {
        e.preventDefault();
        onToggleTheme();
      }
      // Cmd/Ctrl + Alt + W: Toggle word wrap
      if (isMod && !e.repeat && !e.shiftKey && e.altKey && e.key.toLowerCase() === 'w' && onToggleWordWrap) {
        e.preventDefault();
        onToggleWordWrap();
      }
      // Cmd/Ctrl + S: Save
      if (simple && !e.repeat && e.key.toLowerCase() === 's' && onSave) {
        e.preventDefault();
        onSave();
      }
      // Cmd/Ctrl + Shift + S: Save As
      if (isMod && !e.repeat && !e.altKey && e.shiftKey && e.key.toLowerCase() === 's' && onSaveAs) {
        e.preventDefault();
        onSaveAs();
      }
      // Cmd/Ctrl + F: Find
      if (simple && e.key === 'f' && onFind) {
        e.preventDefault();
        onFind();
      }
      // Cmd/Ctrl + Z: Undo
      if (isMod && !e.altKey && e.key.toLowerCase() === 'z' && !e.shiftKey && onUndo) {
        e.preventDefault();
        onUndo();
      }
      // Cmd/Ctrl + Shift + Z: Redo
      if (isMod && !e.altKey && e.key.toLowerCase() === 'z' && e.shiftKey && !nativeRedo && onRedo) {
        e.preventDefault();
        onRedo();
      }
      // Cmd/Ctrl + Y: Redo (Windows convention)
      if (simple && e.key === 'y' && onRedo) {
        e.preventDefault();
        onRedo();
      }
      // Cmd/Ctrl + N: New document
      if (simple && e.key === 'n' && onNew) {
        e.preventDefault();
        onNew();
      }
      // Cmd/Ctrl + Shift + R: Read aloud (but NOT when Alt is held — that's Read from cursor)
      if (isMod && e.shiftKey && !e.altKey && e.key.toLowerCase() === 'r' && onReadAloud) {
        e.preventDefault();
        onReadAloud();
      }
      // Cmd/Ctrl + Shift + .: Stop reading (macOS cancel convention)
      if (isMod && e.shiftKey && e.key === '.' && onStopReading) {
        e.preventDefault();
        onStopReading();
      }
      // Cmd/Ctrl + Shift + ArrowRight: Next sentence
      if (isMod && e.shiftKey && e.key === 'ArrowRight' && onNextSentence) {
        e.preventDefault();
        onNextSentence();
      }
      // Cmd/Ctrl + Shift + ArrowLeft: Previous sentence
      if (isMod && e.shiftKey && e.key === 'ArrowLeft' && onPrevSentence) {
        e.preventDefault();
        onPrevSentence();
      }
      // Cmd/Ctrl + Shift + ]: Next chapter
      if (isMod && e.shiftKey && e.key === ']' && onNextChapter) {
        e.preventDefault();
        onNextChapter();
      }
      // Cmd/Ctrl + Shift + [: Previous chapter
      if (isMod && e.shiftKey && e.key === '[' && onPrevChapter) {
        e.preventDefault();
        onPrevChapter();
      }
      // Cmd/Ctrl + Alt + Shift + R: Read from cursor
      if (isMod && e.altKey && e.shiftKey && e.key.toLowerCase() === 'r' && onReadFromCursor) {
        e.preventDefault();
        onReadFromCursor();
      }
      // Cmd/Ctrl + Shift + O: Toggle document outline
      if (isMod && !e.repeat && e.shiftKey && !e.altKey && e.key.toLowerCase() === 'o' && onToggleOutline) {
        e.preventDefault();
        onToggleOutline();
      }
      // Cmd/Ctrl + 1-9: Quick tab switching (9 jumps to last tab)
      if (simple && /^[1-9]$/.test(e.key) && onSelectTabIndex) {
        e.preventDefault();
        onSelectTabIndex(parseInt(e.key, 10) - 1);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onBold, onItalic, onToggleView, onToggleTheme, onToggleWordWrap, onSave, onSaveAs, onFind, onUndo, onRedo, nativeRedo, onNew, onReadAloud, onStopReading, onNextSentence, onPrevSentence, onNextChapter, onPrevChapter, onReadFromCursor, onToggleOutline, onSelectTabIndex]);
};
