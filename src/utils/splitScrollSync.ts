/** Positions in scroll space. Both directions interpolate the same measured points. */
export interface ScrollAnchor {
  editor: number;
  preview: number;
}

export type Pane = keyof ScrollAnchor;

export function makeScrollMap(points: ScrollAnchor[], editorMax: number, previewMax: number) {
  if (editorMax <= 0 || previewMax <= 0) return [];
  let previous = { editor: 0, preview: 0 };
  const result = [previous];
  for (const point of points) {
    if (point.editor > previous.editor && point.preview > previous.preview &&
        point.editor < editorMax && point.preview < previewMax) {
      result.push(point);
      previous = point;
    }
  }
  result.push({ editor: editorMax, preview: previewMax });
  return result;
}

export function mapScroll(points: ScrollAnchor[], from: Pane, position: number): number {
  if (points.length < 2 || !(position > 0)) return 0;
  let low = 0;
  let high = points.length - 1;
  while (high - low > 1) {
    const mid = (low + high) >>> 1;
    // eslint-disable-next-line security/detect-object-injection -- Bounded numeric index in a monotonic list.
    const point = points[mid];
    if ((from === 'editor' ? point.editor : point.preview) < position) low = mid;
    else high = mid;
  }
  const [a, b] = points.slice(low, high + 1);
  const ratio = from === 'editor'
    ? (position - a.editor) / (b.editor - a.editor)
    : (position - a.preview) / (b.preview - a.preview);
  const progress = Math.min(1, ratio);
  return from === 'editor'
    ? a.preview + progress * (b.preview - a.preview)
    : a.editor + progress * (b.editor - a.editor);
}

/** Translate ordered Markdown offsets into the textarea's LF-only coordinate space in one pass. */
export function textareaOffsets(source: string, offsets: number[]): number[] {
  let cr = source.indexOf('\r\n');
  let removed = 0;
  return offsets.map(offset => {
    while (cr >= 0 && cr + 1 < offset) {
      removed++;
      cr = source.indexOf('\r\n', cr + 2);
    }
    return offset - removed;
  });
}

/** Measure soft wraps with the editor's font, padding and usable width. One
 * layout per snapshot, with a line-height fallback for unwrapped text. */
export function measureEditor(textarea: HTMLTextAreaElement, source: string, offsets: number[]) {
  if (!offsets.length) return [];
  const style = getComputedStyle(textarea);
  const padding = parseFloat(style.paddingTop) || 0;
  const lineHeight = parseFloat(style.lineHeight) || 21;
  const positions = textareaOffsets(source, offsets);
  const value = textarea.value;
  const range = document.createRange();
  if (style.whiteSpace === 'pre' || !textarea.clientWidth || !range.getBoundingClientRect) {
    let line = 0;
    let newline = value.indexOf('\n');
    return positions.map(offset => {
      while (newline >= 0 && newline < offset) {
        line++;
        newline = value.indexOf('\n', newline + 1);
      }
      return { offset, top: padding + line * lineHeight };
    });
  }

  const mirror = document.createElement('div');
  Object.assign(mirror.style, {
    position: 'fixed', visibility: 'hidden', pointerEvents: 'none', top: '0', left: '0',
    boxSizing: 'border-box', width: textarea.clientWidth + 'px', padding: style.padding,
    fontFamily: style.fontFamily, fontSize: style.fontSize, fontWeight: style.fontWeight,
    fontStyle: style.fontStyle, lineHeight: style.lineHeight, letterSpacing: style.letterSpacing,
    tabSize: style.tabSize, whiteSpace: style.whiteSpace, overflowWrap: style.overflowWrap,
    wordBreak: style.wordBreak, textIndent: style.textIndent, direction: style.direction,
  });
  const text = document.createTextNode(value + '\u200b');
  mirror.append(text);
  document.body.append(mirror);
  try {
    const y = (offset: number) => {
      const pos = Math.min(offset, value.length);
      range.setStart(text, pos);
      range.setEnd(text, pos + 1);
      return range.getBoundingClientRect().top;
    };
    const origin = y(0);
    return positions.map(offset => ({ offset, top: padding + y(offset) - origin }));
  } finally {
    mirror.remove();
  }
}

export function measureScrollMap(textarea: HTMLTextAreaElement, preview: HTMLElement, content: string) {
  const editorMax = textarea.scrollHeight - textarea.clientHeight;
  const previewMax = preview.scrollHeight - preview.clientHeight;
  if (editorMax <= 0 || previewMax <= 0) return [];
  const base = preview.scrollTop - preview.getBoundingClientRect().top;
  const blocks = preview.querySelectorAll<HTMLElement>('[data-source-start]');
  const offsets: number[] = [];
  const tops: number[] = [];
  // Bound the number of layout reads even in a document with thousands of list items.
  const step = Math.max(1, Math.ceil(blocks.length / 1500));
  let previous = -1;
  for (let i = 0; i < blocks.length; i += step) {
    const block = blocks.item(i);
    const offset = Number(block.dataset.sourceStart);
    if (!Number.isInteger(offset) || offset <= previous || offset > content.length) continue;
    previous = offset;
    offsets.push(offset);
    tops.push(block.getBoundingClientRect().top + base);
  }
  const editor = measureEditor(textarea, content, offsets);
  // eslint-disable-next-line security/detect-object-injection -- Measured tops share the ordered offset array's indices.
  return makeScrollMap(editor.map(({ top }, i) => ({ editor: top, preview: tops[i] })), editorMax, previewMax);
}

export function selectSource(textarea: HTMLTextAreaElement, content: string, offset: number) {
  const position = measureEditor(textarea, content, [offset])[0];
  textarea.focus({ preventScroll: true });
  textarea.setSelectionRange(position.offset, position.offset);
  return Math.max(0, position.top - 24);
}
