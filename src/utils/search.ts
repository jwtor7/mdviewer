export const MAX_SEARCH_HIGHLIGHTS = 500;

// Escape every regular expression metacharacter. Unicode simple folding keeps
// indices in the original string even when lowercasing would change its length.
function literal(term: string, caseSensitive: boolean) {
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // eslint-disable-next-line security/detect-non-literal-regexp -- Only a fully escaped literal can enter the pattern.
  return new RegExp(escaped, caseSensitive ? 'gu' : 'giu');
}

export function createMatcher(term: string, caseSensitive: boolean) {
  const pattern = term ? literal(term, caseSensitive) : null;
  return (text: string, limit = Infinity): number[] => {
    const offsets: number[] = [];
    if (pattern && limit > 0) {
      for (const match of text.matchAll(pattern)) {
        offsets.push(match.index!);
        if (offsets.length === limit) break;
      }
    }
    return offsets;
  };
}

export function replaceAllMatches(text: string, term: string, caseSensitive: boolean, replacement: string) {
  return term ? text.replace(literal(term, caseSensitive), () => replacement) : text;
}
