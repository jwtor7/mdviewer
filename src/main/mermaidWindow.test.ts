import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';
import { mermaidWindowHtml } from './mermaidWindow';

function diagram() {
  const html = mermaidWindowHtml('<svg width="400" height="200"></svg>', 'light');
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const view = Object.assign(new EventTarget(), { innerWidth: 1200, innerHeight: 800, close: vi.fn() });
  // Only run the app's own static control script with a synthetic document and window.
  runInNewContext(doc.querySelector('script')!.textContent!, { window: view, document: doc });
  const image = doc.querySelector('img')!;
  const bounds = vi.spyOn(image, 'getBoundingClientRect').mockReturnValue({ width: 400, height: 200 } as DOMRect);
  const container = doc.getElementById('container')!;
  const key = (name: string, options: KeyboardEventInit = {}) =>
    view.dispatchEvent(new KeyboardEvent('keydown', { key: name, ...options }));
  return { doc, view, image, bounds, container, key };
}

describe('Expanded diagram', () => {
  it('uses fresh nonces for both resources and keeps SVG out of document markup', () => {
    const { doc } = diagram();
    const nonce = doc.querySelector('script')!.nonce;
    expect(nonce).toBeTruthy();
    expect(diagram().doc.querySelector('script')!.nonce).not.toBe(nonce);
    expect(doc.querySelector('style')!.nonce).toBe(nonce);
    expect(doc.querySelector('meta[http-equiv]')?.getAttribute('content')).toBe(
      `default-src 'none'; img-src data:; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}';`);
    expect(doc.querySelector('svg')).toBeNull();
    expect(doc.querySelector('img')!.src).toMatch(/^data:image\/svg\+xml;base64,/);
  });

  it('fits from the origin on load, resize and bare 0, leaving modified keys to the menu', () => {
    const { doc, view, image, bounds, container, key } = diagram();
    expect(image.draggable).toBe(false);
    expect(doc.querySelector('style')!.textContent?.split('#container {')[1].split('}')[0]).not.toContain('center');
    image.dispatchEvent(new Event('load'));
    expect(container.style.transform).toBe('translate(200px, 200px) scale(2)');
    key('=', { metaKey: true });
    key('-', { ctrlKey: true });
    expect(container.style.transform).toContain('scale(2)');
    key('+', { shiftKey: true });
    expect(container.style.transform).toContain('scale(2.5)');
    key('0');
    expect(container.style.transform).toBe('translate(200px, 200px) scale(2)');
    bounds.mockReturnValue({ width: 2000, height: 1000 } as DOMRect);
    view.innerWidth = 1040;
    view.dispatchEvent(new Event('resize'));
    expect(container.style.transform).toBe('translate(20px, 150px) scale(0.5)');
    key('Escape');
    expect(view.close).toHaveBeenCalledOnce();
  });
});
