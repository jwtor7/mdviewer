import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import type { FileOpenData, IPCResult, SaveFileResult } from './types/electron';

// Hold back a real App snapshot so a stale preview can be exercised deterministically.
const lag = vi.hoisted(() => ({ hold: false }));
vi.mock('react', async importOriginal => {
  const react = await importOriginal<typeof import('react')>();
  return {
    ...react,
    useDeferredValue<T>(value: T) {
      const latest = react.useRef(value);
      if (!lag.hold) latest.current = value;
      return latest.current;
    },
  };
});

const api = window.electronAPI;
const binding = () => ({ token: crypto.randomUUID(), revision: 'a'.repeat(64) });
function open(name: string, content: string) {
  const doc = { name, filePath: '/tmp/' + name, content, binding: binding() };
  const handler = vi.mocked(api.onFileOpen).mock.lastCall![0];
  act(() => handler(doc));
  return doc;
}

function invoke(register: (callback: () => void) => () => void) {
  act(() => vi.mocked(register).mock.lastCall![0]());
}

function edit(value: string) {
  fireEvent.change(screen.getByLabelText('Markdown source code editor'), { target: { value } });
}

function pendingSave() {
  let finish!: (value: IPCResult<SaveFileResult>) => void;
  vi.mocked(api.saveFile).mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  return async (data: SaveFileResult) => act(async () => finish({ success: true, data }));
}

