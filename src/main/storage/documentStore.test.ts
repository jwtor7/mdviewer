/* eslint-disable security/detect-non-literal-fs-filename -- Each test owns a fresh temporary directory. */
import { execFileSync } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDocumentStore, type SaveContext } from './documentStore';
import { readMarkdown } from './documentFiles';
import type { SaveFileDataInput } from '../../types/ipc-schemas';

let appPath: string;
vi.mock('electron', () => ({ app: { isPackaged: false, getAppPath: () => appPath } }));

beforeAll(async () => {
  if (process.platform !== 'darwin') return;
  appPath = await fs.mkdtemp(path.join(os.tmpdir(), 'mdviewer-helper-'));
  await fs.mkdir(path.join(appPath, 'out'));
  execFileSync('/usr/bin/xcrun', ['clang', '-Wall', '-Werror', 'native/DocumentMetadata.c',
    '-o', path.join(appPath, 'out', 'document-metadata')]);
});
afterAll(async () => {
  if (appPath) await fs.rm(appPath, { recursive: true, force: true });
});

describe('Markdown document persistence', () => {
  let directory: string;
  let filePath: string;
  let store: ReturnType<typeof createDocumentStore>;
  let ctx: SaveContext;
  let original: SaveFileDataInput;
  const open = async (owner: object) => {
    const resolved = await fs.realpath(filePath);
    const { revision } = await readMarkdown(resolved);
    const binding = store.issue(owner, filePath, resolved, revision);
    store.setActive(owner, binding.token, true);
    return { filePath, filename: 'note.md', content: 'edited', binding };
  };
  beforeEach(async () => {
    directory = await fs.mkdtemp(path.join(os.tmpdir(), 'mdviewer-save-'));
    filePath = path.join(directory, 'note.md');
    await fs.writeFile(filePath, 'initial', { mode: 0o640 });
    store = createDocumentStore();
    ctx = {
      owner: {}, current: vi.fn(() => true),
      choosePath: vi.fn(async () => undefined),
      conflict: vi.fn(async () => 'cancel' as const),
      renderPdf: vi.fn(async () => Buffer.from('PDF')),
      saved: vi.fn(),
    };
    original = await open(ctx.owner);
  });
  afterEach(async () => {
    vi.restoreAllMocks();
    await fs.rm(directory, { recursive: true, force: true });
  });

  it('requires a fresh Save As selection even for an active, unchanged-on-disk document', async () => {
    const before = await fs.stat(filePath);
    const suggestion = path.join(directory, 'note copy.md');
    await expect(store.save(original, ctx)).rejects.toThrow('Cancelled');
    expect(ctx.choosePath).toHaveBeenCalledWith(suggestion);
    expect(ctx.conflict).not.toHaveBeenCalled();
    expect(ctx.saved).not.toHaveBeenCalled();
    expect((await fs.stat(filePath)).ino).toBe(before.ino);
    expect(await fs.readFile(filePath, 'utf8')).toBe('initial');
    expect(await fs.readdir(directory)).toEqual(['note.md']);
  });

  it('writes only the chosen copy and asks again after the copy becomes active', async () => {
    const copy = path.join(directory, 'chosen.markdown');
    vi.mocked(ctx.choosePath).mockResolvedValueOnce(copy);
    const saved = await store.save(original, ctx);
    expect(saved).toMatchObject({ kind: 'saved', filePath: copy });
    if (saved.kind !== 'saved') throw new Error('Expected a saved copy');
    store.setActive(ctx.owner, saved.binding.token, true);
    const next = { filename: 'chosen.markdown', content: 'next edit', filePath: copy, binding: saved.binding };
    await expect(store.save(next, ctx)).rejects.toThrow('Cancelled');
    expect(ctx.choosePath).toHaveBeenCalledTimes(2);
    expect(ctx.choosePath).toHaveBeenLastCalledWith(path.join(directory, 'chosen copy.markdown'));
    expect(await fs.readFile(filePath, 'utf8')).toBe('initial');
    expect(await fs.readFile(copy, 'utf8')).toBe('edited');
  });

  it('leaves both a changed original and an existing suggested copy alone when canceled', async () => {
    const copy = path.join(directory, 'note copy.md');
    await fs.writeFile(filePath, 'external changes');
    await fs.writeFile(copy, 'earlier copy');
    await expect(store.save(original, ctx)).rejects.toThrow('Cancelled');
    expect(ctx.choosePath).toHaveBeenCalledOnce();
    expect(ctx.conflict).not.toHaveBeenCalled();
    expect(await fs.readFile(filePath, 'utf8')).toBe('external changes');
    expect(await fs.readFile(copy, 'utf8')).toBe('earlier copy');
  });

  it('never writes to a redirected parent when the original name is selected', async () => {
    const redirected = path.join(directory, 'elsewhere');
    const alias = path.join(directory, 'linked');
    await fs.mkdir(redirected);
    await fs.writeFile(path.join(redirected, 'note.md'), 'unrelated');
    await fs.symlink(directory, alias);
    const selected = path.join(alias, 'note.md');
    const binding = store.issue(ctx.owner, selected, await fs.realpath(selected), original.binding!.revision);
    store.setActive(ctx.owner, binding.token, true);
    vi.mocked(ctx.choosePath).mockImplementationOnce(async () => {
      await fs.unlink(alias);
      await fs.symlink(redirected, alias);
      return selected;
    });
    await expect(store.save({ ...original, filePath: selected, binding }, ctx)).rejects.toThrow('original path changed');
    expect(await fs.readFile(filePath, 'utf8')).toBe('initial');
    expect(await fs.readFile(selected, 'utf8')).toBe('unrelated');
  });

  it('asks even for an unchanged file and preserves the mode and revision on explicit replacement', async () => {
    vi.mocked(ctx.choosePath).mockResolvedValue(filePath);
    const before = await fs.stat(filePath);
    await store.save({ ...original, content: 'initial' }, ctx);
    expect((await fs.stat(filePath)).ino).toBe(before.ino);
    const saved = await store.save(original, ctx);
    const after = await fs.stat(filePath);
    expect(after.ino).not.toBe(before.ino);
    expect(after.mode).toBe(before.mode);
    const disk = await readMarkdown(filePath);
    expect(saved).toMatchObject({ kind: 'saved', binding: { revision: disk.revision } });
    expect(disk.content).toBe('edited');
    expect(ctx.choosePath).toHaveBeenCalledTimes(2);
    expect(ctx.conflict).not.toHaveBeenCalled();
  });

  it.runIf(process.platform === 'darwin')('preserves macOS extended attributes during atomic saves', async () => {
    vi.mocked(ctx.choosePath).mockResolvedValue(filePath);
    execFileSync('/usr/bin/xattr', ['-w', 'com.example.fixture', 'metadata', filePath]);
    await store.save(original, ctx);
    const tag = execFileSync('/usr/bin/xattr', ['-p', 'com.example.fixture', filePath], { encoding: 'utf8' });
    expect(tag.trim()).toBe('metadata');
    expect(await fs.readFile(filePath, 'utf8')).toBe('edited');
  });

  it('uses Save As for ambiguous hard links without changing the other name', async () => {
    const other = path.join(directory, 'other.txt');
    await fs.link(filePath, other);
    await expect(store.save(original, ctx)).rejects.toThrow('Cancelled');
    expect(ctx.choosePath).toHaveBeenCalledOnce();
    expect(await fs.readFile(other, 'utf8')).toBe('initial');
  });

  it.each([false, true])('orders saves by dialog confirmation across windows (reverse order %s)', async reverse => {
    let confirmFirst!: (value: string) => void;
    let confirmSecond!: (value: string) => void;
    vi.mocked(ctx.choosePath)
      .mockReturnValueOnce(new Promise(resolve => { confirmFirst = resolve; }))
      .mockReturnValueOnce(new Promise(resolve => { confirmSecond = resolve; }));
    const other = { ...ctx, owner: {} };
    const copy = await open(other.owner);
    const first = store.save(original, ctx);
    const second = store.save({ ...copy, content: 'different draft' }, other);
    expect(ctx.choosePath).toHaveBeenCalledTimes(2);
    const confirmations = reverse ? [confirmSecond, confirmFirst] : [confirmFirst, confirmSecond];
    for (const confirm of confirmations) confirm(filePath);
    const [winner, later] = reverse ? [second, first] : [first, second];
    await Promise.all([
      expect(winner).resolves.toMatchObject({ kind: 'saved' }),
      expect(later).rejects.toThrow('Cancelled'),
    ]);
    expect(ctx.conflict).toHaveBeenCalledOnce();
    expect(await fs.readFile(filePath, 'utf8')).toBe(reverse ? 'different draft' : 'edited');
  });

  it('compares the disk revision even when a watcher did not report an edit', async () => {
    vi.mocked(ctx.choosePath).mockResolvedValue(filePath);
    await fs.writeFile(filePath, 'changed');
    vi.mocked(ctx.conflict).mockResolvedValueOnce('reload').mockResolvedValueOnce('overwrite');
    const reload = await store.save(original, ctx);
    expect(reload).toMatchObject({ kind: 'reloaded', content: 'changed' });
    expect(await fs.readFile(filePath, 'utf8')).toBe('changed');
    await store.save(original, ctx);
    expect(await fs.readFile(filePath, 'utf8')).toBe('edited');
  });

  it('does not overwrite a second external revision created during confirmation', async () => {
    vi.mocked(ctx.choosePath).mockResolvedValue(filePath);
    await fs.writeFile(filePath, 'another edit');
    vi.mocked(ctx.conflict).mockImplementationOnce(async () => {
      await fs.writeFile(filePath, 'newer still');
      return 'overwrite';
    });
    await expect(store.save(original, ctx)).rejects.toThrow('changed again');
    expect(await fs.readFile(filePath, 'utf8')).toBe('newer still');
    expect(await fs.readdir(directory)).toEqual(['note.md']);
  });

  it('never publishes partial bytes when staging fails', async () => {
    vi.mocked(ctx.choosePath).mockResolvedValue(filePath);
    const openHandle = fs.open;
    vi.spyOn(fs, 'open').mockImplementation(async (...args) => {
      const handle = await openHandle(...args);
      if (args[1] === 'wx') {
        vi.spyOn(handle, 'writeFile').mockImplementationOnce(async () => {
          await handle.write('partial');
          throw new Error('interrupted staging');
        });
      }
      return handle;
    });
    await expect(store.save(original, ctx)).rejects.toThrow('interrupted staging');
    expect(await fs.readFile(filePath, 'utf8')).toBe('initial');
    expect(await fs.readdir(directory)).toEqual(['note.md']);
  });

  it.runIf(process.platform === 'darwin')('keeps the original when metadata cannot be copied', async () => {
    vi.mocked(ctx.choosePath).mockResolvedValue(filePath);
    const workingHelper = appPath;
    appPath = directory;
    try {
      await expect(store.save(original, ctx)).rejects.toThrow('preserve file metadata');
      expect(await fs.readFile(filePath, 'utf8')).toBe('initial');
      expect(await fs.readdir(directory)).toEqual(['note.md']);
    } finally {
      appPath = workingHelper;
    }
  });

  it('leaves the original intact and cleans up on failed publication', async () => {
    vi.mocked(ctx.choosePath).mockResolvedValue(filePath);
    vi.spyOn(fs, 'rename').mockRejectedValueOnce(new Error('disk full'));
    await expect(store.save(original, ctx)).rejects.toThrow('disk full');
    expect(await fs.readFile(filePath, 'utf8')).toBe('initial');
    expect(await fs.readdir(directory)).toEqual(['note.md']);
    await expect(store.save(original, ctx)).resolves.toMatchObject({ kind: 'saved' });
  });

  it('requires native selection for read-only, inactive, foreign, retired and navigated grants', async () => {
    const inactive = store.issue(ctx.owner, filePath, await fs.realpath(filePath), original.binding!.revision);
    await expect(store.save({ ...original, binding: undefined }, ctx)).rejects.toThrow('Cancelled');
    await expect(store.save({ ...original, binding: inactive }, ctx)).rejects.toThrow('Cancelled');
    await expect(store.save(original, { ...ctx, owner: {} })).rejects.toThrow('Cancelled');
    store.setActive(ctx.owner, original.binding!.token, false);
    store.setActive(ctx.owner, original.binding!.token, true);
    await expect(store.save(original, ctx)).rejects.toThrow('Cancelled');
    const reopened = await open(ctx.owner);
    store.clear(ctx.owner);
    await expect(store.save(reopened, ctx)).rejects.toThrow('Cancelled');
    expect(ctx.choosePath).toHaveBeenCalledTimes(5);
    expect(await fs.readFile(filePath, 'utf8')).toBe('initial');
  });

  it('transfers only a live grant to a distinct window and preserves its original baseline', async () => {
    vi.mocked(ctx.choosePath).mockResolvedValue(filePath);
    const owner = {};
    const resolved = await fs.realpath(filePath);
    const binding = store.transfer(ctx.owner, owner, filePath, resolved, original.binding)!;
    expect(binding.token).not.toBe(original.binding!.token);
    store.setActive(owner, binding.token, true);
    store.setActive(ctx.owner, original.binding!.token, false);
    expect(store.transfer(ctx.owner, {}, filePath, resolved, original.binding)).toBeUndefined();
    vi.mocked(ctx.choosePath).mockResolvedValueOnce(undefined);
    await expect(store.save({ ...original, binding }, { ...ctx, owner })).rejects.toThrow('Cancelled');
    expect(await fs.readFile(filePath, 'utf8')).toBe('initial');
    await store.save({ ...original, binding }, { ...ctx, owner });
    expect(ctx.choosePath).toHaveBeenCalledTimes(2);
    expect(await fs.readFile(filePath, 'utf8')).toBe('edited');
  });

  it('requires Save As for a deleted file or a link and never follows a link chosen for output', async () => {
    await fs.unlink(filePath);
    await expect(store.save(original, ctx)).rejects.toThrow('Cancelled');
    const target = path.join(directory, 'source.txt');
    await fs.writeFile(target, 'source');
    await fs.symlink(target, filePath);
    await expect(store.save(original, ctx)).rejects.toThrow('Cancelled');
    const alias = await open(ctx.owner);
    vi.mocked(ctx.choosePath).mockResolvedValue(filePath);
    await expect(store.save(alias, ctx)).rejects.toThrow('regular file');
    expect(await fs.readFile(target, 'utf8')).toBe('source');
  });

  it('lets a conflict save a copy, retires the old grant and tolerates a menu failure', async () => {
    const copy = path.join(directory, 'copy.markdown');
    await fs.writeFile(filePath, 'other window');
    vi.mocked(ctx.conflict).mockResolvedValue('saveAs');
    vi.mocked(ctx.choosePath).mockResolvedValueOnce(filePath).mockResolvedValueOnce(copy);
    vi.mocked(ctx.saved).mockImplementation(() => { throw new Error('closed'); });
    const result = await store.save(original, ctx);
    expect(result).toMatchObject({ kind: 'saved', filePath: copy });
    expect(await fs.readFile(filePath, 'utf8')).toBe('other window');
    expect(await fs.readFile(copy, 'utf8')).toBe('edited');
    expect(ctx.choosePath).toHaveBeenCalledTimes(2);
    expect(store.transfer(ctx.owner, {}, filePath, await fs.realpath(filePath), original.binding)).toBeUndefined();
    await expect(store.save(original, ctx)).rejects.toThrow('Cancelled');
    expect(ctx.conflict).toHaveBeenCalledOnce();
  });

  it('cancels a pending Save As when its tab retires the grant', async () => {
    vi.mocked(ctx.choosePath).mockImplementationOnce(async () => {
      store.setActive(ctx.owner, original.binding!.token, false);
      return path.join(directory, 'new.md');
    });
    await expect(store.save(original, ctx)).rejects.toThrow('Cancelled');
    expect(await fs.readdir(directory)).toEqual(['note.md']);
  });

  it('protects converted sources and refuses unsupported extensions', async () => {
    const source = path.join(directory, 'report.pdf');
    await fs.writeFile(source, 'original PDF');
    const data = { filename: 'report.pdf', filePath: source, content: 'converted' };
    vi.mocked(ctx.choosePath).mockResolvedValueOnce(source).mockResolvedValueOnce(source + '.docx');
    await expect(store.save(data, ctx)).rejects.toThrow('preserve');
    expect(ctx.choosePath).toHaveBeenCalledWith(path.join(directory, 'report.md'));
    await expect(store.save(data, ctx)).rejects.toThrow('Markdown, PDF or text');
    expect(await fs.readFile(source, 'utf8')).toBe('original PDF');
  });

  it.each(['txt', 'pdf'])('keeps the original grant when exporting %s', async format => {
    const output = path.join(directory, 'copy.' + format);
    vi.mocked(ctx.choosePath).mockResolvedValueOnce(output);
    expect(await store.save(original, ctx)).toEqual({ kind: 'exported', filePath: output, format });
    expect((await fs.readFile(output, 'utf8')).trim()).toBe(format === 'pdf' ? 'PDF' : 'edited');
    expect(store.transfer(ctx.owner, {}, filePath, await fs.realpath(filePath), original.binding)).toBeDefined();
    await expect(store.save(original, ctx)).rejects.toThrow('Cancelled');
    expect(ctx.choosePath).toHaveBeenCalledTimes(2);
    expect(await fs.readFile(filePath, 'utf8')).toBe('initial');
  });
});
