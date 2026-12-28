import { decodeString } from 'micromark-util-decode-string';

// These offsets refer to the parsed Markdown, before syntax highlighting
// splits a code block into spans or Find inserts marks.
export interface PreviewNode {
  type: string;
  value?: string;
  tagName?: string;
  children?: PreviewNode[];
  properties?: Record<string, unknown>;
  position?: { start: { offset?: number }; end: { offset?: number } };
  edit?: EditRegion;
}

interface Run {
  start: number;
  end: number;
  text: string;
  // Styled ranges beginning at this run, outermost first.
  wrappers?: { start: number; end: number; count: number }[];
  ticks?: number;
  emphasisStart?: number;
  emphasisEnd?: number;
}

export interface EditRegion {
  runs: Run[];
  start: number;
  end: number;
  code?: boolean;
  cell?: boolean;
}

const inline = new Set(['a', 'strong', 'em', 'del', 'code', 'span']);
const containers = new Set(['p', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'td', 'th']);

function textRuns(node: PreviewNode, source: string): Run[] {
  const start = node.position?.start.offset;
  const end = node.position?.end.offset;
  if (start == null || end == null) return [];
  if (node.type === 'text') return [{ start, end, text: (node.value ?? '').replace(/\r\n/g, '\n') }];
  if (node.tagName === 'code') {
    const ticks = source.slice(start, end).match(/^`+/)?.[0].length ?? 0;
    return [{ ticks, start: start + ticks, end: end - ticks, wrappers: [{ start, end, count: 1 }], text: node.children?.[0]?.value ?? '' }];
  }
  if (!inline.has(node.tagName ?? '')) return [];
  const parts = (node.children ?? []).flatMap(child => textRuns(child, source));
  if (parts.length && !node.children?.some(child => child.tagName === 'img')) {
    if (node.tagName === 'strong' || node.tagName === 'em' || node.tagName === 'del') {
      const first = parts[0];
      const last = parts[parts.length - 1];
      if (/^[*_~]+$/.test(source.slice(start, first.start))) first.emphasisStart = start;
      if (/^[*_~]+$/.test(source.slice(last.end, end))) last.emphasisEnd = end;
    }
    (parts[0].wrappers ??= []).unshift({ start, end, count: parts.length });
  }
  return parts;
}

// GFM otherwise turns a task into literal "[ ]" as soon as its last word
// is erased. Keep an empty label editable without inserting invisible text.
export function prepareEmptyTask(node: PreviewNode, source: string): void {
  const start = node.position?.start.offset;
  if (node.tagName !== 'li' || !node.children || start == null) return;
  const first = node.children.find(child => child.position);
  if (!first) return;
  const line = source.slice(start, node.position?.end.offset).split('\n', 1)[0].replace(/\r$/, '');
  const marker = line.match(/^(?:[-+*]|\d+[.)])[ \t]+\[([ xX])\][ \t]*$/);
  if (!marker) return;
  const items = first.tagName === 'p' ? first.children : node.children;
  const index = items?.findIndex(child => child.type === 'text' && child.value?.trim() === '[' + marker[1] + ']');
  if (!items || index == null || index < 0) return;
  const offset = start + line.length;
  items.splice(index, 1, {
    type: 'element', tagName: 'input', children: [],
    properties: { type: 'checkbox', checked: marker[1] !== ' ', disabled: true },
  }, { type: 'text', value: '', position: { start: { offset }, end: { offset } } });
  node.properties = { ...node.properties, className: ['task-list-item'] };
}

// Wrap just the inline content. List bullets, task markers, nested lists,
// pictures, heading prefixes and table delimiters stay outside the editor.
export function markEditable(node: PreviewNode, source: string): void {
  const { tagName, children } = node;
  if (!tagName || !children) return;
  if (tagName === 'pre') {
    const code = children[0];
    const start = node.position?.start.offset;
    const end = node.position?.end.offset;
    if (code?.tagName !== 'code' || start == null || end == null) return;
    const text = (code.children?.[0]?.value ?? '').replace(/\r\n/g, '\n').replace(/\n$/, '');
    // Remove the renderer's synthetic final newline from the editing surface.
    if (code.children?.[0]) code.children[0].value = text;
    node.edit = { start, end, code: true, runs: [{ start, end, text }] };
    return;
  }
  if (!containers.has(tagName)) return;
  const wrapped: PreviewNode[] = [];
  const cell = tagName === 'td' || tagName === 'th';
  if ((cell || /^h[1-6]$/.test(tagName)) && !children.length && node.position) {
    const pos = node.position.start.offset ?? 0;
    const start = cell ? pos + (source.charAt(pos) === '|' ? 1 : 0) : node.position.end.offset ?? pos;
    children.push({ type: 'text', value: '', position: { start: { offset: start }, end: { offset: start } } });
  }
  let runs: Run[] = [];
  let group: PreviewNode[] = [];
  const flush = () => {
    if (!runs.length) return;
    const start = group[0].position!.start.offset!;
    const end = group[group.length - 1].position!.end.offset!;
    wrapped.push({
      type: 'element', tagName: 'span', properties: {}, children: group,
      edit: { start, end, runs, cell },
    });
    runs = [];
    group = [];
  };
  for (const child of children) {
    const parts = textRuns(child, source);
    if (parts.length) {
      group.push(child);
      runs.push(...parts);
    } else {
      flush();
      wrapped.push(child);
    }
  }
  flush();
  node.children = wrapped;
}

function codeSource(raw: string, text: string, indent: string, newline: string): string {
  const marker = raw.match(/^`{3,}|^~{3,}/)?.[0];
  if (!marker) {
    const prefix = raw.match(/^[ \t]+/)?.[0] ?? '';
    return text.split('\n').map(line => prefix + line).join(newline + indent);
  }

  const firstBreak = raw.indexOf('\n');
  const opening = firstBreak < 0 ? raw + newline : raw.slice(0, firstBreak + 1);
  const last = raw.slice(raw.lastIndexOf('\n') + 1);
  const closing = last.match(/^[ >\t]*(`+|~+)[ \t]*$/)?.[1];
  // Pasting a literal fence into a sample must not close its code block.
  let size = marker.length;
  for (const line of text.split('\n')) {
    const match = line.trim().match(/^`+$|^~+$/)?.[0];
    if (match?.startsWith(marker)) size = Math.max(size, match.length + 1);
  }
  const fence = marker[0].repeat(size);
  const body = text ? indent + text.split('\n').join(newline + indent) : '';
  const head = opening.replace(marker, fence);
  if (firstBreak < 0 || !closing?.startsWith(marker)) return head + body;
  const tail = closing.length < size ? last.replace(closing, fence) : last;
  return head + body + (body ? newline : '') + tail;
}

interface Spelling {
  index: number;
  length: number;
  raw: string;
}

// Keep the source spelling of escaped punctuation, entities and continued
// lines. Editing a nearby word must not turn literal text into markup.
function sourceSpellings(raw: string, text: string): Spelling[] {
  if (raw === text) return [];
  const parts: Spelling[] = [];
  let removed = 0;
  const plain = raw.replace(/\\[^\r\n]|&#?[a-z0-9]{1,32};|\r?\n[ \t>]*/gi, (spelling, offset: number) => {
    const value = spelling.includes('\n') ? '\n' : decodeString(spelling);
    if (spelling !== value) {
      parts.push({ index: offset - removed, length: value.length, raw: spelling });
      removed += spelling.length - value.length;
    }
    return value;
  });
  return plain === text ? parts : [];
}

