import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import App from '../App';
import OutlinePanel from './OutlinePanel';

describe('Document outline', () => {
  it('keeps a bounded list and moves keyboard focus across distant rows', () => {
    const headings = Array.from({ length: 150000 }, (_, i) => ({
      id: String(i), text: 'Heading ' + i, level: 2 as const, offset: i * 10, line: i,
    }));
    const select = vi.fn();
    render(<OutlinePanel headings={headings} onSelectHeading={select} onClose={vi.fn()} />);
    const list = screen.getByRole('navigation', { name: 'Headings' });
    expect(within(list).getAllByRole('button').length).toBeLessThan(50);
    const first = screen.getByTitle('Heading 0');
    fireEvent.keyDown(first, { key: 'End' });
    const last = screen.getByTitle('Heading 149999');
    expect(last).toHaveFocus();
    fireEvent.click(last);
    expect(select).toHaveBeenCalledWith(headings[149999]);
    fireEvent.keyDown(last, { key: 'ArrowUp' });
    expect(screen.getByTitle('Heading 149998')).toHaveFocus();
    fireEvent.keyDown(screen.getByTitle('Heading 149998'), { key: 'Home' });
    expect(screen.getByTitle('Heading 0')).toHaveFocus();
  });

  it('uses the rendered block and normalized source offsets and disables Text navigation', () => {
    render(<App />);
    const content = '   # Same\r\n\r\n> ## Same\r\n\r\nOther\r\n====';
    const open = vi.mocked(window.electronAPI.onFileOpen).mock.lastCall![0];
    act(() => open({ name: 'test.md', content, filePath: '/tmp/test.md' }));
    const toggle = screen.getByLabelText('Toggle document outline');
    fireEvent.click(toggle);
    const jump = () => fireEvent.click(screen.getAllByTitle('Same')[1]);
    const target = screen.getByRole('heading', { level: 2 });
    target.scrollIntoView = vi.fn();
    jump();
    expect(target.scrollIntoView).toHaveBeenCalledOnce();
    for (const name of ['Raw', 'Split']) {
      fireEvent.click(screen.getByRole('tab', { name }));
      jump();
      const editor = screen.getByLabelText('Markdown source code editor') as HTMLTextAreaElement;
      expect(editor.selectionStart).toBe(editor.value.indexOf('## Same'));
    }
    fireEvent.click(screen.getByRole('tab', { name: 'Text' }));
    expect(toggle).toBeDisabled();
    fireEvent.keyDown(window, { key: 'O', metaKey: true, shiftKey: true });
    expect(screen.queryByRole('navigation', { name: 'Headings' })).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: 'Raw' }));
    expect(screen.getByRole('navigation', { name: 'Headings' })).toBeInTheDocument();
  });
});
