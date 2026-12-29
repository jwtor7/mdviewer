import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import { mockElectronAPI } from './test/setup';
import { CreateWindowForTabDataSchema } from './types/ipc-schemas';
import type { IPCResult, SaveFileResult } from './types/electron';

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
}

function type(text: string) {
  fireEvent.change(screen.getByRole('textbox'), { target: { value: text } });
}

function newDraft() {
  fireEvent.click(screen.getByRole('button', { name: /New document/ }));
  type('draft');
  return screen.getByRole('tab', { name: 'Untitled (unsaved changes)' });
}

function tearOff(tab: HTMLElement) {
  const event = new Event('dragend', { bubbles: true });
  Object.defineProperty(event, 'clientX', { value: -1 });
  fireEvent(tab, event);
}

describe('Unsaved tabs', () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it('keeps later edits open when a close-triggered save finishes', async () => {
    const write = deferred<IPCResult<SaveFileResult>>();
    vi.mocked(window.electronAPI.showUnsavedDialog).mockResolvedValueOnce({ success: true, data: { response: 'save' } });
    vi.mocked(window.electronAPI.saveFile).mockReturnValueOnce(write.promise);
    render(<App />);
    newDraft();
    fireEvent.click(screen.getByRole('button', { name: 'Close Untitled' }));
    await waitFor(() => expect(mockElectronAPI.saveFile).toHaveBeenCalledWith(expect.objectContaining({ content: 'draft' })));
    type('later edit');
    await act(async () => write.resolve({ success: true, data: { kind: 'saved', filePath: '/tmp/note.md', binding: { token: crypto.randomUUID(), revision: 'a'.repeat(64) } } }));
    expect(screen.getByRole('tab', { name: 'note.md (unsaved changes)' })).toBeInTheDocument();
    expect(screen.getByRole('textbox')).toHaveValue('later edit');
    type('draft');
    expect(screen.getByRole('tab', { name: 'note.md' })).not.toHaveClass('dirty');
  });

  it('closes a tab after saving an unchanged revision', async () => {
    vi.mocked(window.electronAPI.showUnsavedDialog).mockResolvedValueOnce({ success: true, data: { response: 'save' } });
    render(<App />);
    const tab = newDraft();
    fireEvent.click(screen.getByRole('button', { name: 'Close Untitled' }));
    await waitFor(() => expect(tab).not.toBeInTheDocument());
    expect(mockElectronAPI.saveFile).toHaveBeenCalledTimes(1);
  });

  it.each([false, true])('preserves the saved baseline on receipt (busy window %s)', busy => {
    render(<App />);
    if (busy) newDraft();
    const calls = vi.mocked(window.electronAPI.onFileOpen).mock.calls;
    const [receive] = calls[calls.length - 1];
    act(() => receive({ name: 'note.md', filePath: '/tmp/note.md', content: 'draft',
      transfer: { dirty: true, lastSavedContent: 'disk' } }));
    expect(mockElectronAPI.acknowledgeTab).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('tab', { name: 'note.md (unsaved changes)' })).toBeInTheDocument();
    expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(false);
    fireEvent.click(screen.getByRole('tab', { name: /Raw/ }));
    expect(screen.getByRole('textbox')).toHaveValue('draft');
    type('disk');
    expect(screen.getByRole('tab', { name: 'note.md' })).not.toHaveClass('dirty');
    if (busy) expect(screen.getByRole('tab', { name: /Untitled/ })).toHaveClass('dirty');
  });

  it.each(['received', 'failed', 'edited'])('handles a pending tab transfer when %s', async outcome => {
    const transfer = deferred<IPCResult<void>>();
    const send = vi.mocked(window.electronAPI.createWindowForTab);
    send.mockReturnValueOnce(transfer.promise);
    render(<App />);
    const tab = newDraft();
    tearOff(tab);
    expect(CreateWindowForTabDataSchema.parse(send.mock.calls[0][0])).toEqual({
      name: 'Untitled', content: 'draft', filePath: null, dirty: true, lastSavedContent: '',
    });
    expect(tab).toBeInTheDocument();
    if (outcome === 'edited') type('later edit');
    await act(async () => transfer.resolve(outcome === 'failed'
      ? { success: false, error: 'Transfer failed' } : { success: true, data: undefined }));
    if (outcome === 'received') expect(tab).not.toBeInTheDocument();
    else expect(screen.getByRole('textbox')).toHaveValue(outcome === 'edited' ? 'later edit' : 'draft');
  });
});