describe('Save and document ownership', () => {
  beforeEach(() => { vi.clearAllMocks(); lag.hold = false; });

  it('queues a second Save As with the new path and revision after switching to a copy', async () => {
    render(<App />);
    const old = open('old.md', 'before');
    fireEvent.click(screen.getByRole('tab', { name: 'Raw' }));
    edit('first');
    const first = pendingSave();
    const second = pendingSave();
    invoke(api.onFileSave);
    edit('second');
    invoke(api.onFileSave);
    expect(api.saveFile).toHaveBeenCalledTimes(1);
    expect(api.saveFile).toHaveBeenCalledWith({
      filename: old.name, filePath: old.filePath, binding: old.binding, content: 'first',
    });
    const copy = { filePath: '/tmp/new.md', binding: binding() };
    await first({ kind: 'saved', ...copy });
    expect(api.setDocumentActive).toHaveBeenCalledWith(old.binding.token, false);
    expect(api.setDocumentActive).toHaveBeenCalledWith(copy.binding.token, true);
    expect(api.saveFile).toHaveBeenLastCalledWith({ ...copy, filename: 'new.md', content: 'second' });
    expect(screen.getByRole('tab', { name: /new.md .*unsaved/ })).toBeInTheDocument();
    await second({ kind: 'saved', ...copy });
    expect(screen.getByRole('tab', { name: 'new.md' })).toBeInTheDocument();
    expect(api.unwatchFile).toHaveBeenCalledWith(old.filePath);
    expect(api.watchFile).toHaveBeenCalledWith(copy.filePath);
  });

  it('uses the newly saved baseline when the toolbar and menu both request Save As', async () => {
    render(<App />);
    const doc = open('note.md', 'saved');
    fireEvent.click(screen.getByRole('tab', { name: 'Raw' }));
    edit('one');
    const first = pendingSave();
    const next = pendingSave();
    fireEvent.click(screen.getByRole('button', { name: 'Save document as…' }));
    edit('two');
    invoke(api.onFileSave);
    expect(api.saveFile).toHaveBeenCalledOnce();
    const saved = { ...doc.binding, revision: 'c'.repeat(64) };
    await first({ kind: 'saved', filePath: doc.filePath, binding: saved });
    expect(api.saveFile).toHaveBeenLastCalledWith({ filename: doc.name, filePath: doc.filePath, binding: saved, content: 'two' });
    await next({ kind: 'saved', filePath: '/tmp/copy.md', binding: binding() });
    expect(screen.getByRole('tab', { name: 'copy.md' })).toBeInTheDocument();
  });

  it('keeps a bound draft open when Save As is canceled from the toolbar, tab close or quit', async () => {
    render(<App />);
    open('other.md', 'other');
    const doc = open('original.md', 'saved');
    fireEvent.click(screen.getByRole('tab', { name: 'Raw' }));
    edit('keep this draft');
    const canceled = { success: false, error: 'Cancelled' } as const;
    vi.mocked(api.saveFile).mockResolvedValueOnce(canceled).mockResolvedValueOnce(canceled).mockResolvedValueOnce(canceled);
    vi.mocked(api.showUnsavedDialog).mockResolvedValueOnce({ success: true, data: { response: 'save' } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Save document as…' })); });
    await act(async () => { fireEvent.click(screen.getByLabelText('Close original.md')); });
    await act(async () => expect(vi.mocked(api.onSaveAllAndQuit).mock.lastCall![0]()).resolves.toBe(false));
    expect(api.saveFile).toHaveBeenCalledTimes(3);
    for (const [request] of vi.mocked(api.saveFile).mock.calls) {
      expect(request).toEqual({
        content: 'keep this draft', filename: doc.name, filePath: doc.filePath, binding: doc.binding,
      });
    }
    expect(screen.getByRole('tab', { name: /original.md .*unsaved/ })).toBeInTheDocument();
    expect(screen.getByRole('textbox')).toHaveValue('keep this draft');
    expect(api.setDocumentActive).not.toHaveBeenCalledWith(doc.binding.token, false);
  });

  it('stops Save All at the first canceled destination and leaves the remaining drafts open', async () => {
    render(<App />);
    open('one.md', 'one');
    fireEvent.click(screen.getByRole('tab', { name: 'Raw' }));
    edit('one edited');
    open('two.md', 'two');
    edit('two edited');
    open('three.md', 'three');
    edit('three edited');
    vi.mocked(api.saveFile)
      .mockResolvedValueOnce({ success: true, data: { kind: 'saved', filePath: '/tmp/copy.md', binding: binding() } })
      .mockResolvedValueOnce({ success: false, error: 'Cancelled' });
    await act(async () => expect(vi.mocked(api.onSaveAllAndQuit).mock.lastCall![0]()).resolves.toBe(false));
    expect(vi.mocked(api.saveFile).mock.calls.map(([request]) => request.filename)).toEqual(['one.md', 'two.md']);
    expect(vi.mocked(api.onRequestUnsavedDocs).mock.lastCall![0]()).toEqual(['two.md', 'three.md']);
    expect(screen.getByRole('tab', { name: 'copy.md' })).toBeInTheDocument();
  });

  it('vetoes Save All when a different document gains edits while saving', async () => {
    render(<App />);
    const doc = open('one.md', 'one');
    fireEvent.click(screen.getByRole('tab', { name: 'Raw' }));
    edit('one edited');
    const finish = pendingSave();
    let saving!: Promise<boolean>;
    act(() => { saving = vi.mocked(api.onSaveAllAndQuit).mock.lastCall![0](); });
    open('two.md', 'two');
    edit('two edited');
    await finish({ kind: 'saved', filePath: doc.filePath, binding: doc.binding });
    await expect(saving).resolves.toBe(false);
    expect(vi.mocked(api.onRequestUnsavedDocs).mock.lastCall![0]()).toEqual(['two.md']);
  });

  it('handles each native menu save once even if its keydown also reaches the renderer', async () => {
    render(<App />);
    open('single.md', 'base');
    const finish = pendingSave();
    fireEvent.keyDown(window, { key: 's', metaKey: true });
    fireEvent.keyDown(window, { key: 'S', shiftKey: true, metaKey: true });
    expect(api.saveFile).not.toHaveBeenCalled();
    invoke(api.onFileSave);
    await finish({ kind: 'saved', filePath: '/tmp/copy.md', binding: binding() });
    expect(api.saveFile).toHaveBeenCalledOnce();
  });

  it('retains dirty content after export, after cancelled Save All and after an obsolete reload', async () => {
    render(<App />);
    const doc = open('draft.md', 'saved');
    fireEvent.click(screen.getByRole('tab', { name: 'Raw' }));
    edit('draft');
    const finish = pendingSave();
    invoke(api.onFileSave);
    await finish({ kind: 'exported', filePath: '/tmp/draft.txt', format: 'txt' });
    expect(screen.getByRole('tab', { name: /draft.md .*unsaved/ })).toBeInTheDocument();
    vi.mocked(api.saveFile).mockResolvedValueOnce({ success: false, error: 'Cancelled' });
    await act(async () => expect(vi.mocked(api.onSaveAllAndQuit).mock.lastCall![0]()).resolves.toBe(false));
    const reload = pendingSave();
    invoke(api.onFileSave);
    edit('newer edit');
    await reload({ ...doc, kind: 'reloaded', content: 'disk' });
    expect(screen.getByRole('textbox')).toHaveValue('newer edit');
    expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(false);
  });

  it('takes a clean watch revision, skips dirty reads, and retires the token when closed', async () => {
    render(<App />);
    const doc = open('watched.md', 'base');
    const notify = vi.mocked(api.onFileChanged).mock.lastCall![0];
    const revision = 'b'.repeat(64);
    vi.mocked(api.readFile).mockResolvedValueOnce({ success: true, data: { content: 'disk', revision } });
    await act(async () => notify({ filePath: doc.filePath }));
    fireEvent.click(screen.getByRole('tab', { name: 'Raw' }));
    expect(screen.getByRole('textbox')).toHaveValue('disk');
    edit('dirty');
    await act(async () => notify({ filePath: doc.filePath }));
    expect(api.readFile).toHaveBeenCalledTimes(1);
    const finish = pendingSave();
    invoke(api.onFileSave);
    expect(api.saveFile).toHaveBeenCalledWith(expect.objectContaining({ binding: { ...doc.binding, revision } }));
    await finish({ kind: 'saved', filePath: doc.filePath, binding: doc.binding });
    open('other.md', 'second');
    fireEvent.click(screen.getByLabelText('Close watched.md'));
    expect(api.setDocumentActive).toHaveBeenCalledWith(doc.binding.token, false);
  });

  it('does not activate a declined reopen or silently refresh its baseline', () => {
    render(<App />);
    const doc = open('work.md', 'base');
    fireEvent.click(screen.getByRole('tab', { name: 'Raw' }));
    edit('local');
    const declined = open(doc.name, 'base');
    expect(api.setDocumentActive).toHaveBeenCalledWith(declined.binding.token, false);
    expect(api.setDocumentActive).not.toHaveBeenCalledWith(declined.binding.token, true);
    expect(screen.getByRole('textbox')).toHaveValue('local');
  });

  it('keeps a delayed checkbox from overwriting source edits or following a tab switch', () => {
    render(<App />);
    open('one.md', '- [ ] first');
    open('two.md', '- [ ] second');
    fireEvent.click(screen.getByRole('tab', { name: 'Split' }));
    lag.hold = true;
    edit('- [ ] second\n\nnew text');
    expect(screen.getByRole('document').parentElement).toHaveAttribute('inert');
    fireEvent.click(screen.getByRole('checkbox'));
    expect(screen.getByLabelText('Markdown source code editor')).toHaveValue('- [ ] second\n\nnew text');
    fireEvent.keyDown(window, { key: '1', metaKey: true });
    expect(screen.getByRole('document')).toHaveTextContent('first');
    fireEvent.click(screen.getByRole('checkbox'));
    expect(screen.getByLabelText('Markdown source code editor')).toHaveValue('- [x] first');
    fireEvent.keyDown(window, { key: '9', metaKey: true });
    expect(screen.getByLabelText('Markdown source code editor')).toHaveValue('- [ ] second\n\nnew text');
  });

  it('keeps converted documents out of raw watcher reloads', () => {
    render(<App />);
    const file: FileOpenData = { name: 'report.pdf', filePath: '/tmp/report.pdf', content: 'converted', isConverted: true };
    act(() => vi.mocked(api.onFileOpen).mock.lastCall![0](file));
    expect(api.watchFile).not.toHaveBeenCalled();
    expect(screen.getByRole('document')).toHaveTextContent('converted');
  });
});