// Update runs incrementally so two separate edits in the same paragraph don't
// move intervening words inside a link or emphasis. Offsets always refer to
// the original parse, never to the length of a partially edited document.
function updateRuns(runs: (Run & { spellings: Spelling[] })[], value: string): void {
  const before = runs.map(run => run.text).join('');
  if (value === before) return;
  let left = 0;
  while (left < before.length && before.charAt(left) === value.charAt(left)) left++;
  let right = 0;
  while (right < Math.min(before.length, value.length) - left &&
    before.charAt(before.length - right - 1) === value.charAt(value.length - right - 1)) right++;
  let inserted = value.slice(left, value.length - right);
  let offset = 0;
  for (const run of runs) {
    const from = Math.max(0, left - offset);
    const to = Math.min(run.text.length, before.length - right - offset);
    offset += run.text.length;
    if (from > to || (from === to && before.length - right !== left)) continue;
    run.spellings = run.spellings.filter(part => {
      if (part.index + part.length <= from) return true;
      if (part.index < to) return false;
      part.index += inserted.length - (to - from);
      return true;
    });
    // The editor accepts literal text. Escape only newly inserted punctuation,
    // leaving existing source spellings and inline code alone.
    if (!run.ticks) {
      for (const match of inserted.matchAll(/[\\[\]*_`~&<>]/g)) {
        run.spellings.push({ index: from + match.index!, length: 1, raw: '\\' + match[0] });
      }
      run.spellings.sort((a, b) => a.index - b.index);
    }
    run.text = run.text.slice(0, from) + inserted + run.text.slice(to);
    inserted = '';
  }
}

export function createInlineEdit(source: string, region: EditRegion): (value: string) => string {
  const { start, end } = region;
  const initialRuns = () => region.runs.map(run => ({
    ...run, original: run.text,
    spellings: run.ticks || region.code ? [] : sourceSpellings(source.slice(run.start, run.end), run.text),
  }));
  let runs = initialRuns();
  const before = runs.map(run => run.text).join('');
  const newline = source.includes('\r\n') ? '\r\n' : '\n';
  const linePrefix = source.slice(source.lastIndexOf('\n', start - 1) + 1, start);
  // Continue quoted lines and indentation inside lists without repeating bullets.
  const indent = linePrefix.replace(/\[[ xX]\][ \t]+$/, '')
    .replace(/(?:[-+*]|\d{1,9}[.)])[ \t]+$/, marker => ' '.repeat(marker.length));
  const continuation = /^[ >\t]*$/.test(indent) ? indent : '';
  const needsSpace = start === end && /(?:\[[ xX]\]|#{1,6})$/.test(linePrefix);
  const replace = (body: string) => source.slice(0, start) + (needsSpace && body ? ' ' : '') + body + source.slice(end);
  const cellText = (text: string) => text.replace(/\|/g, '\\|').replace(/\n/g, ' ');
  const encode = (text: string) => {
    // Literal tags pasted into a paragraph would otherwise vanish on reparse.
    const plain = text.replace(/<(?=[a-z!/?])/gi, '&lt;');
    return region.cell ? cellText(plain) : plain.split('\n').join(newline + continuation);
  };
  return (value: string) => {
    if (region.code) {
      if (value === before) return source;
      return replace(codeSource(source.slice(start, end), value, continuation, newline));
    }
    if (value === before) {
      runs = initialRuns();
      return source;
    }
    updateRuns(runs, value);
    let result = '';
    let cursor = start;
    for (const [index, run] of runs.entries()) {
      if (run.start < cursor) continue;
      if (run.text === run.original) continue;
      if (!run.text) {
        const wrapper = run.wrappers?.find(({ count }) =>
          runs.slice(index, index + count).every(part => !part.text));
        result += source.slice(cursor, wrapper?.start ?? run.start);
        cursor = wrapper?.end ?? run.end;
        continue;
      }
      if (run.ticks) {
        const text = region.cell ? cellText(run.text) : run.text;
        // A literal backtick in inline code requires a longer delimiter.
        let length = run.ticks;
        for (const match of text.matchAll(/`+/g)) length = Math.max(length, match[0].length + 1);
        const delimiter = '`'.repeat(length);
        const pad = text.startsWith('`') || text.endsWith('`') ? ' ' : '';
        result += source.slice(cursor, run.start - run.ticks) + delimiter + pad + text + pad + delimiter;
        cursor = run.end + run.ticks;
        continue;
      }
      let encoded = '';
      let from = 0;
      for (const part of run.spellings) {
        encoded += encode(run.text.slice(from, part.index)) + part.raw;
        from = part.index + part.length;
      }
      encoded += encode(run.text.slice(from));
      // Markdown emphasis delimiters must touch a non-whitespace character.
      const open = run.emphasisStart ?? run.start;
      const close = run.emphasisEnd ?? run.end;
      const leading = encoded.slice(0, encoded.length - encoded.trimStart().length);
      const trailing = encoded.slice(encoded.trimEnd().length);
      result += source.slice(cursor, open);
      if (!encoded.trim() && run.emphasisStart != null && run.emphasisEnd != null) {
        result += encoded;
      } else {
        if (open < run.start) {
          result += leading + source.slice(open, run.start);
          encoded = encoded.trimStart();
        }
        result += close > run.end
          ? encoded.trimEnd() + source.slice(run.end, close) + trailing
          : encoded;
      }
      cursor = close;
    }
    return replace(result + source.slice(cursor, end));
  };
}
