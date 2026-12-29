import { describe, it, expect } from 'vitest';
import { extractOutlineHeadings } from './outlineExtraction';

describe('extractOutlineHeadings', () => {
  it('returns an empty array for empty or heading-less markdown', () => {
    expect(extractOutlineHeadings('')).toEqual([]);
    expect(extractOutlineHeadings('Just a paragraph.\nAnother line.')).toEqual([]);
  });

  it('extracts H1-H6 headings with accurate line numbers and offsets', () => {
    const md = [
      '# Title',
      'Intro paragraph',
      '## Section One',
      '### Subsection',
      '###### Deepest',
    ].join('\n');

    const headings = extractOutlineHeadings(md);
    expect(headings).toHaveLength(4);
    expect(headings.map(h => ({ level: h.level, text: h.text, line: h.line }))).toEqual([
      { level: 1, text: 'Title', line: 0 },
      { level: 2, text: 'Section One', line: 2 },
      { level: 3, text: 'Subsection', line: 3 },
      { level: 6, text: 'Deepest', line: 4 },
    ]);

    for (const h of headings) {
      expect(md.slice(h.offset, h.offset + h.level)).toBe('#'.repeat(h.level));
    }
  });

  it('ignores headings inside fenced code blocks (backticks and tildes)', () => {
    const md = [
      '# Real Heading',
      '```bash',
      '# This is a bash comment',
      '## Not a heading',
      '```',
      '~~~markdown',
      '# Also inside tilde fence',
      '~~~',
      '## After Fences',
    ].join('\n');

    const headings = extractOutlineHeadings(md);
    expect(headings.map(h => h.text)).toEqual(['Real Heading', 'After Fences']);
  });

  it('matches the renderer for CRLF, indents, setext, quotes, repeats, and literal underscores', () => {
    const source = '   # snake_case_id\r\n\r\nSame\r\n----\r\n\r\n> # Same\r\n\r\n\t# code\r\n\r\n- ## ![icon](a.png) text';
    const entries = extractOutlineHeadings(source);
    expect(entries.map(({ text, level, line, offset }) => [text, level, line, offset])).toEqual([
      ['snake_case_id', 1, 0, 3],
      ['Same', 2, 2, source.indexOf('Same')],
      ['Same', 1, 5, source.indexOf('# Same')],
      ['icon text', 2, 9, source.indexOf('## !')],
    ]);
    expect(new Set(entries.map(h => h.id)).size).toBe(entries.length);
  });

  it('cleans inline markdown formatting and closing hashes from heading text', () => {
    const md = [
      '# **Bold** and *italic* `code` ##',
      '## See [Docs](https://example.com) and ~~old~~',
    ].join('\n');

    const headings = extractOutlineHeadings(md);
    expect(headings.map(h => h.text)).toEqual([
      'Bold and italic code',
      'See Docs and old',
    ]);
  });
});
