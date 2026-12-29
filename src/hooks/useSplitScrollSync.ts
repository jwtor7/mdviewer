import { useCallback, useLayoutEffect, useRef, type RefObject } from 'react';
import { mapScroll, measureScrollMap, selectSource, type Pane, type ScrollAnchor } from '../utils/splitScrollSync';

export interface UseSplitScrollSyncProps {
  enabled: boolean;
  docId: string;
  content: string;
  wordWrap: boolean;
  previewPending: boolean;
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  splitViewRef: RefObject<HTMLDivElement | null>;
}

export const useSplitScrollSync = ({
  enabled, docId, content, wordWrap, previewPending, textareaRef, splitViewRef,
}: UseSplitScrollSyncProps) => {
  const jump = useRef<((offset: number) => void) | null>(null);
  const resume = useRef<string | null>(null);

  useLayoutEffect(() => {
    const editor = textareaRef.current;
    const preview = splitViewRef.current?.querySelector<HTMLElement>('.split-pane-right .markdown-preview');
    if (!enabled || !editor || !preview) {
      resume.current = null;
      return;
    }
    if (previewPending) {
      resume.current = docId;
      return;
    }
    let points: ScrollAnchor[] | undefined;
    let frame: number | undefined;
    const expected = new Map<HTMLElement, number>();
    const invalidate = () => { points = undefined; };
    const cancel = () => {
      if (frame !== undefined) cancelAnimationFrame(frame);
      frame = undefined;
    };
    const write = (pane: HTMLElement, top: number) => {
      if (Math.abs(pane.scrollTop - top) < 0.5) return;
      pane.scrollTop = top;
      // Scroll positions can be rounded or clamped. Suppress only that exact echo.
      expected.set(pane, pane.scrollTop);
    };
    const schedule = (from: Pane) => {
      const source = from === 'editor' ? editor : preview;
      const echo = expected.get(source);
      expected.delete(source);
      if (source.scrollTop === echo) return;
      cancel();
      frame = requestAnimationFrame(() => {
        frame = undefined;
        if (preview.hasAttribute('data-source-pending')) return;
        points ??= measureScrollMap(editor, preview, content);
        if (points.length) {
          write(from === 'editor' ? preview : editor, mapScroll(points, from, source.scrollTop));
        }
      });
    };
    const fromEditor = () => schedule('editor');
    const fromPreview = () => schedule('preview');
    jump.current = offset => {
      if (preview.hasAttribute('data-source-pending')) return;
      cancel();
      const target = preview.querySelector<HTMLElement>(`[data-source-start="${offset}"]`);
      write(editor, selectSource(editor, content, offset));
      if (target) {
        const top = target.getBoundingClientRect().top - preview.getBoundingClientRect().top;
        write(preview, preview.scrollTop + top - 24);
      }
    };

    const size = new ResizeObserver(invalidate);
    size.observe(editor);
    size.observe(preview);
    const layout = new MutationObserver(invalidate);
    layout.observe(preview, { subtree: true, childList: true, characterData: true, attributes: true });
    preview.addEventListener('load', invalidate, true);
    document.fonts?.addEventListener('loadingdone', invalidate);
    editor.addEventListener('scroll', fromEditor, { passive: true });
    preview.addEventListener('scroll', fromPreview, { passive: true });
    if (resume.current === docId) fromEditor();
    resume.current = null;

    return () => {
      jump.current = null;
      cancel();
      size.disconnect();
      layout.disconnect();
      preview.removeEventListener('load', invalidate, true);
      document.fonts?.removeEventListener('loadingdone', invalidate);
      editor.removeEventListener('scroll', fromEditor);
      preview.removeEventListener('scroll', fromPreview);
    };
  }, [enabled, docId, content, wordWrap, previewPending, textareaRef, splitViewRef]);

  return useCallback((offset: number) => jump.current?.(offset), []);
};

export default useSplitScrollSync;
