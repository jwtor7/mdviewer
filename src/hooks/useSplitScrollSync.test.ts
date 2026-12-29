import { renderHook, fireEvent } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useSplitScrollSync } from './useSplitScrollSync';

function setup() {
  const root = document.createElement('div');
  root.innerHTML = `
    <textarea></textarea>
    <div class="split-pane-right">
      <div class="markdown-preview">
        <p data-source-start="4">ab</p>
      </div>
    </div>`;
  const editor = root.querySelector('textarea')!;
  const preview = root.querySelector<HTMLElement>('.markdown-preview')!;
  const block = root.querySelector('p')!;
  editor.value = 'a\nb\nc';
  editor.style.cssText = 'line-height: 20px; padding: 0';
  Object.defineProperty(editor, 'scrollHeight', { value: 100 });
  Object.defineProperty(preview, 'scrollHeight', { value: 200 });
  const measure = vi.spyOn(block, 'getBoundingClientRect').mockImplementation(() => ({ top: 80 - preview.scrollTop } as DOMRect));
  let resized!: () => void;
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: () => void) { resized = callback; }
    observe() {}
    disconnect() {}
  });
  const queue = new Map<number, FrameRequestCallback>();
  let id = 0;
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { queue.set(++id, cb); return id; });
  vi.stubGlobal('cancelAnimationFrame', (key: number) => queue.delete(key));
  const flush = () => { queue.forEach(cb => cb(0)); queue.clear(); };
  const props = {
    enabled: true, docId: 'a', content: editor.value, wordWrap: false, previewPending: false,
    textareaRef: { current: editor }, splitViewRef: { current: root },
  };
  const hook = renderHook(useSplitScrollSync, { initialProps: props });
  const scroll = (el: HTMLElement, value: number) => {
    el.scrollTop = value;
    fireEvent.scroll(el);
  };
  return { editor, preview, measure, scroll, flush, queue, hook, props, resized };
}

describe('Split scroll listeners', () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  it('uses one layout until resize or image load and accepts a reversal immediately', () => {
    const { editor, preview, measure, scroll, flush, queue, resized } = setup();
    scroll(editor, 40);
    flush();
    expect(preview.scrollTop).toBe(80);
    fireEvent.scroll(preview);
    expect(queue.size).toBe(0);
    scroll(editor, 50);
    flush();
    scroll(preview, 120);
    flush();
    expect(editor.scrollTop).toBe(60);
    expect(measure).toHaveBeenCalledOnce();
    resized();
    scroll(editor, 65);
    flush();
    fireEvent.load(preview);
    scroll(preview, 100);
    flush();
    expect(measure).toHaveBeenCalledTimes(3);
  });

  it('cancels obsolete frames on a tab change, during deferred rendering and at unmount', () => {
    const { editor, preview, scroll, flush, queue, hook, props } = setup();
    scroll(editor, 40);
    hook.rerender({ ...props, docId: 'b' });
    flush();
    expect(preview.scrollTop).toBe(0);
    hook.rerender({ ...props, previewPending: true });
    scroll(editor, 55);
    expect(queue.size).toBe(0);
    hook.rerender(props);
    flush();
    expect(preview.scrollTop).toBeCloseTo(110);
    scroll(preview, 90);
    hook.unmount();
    expect(queue.size).toBe(0);
    fireEvent.scroll(editor);
    expect(queue.size).toBe(0);
  });

  it('lets a jump supersede the pending scroll, and waits for inline source positions', () => {
    const { editor, preview, scroll, flush, queue, hook } = setup();
    scroll(preview, 30);
    hook.result.current(4);
    expect(queue.size).toBe(0);
    expect(editor.selectionStart).toBe(4);
    expect(preview.scrollTop).toBe(56);
    preview.setAttribute('data-source-pending', 'true');
    scroll(editor, 95);
    flush();
    expect(preview.scrollTop).toBe(56);
  });
});
