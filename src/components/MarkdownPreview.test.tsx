import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import MarkdownPreview from './MarkdownPreview';

const CONTENT = '# Title\n\nFirst paragraph here.\n\nSecond paragraph here.\n';

describe('MarkdownPreview reading anchor', () => {
  it('reports the clicked block source offset via onBlockAnchor', async () => {
    const onBlockAnchor = vi.fn();
    render(
      <MarkdownPreview
        content={CONTENT}
        onContentChange={vi.fn()}
        onBlockAnchor={onBlockAnchor}
      />
    );

    const second = await screen.findByText('Second paragraph here.');
    fireEvent.click(second);

    expect(onBlockAnchor).toHaveBeenCalledWith(CONTENT.indexOf('Second paragraph here.'));
  });

  it('does not report clicks outside source-positioned blocks', async () => {
    const onBlockAnchor = vi.fn();
    const { container } = render(
      <MarkdownPreview
        content={CONTENT}
        onContentChange={vi.fn()}
        onBlockAnchor={onBlockAnchor}
      />
    );

    await screen.findByText('First paragraph here.');
    // Click the preview container itself (whitespace, no enclosing block).
    fireEvent.click(container.querySelector('.markdown-preview') as HTMLElement);

    expect(onBlockAnchor).not.toHaveBeenCalled();
  });

  it('renders without onBlockAnchor (prop optional)', async () => {
    render(<MarkdownPreview content={CONTENT} onContentChange={vi.fn()} />);
    const first = await screen.findByText('First paragraph here.');
    fireEvent.click(first); // must not throw
    expect(first).toBeInTheDocument();
  });
});

describe('Inline editing', () => {
  function Editor({ initial, speaking = false }: { initial: string; speaking?: boolean }) {
    const [content, setContent] = React.useState(initial);
    return <>
      <MarkdownPreview content={content} onContentChange={setContent}
        speakingOffsetStart={speaking ? 0 : null} speakingOffsetEnd={speaking ? 14 : null} />
      <output>{content}</output>
    </>;
  }

  it('keeps the original edit offsets when narration advances between keystrokes', () => {
    const initial = 'One paragraph.\n\nSecond paragraph.';
    const view = render(<Editor initial={initial} />);
    const field = screen.getAllByRole('textbox')[0];
    fireEvent.focus(field);
    field.textContent = 'One changed paragraph.';
    fireEvent.input(field);
    view.rerender(<Editor initial={initial} speaking />);
    expect(field.textContent).toBe('One changed paragraph.');
    field.textContent = 'One changed paragraph again.';
    fireEvent.input(field);
    expect(screen.getByRole('status').textContent).toBe('One changed paragraph again.\n\nSecond paragraph.');
  });

  it.each([
    ['**bold**', 'bold ', '**bold** ', 'strong', 'bold'],
    ['*emphasis*', ' emphasis', ' *emphasis*', 'em', 'emphasis'],
    ['[a link](https://example.org)', 'a ]link', '[a \\]link](https://example.org)', 'a', 'a ]link'],
    ['Text', 'Text &copy; *literal*', 'Text \\&copy; \\*literal\\*', 'p', 'Text &copy; *literal*'],
    ['A &amp; B', 'A & B [x]', 'A &amp; B \\[x\\]', 'p', 'A & B [x]'],
  ])('round-trips edits to %s through the Markdown renderer', (initial, text, source, selector, visible) => {
    const { container } = render(<Editor initial={initial} />);
    const field = screen.getByRole('textbox');
    fireEvent.focus(field);
    field.textContent = text;
    fireEvent.input(field);
    fireEvent.blur(field);
    expect(screen.getByRole('status').textContent).toBe(source);
    expect(container.querySelector(selector)?.textContent).toBe(visible);
    if (selector === 'a') expect(container.querySelector('a')).toHaveAttribute('href', 'https://example.org');
  });
});

it('rejects oversized clipboard images before path lookup, FileReader or image IPC', () => {
  const api = window.electronAPI;
  vi.clearAllMocks();
  const read = vi.spyOn(FileReader.prototype, 'readAsDataURL');
  const alert = vi.spyOn(window, 'alert').mockImplementation(() => {});
  try {
    const { container } = render(<MarkdownPreview content="note" filePath="/tmp/note.md" onContentChange={vi.fn()} />);
    const file = new File(['x'], 'large.png', { type: 'image/png' });
    Object.defineProperty(file, 'size', { value: 10 * 1024 * 1024 + 1 });
    fireEvent.paste(container.querySelector('.markdown-preview')!, { clipboardData: { files: [file] } });
    expect(alert).toHaveBeenCalledWith(expect.stringContaining('Image too large'));
    expect(api.getPathForFile).not.toHaveBeenCalled();
    expect(read).not.toHaveBeenCalled();
    expect(api.copyImageToDocument).not.toHaveBeenCalled();
    expect(api.saveImageFromData).not.toHaveBeenCalled();
  } finally {
    alert.mockRestore();
    read.mockRestore();
  }
});
