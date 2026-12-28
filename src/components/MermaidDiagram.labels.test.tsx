import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { render, waitFor } from '@testing-library/react';
import MermaidDiagram from './MermaidDiagram';

// Uses the real mermaid and DOMPurify (MermaidDiagram.test.tsx mocks mermaid): the 5.7.19 blank-label bug came from
// how the two interact, so mocking either one would hide it.

const DIAGRAMS: [name: string, chart: string, labels: string[]][] = [
  ['flowchart', 'graph TD\n  A[Start] -->|yes| B[Finish]', ['Start', 'Finish', 'yes']],
  ['subgraph', 'flowchart LR\n  subgraph Group\n    C(Alpha) --> D{Beta}\n  end', ['Group', 'Alpha', 'Beta']],
  ['sequence', 'sequenceDiagram\n  Alice->>Bob: Hello', ['Alice', 'Bob', 'Hello']],
  ['class', 'classDiagram\n  class Animal\n  Animal : +name\n  Animal <|-- Duck', ['Animal', 'name', 'Duck']],
  ['state', 'stateDiagram-v2\n  [*] --> Idle\n  Idle --> Busy : go', ['Idle', 'Busy', 'go']],
  ['entity-relationship', 'erDiagram\n  CUSTOMER ||--o{ ORDER : places', ['CUSTOMER', 'ORDER', 'places']],
];

// jsdom has no SVG layout engine; mermaid only needs plausible sizes.
const layoutStubs = {
  getBBox: () => ({ x: 0, y: 0, width: 80, height: 20 }),
  getComputedTextLength: () => 80,
};
const proto = SVGElement.prototype as unknown as Record<string, unknown>;
const originals = new Map<string, PropertyDescriptor | undefined>();

beforeAll(() => {
  for (const [name, value] of Object.entries(layoutStubs)) {
    originals.set(name, Object.getOwnPropertyDescriptor(proto, name));
    Object.defineProperty(proto, name, { configurable: true, writable: true, value });
  }
});

afterAll(() => {
  for (const [name, descriptor] of originals) {
    if (descriptor) Object.defineProperty(proto, name, descriptor);
    else Reflect.deleteProperty(proto, name);
  }
});

describe('MermaidDiagram labels', () => {
  it.each(DIAGRAMS)('%s diagram shows its text', async (_name, chart, labels) => {
    const { container } = render(<MermaidDiagram chart={chart} theme="light" />);

    await waitFor(() => {
      expect(container.querySelector('.mermaid-diagram-container svg, .mermaid-diagram-error')).not.toBeNull();
    }, { timeout: 10000 });

    expect(container.querySelector('.mermaid-diagram-error')?.textContent).toBeUndefined();
    const text = [...container.querySelectorAll('.mermaid-diagram-container svg text')]
      .map((el) => el.textContent)
      .join(' ');
    for (const label of labels) expect(text).toContain(label);
  }, 15000);
});
