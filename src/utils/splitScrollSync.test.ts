import { describe, it, expect, vi } from 'vitest';
import { makeScrollMap, mapScroll, measureEditor, textareaOffsets } from './splitScrollSync';

describe('split scroll geometry', () => {
  it('round-trips the first, middle and last viewport with 101 evenly spaced rows', () => {
    const rows = Array.from({ length: 101 }, (_, i) => ({ editor: i * 20, preview: i * 20 }));
    const points = makeScrollMap(rows, 1600, 1600);
    expect(points).toHaveLength(81);
    for (const y of [0, 13, 800, 1599, 1600]) {
      expect(mapScroll(points, 'editor', y)).toBe(y);
      expect(mapScroll(points, 'preview', y)).toBe(y);
    }
  });

  it('ignores nested, duplicate and out-of-order blocks and keeps travel reversible', () => {
    const points = makeScrollMap([
      { editor: 70, preview: 130 }, { editor: 70, preview: 140 },
      { editor: 72, preview: 120 }, { editor: 300, preview: 400 },
      { editor: 450, preview: 800 },
    ], 500, 800);
    expect(points).toHaveLength(4);
    expect(mapScroll(points, 'preview', 130)).toBe(70);
    expect(mapScroll(points, 'editor', 300)).toBe(400);
    for (const y of [20, 140, 499]) {
      expect(mapScroll(points, 'preview', mapScroll(points, 'editor', y))).toBeCloseTo(y);
    }
    expect(mapScroll(points, 'preview', 900)).toBe(500);
    expect(mapScroll(points, 'editor', -1)).toBe(0);
  });

  it('uses proportional travel without blocks and does nothing without overflow', () => {
    expect(mapScroll(makeScrollMap([], 500, 900), 'editor', 250)).toBe(450);
    expect(makeScrollMap([], 500, 0)).toEqual([]);
    expect(mapScroll([], 'editor', 250)).toBe(0);
  });

  it('normalizes CRLF and includes editor padding and soft wraps', () => {
    const source = 'abc\r\nxyz\r\n# end';
    expect(textareaOffsets(source, [0, 5, 10])).toEqual([0, 4, 8]);
    const textarea = document.createElement('textarea');
    document.body.append(textarea);
    textarea.value = source;
    textarea.style.cssText = 'padding: 12px; line-height: 20px; white-space: pre';
    Object.defineProperty(textarea, 'clientWidth', { value: 100 });
    expect(measureEditor(textarea, source, [10])).toEqual([{ offset: 8, top: 52 }]);
    textarea.style.whiteSpace = 'pre-wrap';
    const range = document.createRange();
    range.getBoundingClientRect = () => ({ top: range.startOffset === 8 ? 84 : 4 } as DOMRect);
    const createRange = vi.spyOn(document, 'createRange').mockReturnValue(range);
    try {
      const size = document.body.childElementCount;
      expect(measureEditor(textarea, source, [10])).toEqual([{ offset: 8, top: 92 }]);
      expect(document.body.childElementCount).toBe(size);
    } finally {
      createRange.mockRestore();
      textarea.remove();
    }
  });
});
