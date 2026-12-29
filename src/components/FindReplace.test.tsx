import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import FindReplace from './FindReplace';
import App from '../App';
import { createMatcher, replaceAllMatches } from '../utils/search';

describe('FindReplace', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('counts non-overlapping matches for repeated patterns', () => {
    const onHighlightedContentChange = vi.fn();
    render(
      <FindReplace
        content="aaaa"
        onClose={vi.fn()}
        onReplace={vi.fn()}
        textareaRef={{ current: null }}
        onHighlightedContentChange={onHighlightedContentChange}
        viewMode="raw"
      />
    );

    const input = screen.getByLabelText('Find text');
    fireEvent.change(input, { target: { value: 'aa' } });

    act(() => {
      vi.advanceTimersByTime(200);
    });

    expect(screen.getByText('1 of 2')).toBeInTheDocument();
  });

  it('clears rendered highlights when search input is emptied', () => {
    const onRenderedHighlight = vi.fn();
    render(
      <FindReplace
        content="# Hello world"
        onClose={vi.fn()}
        onReplace={vi.fn()}
        textareaRef={{ current: null }}
        onHighlightedContentChange={vi.fn()}
        viewMode="rendered"
        onRenderedHighlight={onRenderedHighlight}
      />
    );

    const input = screen.getByLabelText('Find text');
    fireEvent.change(input, { target: { value: 'Hello' } });
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(onRenderedHighlight).toHaveBeenLastCalledWith('Hello', false, 0);

    fireEvent.change(input, { target: { value: '' } });
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(onRenderedHighlight).toHaveBeenLastCalledWith('', false, -1);
  });
});

describe('Search across representations', () => {
  it('keeps original Unicode offsets and treats punctuation and replacement strings literally', () => {
    expect(createMatcher('aa', false)('İAAaa')).toEqual([1, 3]);
    expect(createMatcher('[.*]', false)('use [.*]')).toEqual([4]);
    expect(createMatcher('🙂', true)('🙂🙂')).toEqual([0, 2]);
    expect(replaceAllMatches('aaaa\r\nAA', 'aa', false, '$&')).toBe('$&$&\r\n$&');
  });

  it('counts displayed matches, updates Split, and clears highlights when the query is cleared', async () => {
    const { container } = render(<App />);
    const open = vi.mocked(window.electronAPI.onFileOpen).mock.lastCall![0];
    act(() => open({ name: 'find.md', filePath: '/tmp/find.md', content: 'aaaa [link](aa) `aa` bb' }));
    fireEvent.click(screen.getByLabelText('Open find panel'));
    const input = screen.getByLabelText('Find text');
    const search = (value: string) => fireEvent.change(input, { target: { value } });
    search('aa');
    expect(await screen.findByText('1 of 2')).toBeInTheDocument();
    const mode = (name: string) => fireEvent.click(screen.getByRole('tab', { name }));
    mode('Split');
    expect(screen.getByText('1 of 4')).toBeInTheDocument();
    expect(container.querySelectorAll('.markdown-preview mark')).toHaveLength(2);
    search('bb');
    expect(await screen.findByText('1 of 1')).toBeInTheDocument();
    expect(container.querySelector('.markdown-preview mark')).toHaveTextContent('bb');
    search('');
    expect(await screen.findByText('No matches')).toBeInTheDocument();
    expect(container.querySelectorAll('mark')).toHaveLength(0);
    mode('Text');
    const text = container.querySelector('.text-preview-content')!;
    const original = text.textContent;
    search('aa');
    await screen.findByText(/^1 of /);
    expect(text.textContent).toBe(original);
    expect(text.textContent).toContain('aaaa');
    expect(screen.getByText('1 of ' + text.querySelectorAll('mark').length)).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Close find and replace'));
    expect(container.querySelectorAll('mark')).toHaveLength(0);
  });

  it('preserves CRLF across replace and undo and never replaces a previous query while typing', async () => {
    render(<App />);
    const open = vi.mocked(window.electronAPI.onFileOpen).mock.lastCall![0];
    const content = 'aaaa\r\nAA';
    act(() => open({ name: 'replace.md', filePath: '/tmp/replace.md', content }));
    fireEvent.click(screen.getByRole('tab', { name: 'Raw' }));
    fireEvent.click(screen.getByLabelText('Open find panel'));
    const find = screen.getByLabelText('Find text');
    fireEvent.change(find, { target: { value: 'aa' } });
    await screen.findByText('1 of 3');
    const replace = screen.getByLabelText('Replace all matches');
    fireEvent.change(find, { target: { value: 'a' } });
    expect(replace).toBeDisabled();
    fireEvent.change(find, { target: { value: 'aa' } });
    fireEvent.change(screen.getByLabelText('Replace text'), { target: { value: '$&' } });
    fireEvent.click(replace);
    const api = window.electronAPI;
    vi.mocked(api.saveFile).mockResolvedValueOnce({ success: false, error: 'Cancelled' });
    await act(async () => { vi.mocked(api.onFileSave).mock.lastCall![0](); });
    expect(api.saveFile).toHaveBeenCalledWith(expect.objectContaining({ content: '$&$&\r\n$&' }));
    const editor = screen.getByLabelText('Markdown source code editor');
    editor.focus();
    fireEvent.keyDown(editor, { metaKey: true, key: 'z' });
    expect(editor).toHaveValue('aaaa\nAA');
  });
});
