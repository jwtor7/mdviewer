import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import type { Nodes, PhrasingContent } from 'mdast';

export interface OutlineHeading {
  id: string;
  level: 1 | 2 | 3 | 4 | 5 | 6;
  text: string;
  line: number;
  /** Original Markdown offset, before textarea newline normalization. */
  offset: number;
}

const parser = unified().use(remarkParse).use(remarkGfm);

function label(node: PhrasingContent): string {
  if ('children' in node) return node.children.map(label).join('');
  if ('alt' in node) return node.alt ?? '';
  if ('value' in node) return node.value;
  return node.type === 'break' ? ' ' : '';
}

// Use the same syntax and source locations as ReactMarkdown, including headings
// inside lists and blockquotes. Never interpret the label as markup.
export function extractOutlineHeadings(markdown: string): OutlineHeading[] {
  if (!markdown) return [];
  const headings: OutlineHeading[] = [];
  const visit = (node: Nodes): void => {
    if (node.type === 'heading') {
      const start = node.position?.start;
      if (start?.offset === undefined) return;
      const text = node.children.map(label).join('').replace(/[\r\n]+/g, ' ').trim();
      headings.push({
        id: `heading-${start.offset}`,
        level: node.depth,
        text: text || 'Untitled heading',
        line: start.line - 1,
        offset: start.offset,
      });
    } else if ('children' in node) {
      node.children.forEach(visit);
    }
  };
  visit(parser.parse(markdown));
  return headings;
}
