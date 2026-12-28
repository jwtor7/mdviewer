import React, { useEffect, useRef, useState } from 'react';
import { IMAGE_CONFIG } from '../constants/index';
import type { ImageTextLine } from '../types/electron';

// Serialize recognition per window so scrolling through a long file doesn't
// allocate a canvas and launch a Vision process for every image at once.
let pending = Promise.resolve();

async function recognize(image: HTMLImageElement): Promise<ImageTextLine[]> {
  const { naturalWidth: width, naturalHeight: height } = image;
  const scale = Math.min(1, IMAGE_CONFIG.OCR_MAX_EDGE / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext('2d');
  if (!context) return [];
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve));
  if (!blob || !image.isConnected) return [];
  const result = await window.electronAPI.recognizeImageText(new Uint8Array(await blob.arrayBuffer()));
  if (!result.success) throw new Error(result.error);
  return result.data;
}

export default function PreviewImage(props: React.ImgHTMLAttributes<HTMLImageElement>) {
  const ref = useRef<HTMLImageElement>(null);
  const [lines, setLines] = useState<ImageTextLine[]>([]);
  const [status, setStatus] = useState<string>();

  useEffect(() => {
    const image = ref.current;
    if (!image || !window.electronAPI?.recognizeImageText) return;
    let disposed = false;
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      observer.disconnect();
      setStatus('Recognizing text…');
      pending = pending.then(async () => {
        if (disposed) return;
        await image.decode();
        if (disposed) return;
        const result = await recognize(image);
        if (!disposed) {
          setLines(result);
          setStatus(result.length ? 'Drag to select text' : undefined);
        }
      }).catch(() => {
        if (!disposed) setStatus('Text recognition unavailable');
      });
    }, { rootMargin: '200px' });
    observer.observe(image);
    return () => {
      disposed = true;
      observer.disconnect();
    };
  }, [props.src]);

  // Fit real selectable text to each line, including after a window resize.
  useEffect(() => {
    const image = ref.current;
    if (!image || !lines.length) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      const spans = image.parentElement?.querySelectorAll<HTMLElement>('.image-line');
      lines.forEach((line, i) => {
        const span = spans?.item(i);
        if (!span?.offsetWidth) return;
        span.style.transform = `scale(${width * line.width / span.offsetWidth}, ${height * line.height / 100})`;
      });
    });
    observer.observe(image);
    return () => observer.disconnect();
  }, [lines]);

  const openMenu = async (event: React.MouseEvent<HTMLSpanElement>) => {
    const image = ref.current;
    if (!image || !window.electronAPI?.imageMenu) return;
    event.preventDefault();
    const wrapper = event.currentTarget;
    const selection = window.getSelection();
    const textSelected = !!selection?.toString() && wrapper.contains(selection.anchorNode);
    if (!textSelected && selection) {
      const range = document.createRange();
      range.selectNode(image);
      selection.removeAllRanges();
      selection.addRange(range);
    }
    // Let Electron hit-test the original image beneath any recognized text.
    wrapper.classList.add('image-menu-open');
    try {
      const result = await window.electronAPI.imageMenu(
        Math.floor(event.clientX), Math.floor(event.clientY), textSelected
      );
      if (!result.success) setStatus('Image menu unavailable');
    } catch {
      setStatus('Image menu unavailable');
    } finally {
      wrapper.classList.remove('image-menu-open');
    }
  };

  return (
    <span className="preview-image" onContextMenu={openMenu}
      title={status ?? 'Right-click to copy image'}>
      <img {...props} ref={ref} draggable={false} />
      <span className="image-text">
        {lines.map(({ text, x, y }, index) => (
          <span key={index} className="image-line" dir="auto"
            style={{ left: `${100 * x}%`, top: `${100 * y}%` }}>{text}</span>
        ))}
      </span>
    </span>
  );
}
