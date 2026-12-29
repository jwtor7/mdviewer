import React, { memo, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { OutlineHeading } from '../utils/outlineExtraction';

export interface OutlinePanelProps {
  headings: OutlineHeading[];
  onSelectHeading: (heading: OutlineHeading) => void;
  onClose: () => void;
}

const ROW_HEIGHT = 28;
const OVERSCAN = 8;

const OutlinePanel: React.FC<OutlinePanelProps> = memo(({ headings, onSelectHeading, onClose }) => {
  const minLevel = useMemo(() => headings.reduce<number>((min, h) => Math.min(min, h.level), 6), [headings]);
  const list = useRef<HTMLElement>(null);
  const [first, setFirst] = useState(0);
  const [visible, setVisible] = useState(24);
  const [active, setActive] = useState(0);
  const pendingFocus = useRef<number | null>(null);
  const count = headings.length;
  const top = Math.min(first, Math.max(0, count - visible));
  const start = Math.max(0, top - OVERSCAN);
  const end = Math.min(count, top + visible + OVERSCAN);
  const tabStop = active >= start && active < end ? active : top;

  useLayoutEffect(() => {
    const el = list.current;
    if (!el) return;
    const resize = () => {
      if (el.clientHeight) setVisible(Math.ceil(el.clientHeight / ROW_HEIGHT));
      setFirst(Math.floor(el.scrollTop / ROW_HEIGHT));
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(el);
    return () => observer.disconnect();
  }, [count]);

  useLayoutEffect(() => {
    if (pendingFocus.current === null) return;
    list.current?.querySelector<HTMLButtonElement>(`[data-index="${pendingFocus.current}"]`)?.focus({ preventScroll: true });
    pendingFocus.current = null;
  });

  const navigate = (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    const el = list.current;
    if (!el) return;
    let next: number;
    switch (event.key) {
      case 'ArrowDown': next = index + 1; break;
      case 'ArrowUp': next = index - 1; break;
      case 'Home': next = 0; break;
      case 'End': next = count - 1; break;
      case 'PageDown': next = index + visible; break;
      case 'PageUp': next = index - visible; break;
      default: return;
    }
    event.preventDefault();
    next = Math.max(0, Math.min(count - 1, next));
    if (next === index) return;
    const y = next * ROW_HEIGHT;
    if (y < el.scrollTop) el.scrollTop = y;
    else if (y + ROW_HEIGHT > el.scrollTop + el.clientHeight) {
      el.scrollTop = y + ROW_HEIGHT - el.clientHeight;
    }
    pendingFocus.current = next;
    setFirst(Math.floor(el.scrollTop / ROW_HEIGHT));
    setActive(next);
  };

  return (
    <aside className="outline-panel" aria-label="Document outline">
      <div className="outline-header">
        <span className="outline-title">Outline</span>
        <button type="button" className="outline-close" onClick={onClose}
          aria-label="Close outline" title="Close outline (Cmd+Shift+O)">×</button>
      </div>
      {!count ? (
        <div className="outline-empty">No headings in this document</div>
      ) : (
        <nav ref={list} className="outline-list" aria-label="Headings"
          onScroll={event => setFirst(Math.floor(event.currentTarget.scrollTop / ROW_HEIGHT))}>
          <div role="list" style={{ height: count * ROW_HEIGHT, position: 'relative' }}>
            {headings.slice(start, end).map((heading, i) => {
              const index = start + i;
              return (
                <div key={heading.id} role="listitem" aria-posinset={index + 1} aria-setsize={count}
                  style={{ position: 'absolute', top: index * ROW_HEIGHT, width: '100%', height: ROW_HEIGHT }}>
                  <button
                    type="button"
                    className={`outline-item outline-depth-${heading.level - minLevel}`}
                    data-index={index}
                    tabIndex={index === tabStop ? 0 : -1}
                    onFocus={() => setActive(index)}
                    onKeyDown={event => navigate(event, index)}
                    onClick={() => onSelectHeading(heading)}
                    title={heading.text}
                  >
                    <span className="outline-level-badge">H{heading.level}</span>
                    <span className="outline-item-text">{heading.text}</span>
                  </button>
                </div>
              );
            })}
          </div>
        </nav>
      )}
    </aside>
  );
});

OutlinePanel.displayName = 'OutlinePanel';

export default OutlinePanel;
