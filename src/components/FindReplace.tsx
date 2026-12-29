import React, { useState, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { createMatcher, MAX_SEARCH_HIGHLIGHTS, replaceAllMatches } from '../utils/search';
import { measureEditor } from '../utils/splitScrollSync';
import type { ViewMode } from '../constants/index';

export interface FindReplaceProps {
  content: string;
  onClose: () => void;
  onReplace: (newContent: string) => void;
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;
  onHighlightedContentChange: (content: React.ReactNode | null) => void;
  viewMode: ViewMode;
  previewMatchCount?: number;
  onRenderedHighlight?: (searchTerm: string, caseSensitive: boolean, currentMatchIndex: number) => void;
  onTextHighlight?: (searchTerm: string, caseSensitive: boolean, currentMatchIndex: number) => void;
}

const FindReplace: React.FC<FindReplaceProps> = ({
  content,
  onClose,
  onReplace,
  textareaRef,
  onHighlightedContentChange,
  viewMode,
  previewMatchCount,
  onRenderedHighlight,
  onTextHighlight
}) => {
  const [findText, setFindText] = useState('');
  const [replaceText, setReplaceText] = useState('');
  const [debouncedFindText, setDebouncedFindText] = useState('');
  const [caseSensitive, setCaseSensitive] = useState(false);
  const sourceMode = viewMode === 'raw' || viewMode === 'split';
  const [index, setCurrentMatchIndex] = useState(0);
  const matches = useMemo(() => sourceMode || previewMatchCount === undefined
    ? createMatcher(debouncedFindText, caseSensitive)(content) : [],
  [sourceMode, previewMatchCount, debouncedFindText, caseSensitive, content]);
  const count = !debouncedFindText ? 0 : sourceMode ? matches.length : previewMatchCount ?? matches.length;
  const currentMatchIndex = Math.min(index, count - 1);
  const [position, setPosition] = useState({ x: Math.max(0, window.innerWidth - 420), y: 10 });
  const [isDragging, setIsDragging] = useState(false);
  const dragOffsetRef = useRef({ x: 0, y: 0 });
  const findInputRef = useRef<HTMLInputElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  // Focus find input when component mounts
  useEffect(() => {
    findInputRef.current?.focus();
  }, []);

  // Debounce find text to avoid expensive scans on every keystroke
  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      setDebouncedFindText(findText);
    }, 150);
    return () => window.clearTimeout(timeoutId);
  }, [findText]);

  useLayoutEffect(() => {
    setCurrentMatchIndex(0);
  }, [debouncedFindText, caseSensitive, content, viewMode]);

  // Raw and Split navigate source matches. Bound the number of React nodes
  // without truncating the source count or the scope of Replace All.
  useEffect(() => {
    if (!sourceMode || !matches.length) {
      onHighlightedContentChange(null);
      return;
    }
    const parts: React.ReactNode[] = [];
    const first = Math.max(0, currentMatchIndex - MAX_SEARCH_HIGHLIGHTS / 2);
    let last = 0;
    matches.slice(first, first + MAX_SEARCH_HIGHLIGHTS).forEach((start, i) => {
      if (start > last) parts.push(content.slice(last, start));
      last = start + debouncedFindText.length;
      parts.push(
        <mark key={start} className={first + i === currentMatchIndex ? 'current-match' : ''}>
          {content.slice(start, last)}
        </mark>
      );
    });
    parts.push(content.slice(last));
    onHighlightedContentChange(<>{parts}</>);
  }, [matches, currentMatchIndex, content, debouncedFindText, onHighlightedContentChange, sourceMode]);

  useLayoutEffect(() => {
    if (viewMode === 'text') {
      onTextHighlight?.(debouncedFindText, caseSensitive, currentMatchIndex);
    } else {
      // In Split, only the source owns navigation. Preview markup can omit
      // source matches (for example link destinations and code).
      onRenderedHighlight?.(viewMode === 'raw' ? '' : debouncedFindText, caseSensitive,
        sourceMode ? -1 : currentMatchIndex);
    }
  }, [debouncedFindText, caseSensitive, currentMatchIndex, sourceMode, viewMode, onRenderedHighlight, onTextHighlight]);

  // eslint-disable-next-line security/detect-object-injection -- Index clamped to the current match list.
  const start = matches[currentMatchIndex];
  const end = start + debouncedFindText.length;
  useEffect(() => {
    const textarea = textareaRef.current;
    if (!sourceMode || start === undefined || !textarea) return;
    const [from, to] = measureEditor(textarea, content, [start, end]);
    textarea.setSelectionRange(from.offset, to.offset);
    textarea.scrollTop = Math.max(0, from.top - textarea.clientHeight / 2);
  }, [start, end, sourceMode, textareaRef, content, viewMode]);

  const handleNext = (): void => {
    if (count) setCurrentMatchIndex((currentMatchIndex + 1) % count);
  };

  const handlePrevious = (): void => {
    if (count) setCurrentMatchIndex((currentMatchIndex + count - 1) % count);
  };

  // Use the application's document history. Textarea substitution would
  // normalize every CRLF in the document and can lose literal dollar signs.
  const canReplace = sourceMode && start !== undefined && debouncedFindText === findText;
  const handleReplaceCurrent = (): void => {
    if (canReplace) onReplace(content.slice(0, start) + replaceText + content.slice(end));
  };

  const handleReplaceAll = (): void => {
    if (canReplace) onReplace(replaceAllMatches(content, debouncedFindText, caseSensitive, replaceText));
  };

  const handleKeyDown = (e: React.KeyboardEvent): void => {
    if (e.key === 'Escape') {
      onClose();
    } else if (e.key === 'Enter') {
      if (e.shiftKey) {
        handlePrevious();
      } else {
        handleNext();
      }
      e.preventDefault();
    }
  };

  const handleMouseDown = (e: React.MouseEvent): void => {
    // Don't start dragging if clicking on buttons or inputs
    if ((e.target as HTMLElement).tagName === 'BUTTON' ||
        (e.target as HTMLElement).tagName === 'INPUT') {
      return;
    }

    dragOffsetRef.current = {
      x: e.clientX - position.x,
      y: e.clientY - position.y,
    };
    setIsDragging(true);
  };

  // Add/remove mouse event listeners for dragging without re-attaching on every mousemove
  useEffect(() => {
    if (!isDragging) return;

    const handleMouseMove = (e: MouseEvent): void => {
      if (!panelRef.current) return;
      const panelWidth = panelRef.current.offsetWidth;
      const panelHeight = panelRef.current.offsetHeight;
      const newX = Math.max(0, Math.min(e.clientX - dragOffsetRef.current.x, window.innerWidth - panelWidth));
      const newY = Math.max(0, Math.min(e.clientY - dragOffsetRef.current.y, window.innerHeight - panelHeight));
      setPosition({ x: newX, y: newY });
    };

    const handleMouseUp = (): void => {
      setIsDragging(false);
    };

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDragging]);

  // Update CSS custom properties for position (CSP-compliant)
  useEffect(() => {
    if (panelRef.current) {
      panelRef.current.style.setProperty('--panel-x', `${position.x}px`);
      panelRef.current.style.setProperty('--panel-y', `${position.y}px`);
    }
  }, [position]);

  return (
    <div
      ref={panelRef}
      className={`find-replace-panel${isDragging ? ' is-dragging' : ''}`}
      onKeyDown={handleKeyDown}
    >
      <div
        className="find-replace-header"
        onMouseDown={handleMouseDown}
      >
        <span className="find-replace-title">Find & Replace</span>
        <button
          className="find-replace-close"
          onClick={onClose}
          aria-label="Close find and replace"
          title="Close (Esc)"
        >
          ×
        </button>
      </div>

      <div className="find-replace-content">
        <div className="find-replace-row">
          <input
            ref={findInputRef}
            type="text"
            className="find-replace-input"
            placeholder="Find"
            value={findText}
            onChange={(e) => setFindText(e.target.value)}
            aria-label="Find text"
          />
          <div className="find-replace-buttons">
            <button
              className="find-replace-btn"
              onClick={handlePrevious}
              disabled={count === 0}
              title="Previous (Shift+Enter)"
              aria-label="Go to previous match"
            >
              ↑
            </button>
            <button
              className="find-replace-btn"
              onClick={handleNext}
              disabled={count === 0}
              title="Next (Enter)"
              aria-label="Go to next match"
            >
              ↓
            </button>
            <span className="find-replace-count">
              {count > 0 ? `${currentMatchIndex + 1} of ${count}` : 'No matches'}
            </span>
          </div>
        </div>

        {(viewMode === 'raw' || viewMode === 'split') && (
          <div className="find-replace-row">
            <input
              type="text"
              className="find-replace-input"
              placeholder="Replace"
              value={replaceText}
              onChange={(e) => setReplaceText(e.target.value)}
              aria-label="Replace text"
            />
            <div className="find-replace-buttons">
              <button
                className="find-replace-btn"
                onClick={handleReplaceCurrent}
                disabled={!canReplace}
                title="Replace current match"
                aria-label="Replace current match"
              >
                Replace
              </button>
              <button
                className="find-replace-btn"
                onClick={handleReplaceAll}
                disabled={!canReplace}
                title="Replace all matches"
                aria-label="Replace all matches"
              >
                Replace All
              </button>
            </div>
          </div>
        )}

        <div className="find-replace-options">
          <label className="find-replace-checkbox">
            <input
              type="checkbox"
              checked={caseSensitive}
              onChange={(e) => setCaseSensitive(e.target.checked)}
              aria-label="Case sensitive search"
            />
            <span>Case sensitive</span>
          </label>
        </div>
      </div>
    </div>
  );
};

export default FindReplace;
