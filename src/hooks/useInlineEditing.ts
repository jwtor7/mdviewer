import { useCallback, useLayoutEffect, useReducer, useRef } from 'react';
import { flushSync } from 'react-dom';
import { createInlineEdit, type EditRegion } from '../utils/inlineMarkdown';
import { readInlineText } from '../utils/textEditing';

type Change = (content: string, separate?: boolean) => void;

interface Session {
  element: HTMLElement;
  touched: boolean;
  source: string;
  latest: string;
  region: EditRegion;
  apply: (text: string) => string;
}

function fieldAt(offset: number): HTMLElement | undefined {
  return Array.from(document.querySelectorAll<HTMLElement>('[data-edit-start]')).find(field =>
    Number(field.dataset.editStart) <= offset && offset <= Number(field.dataset.editEnd));
}

// Save and undo see every edit. Keep the Markdown tree on its original
// source while the active element owns the caret and composition state.
export function useInlineEditing(content: string, change?: Change) {
  const active = useRef<Session | null>(null);
  const current = useRef({ content, change });
  current.current = { content, change };
  const [revision, reset] = useReducer(n => n + 1, 0);
  const restore = useRef<{ offset: number; text: string } | null>(null);
  const [, refresh] = useReducer(n => n + 1, 0);
  const editable = !!change;
  const source = editable && active.current ? active.current.source : content;

  useLayoutEffect(() => {
    const session = active.current;
    if (session && (session.latest !== content || !editable || !session.element.isConnected)) {
      if (editable && session.latest !== content) {
        // Find the changed block before replacing the live DOM. Consecutive
        // undo steps can move to a different paragraph or code block.
        let offset = 0;
        while (offset < content.length && content.charAt(offset) === session.latest.charAt(offset)) offset++;
        const delta = session.latest.length - session.source.length;
        const previous = offset >= session.region.start && offset <= session.region.end + delta
          ? session.element : fieldAt(offset > session.region.end + delta ? offset - delta : offset);
        restore.current = { offset, text: previous ? readInlineText(previous) : '' };
        reset();
      } else if (editable && session.source !== content) {
        refresh();
      }
      active.current = null;
    }
  });

  useLayoutEffect(() => {
    const target = restore.current;
    restore.current = null;
    if (!target) return;
    const field = fieldAt(target.offset);
    if (!field) return;
    field.focus({ preventScroll: true });
    field.scrollIntoView?.({ block: 'nearest' });
    const text = readInlineText(field);
    let suffix = 0;
    while (suffix < Math.min(text.length, target.text.length) &&
      text.charAt(text.length - 1 - suffix) === target.text.charAt(target.text.length - 1 - suffix)) suffix++;
    let offset = text.length - suffix;
    const walker = document.createTreeWalker(field, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const size = node.textContent?.length ?? 0;
      if (offset <= size) {
        window.getSelection()?.collapse(node, offset);
        break;
      }
      offset -= size;
    }
  }, [revision]);

  const editorProps = useCallback((region: EditRegion, redrawField: () => void) => {
    if (!editable) return {};
    const begin = (element: HTMLElement): Session => {
      const original = current.current.content;
      const session = { element, touched: false, source: original, latest: original, region, apply: createInlineEdit(original, region) };
      active.current = session;
      return session;
    };
    return {
      'data-edit-start': region.start,
      'data-edit-end': region.end,
      role: 'textbox',
      'aria-label': region.code ? 'Edit code block' : undefined,
      'aria-multiline': !region.cell,
      contentEditable: 'plaintext-only' as const,
      suppressContentEditableWarning: true,
      spellCheck: region.code ? false : undefined,
      className: region.code ? 'inline-code-editor' : 'inline-text-editor',
      onFocus: (event: React.FocusEvent<HTMLElement>) => {
        begin(event.currentTarget);
      },
      onInput: (event: React.FormEvent<HTMLElement>) => {
        const element = event.currentTarget;
        // Highlight changes rebuild regions against the frozen source. Keep the original offsets.
        const session = active.current?.element === element
          ? active.current : begin(element);
        session.touched = true;
        const next = session.apply(readInlineText(element));
        if (next === session.latest) return;
        const startGroup = session.source === session.latest;
        session.latest = next;
        const kind = (event.nativeEvent as InputEvent).inputType;
        current.current.change?.(next, startGroup || kind === 'insertFromPaste' || kind === 'deleteByCut');
      },
      onBlur: (event: React.FocusEvent<HTMLElement>) => {
        const session = active.current;
        if (session?.element !== event.currentTarget) return;
        active.current = null;
        // Reparse before focus moves to another block. Its offsets can have
        // shifted by the entire length of the preceding edit.
        // Even changed source can parse to the same text (e.g. a trailing
        // space after bold). Restore markup removed from the live DOM.
        if (session.touched) redrawField();
        if (session.latest !== session.source) flushSync(refresh);
      },
    };
  }, [editable]);

  return { source, editorProps, current, revision };
}
