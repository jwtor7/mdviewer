import { describe, expect, it, vi } from 'vitest';
import { createRecentFiles, MAX_RECENT_FILES } from './recentFiles';

vi.mock('electron', () => ({ app: {} }));

function pending<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { resolve, promise };
}

const missing = Object.assign(new Error('missing'), { code: 'ENOENT' });

describe('Background recent files', () => {
  it('publishes before checks finish, bounds work, and retains inaccessible entries', async () => {
    const gate = pending<void>();
    const update = vi.fn();
    const read = vi.fn(async () => [null, 6, 'relative', '/tmp/0', ...Array.from({ length: 70 }, (_, i) => '/tmp/' + i)]);
    const write = vi.fn(async () => {});
    let active = 0;
    let peak = 0;
    const check = vi.fn(async (file: string) => {
      peak = Math.max(peak, ++active);
      await gate.promise;
      active--;
      if (file === '/tmp/1') throw missing;
      if (file === '/tmp/2') throw Object.assign(new Error('offline'), { code: 'EACCES' });
    });
    const recent = createRecentFiles(update, { read, check, write });
    const done = recent.load();
    await vi.waitFor(() => expect(check).toHaveBeenCalledTimes(2));
    expect(update.mock.lastCall![0]).toHaveLength(MAX_RECENT_FILES);
    gate.resolve();
    await done;
    expect(peak).toBe(2);
    expect(check).toHaveBeenCalledTimes(MAX_RECENT_FILES);
    expect(update.mock.lastCall![0]).not.toContain('/tmp/1');
    expect(update.mock.lastCall![0]).toContain('/tmp/2');
  });

  it('merges Open before the disk read and ignores an obsolete missing-file result', async () => {
    const input = pending<string[]>();
    const gate = pending<void>();
    const update = vi.fn();
    const write = vi.fn(async (_paths: string[]) => {});
    const check = vi.fn(async () => { await gate.promise; throw missing; });
    const recent = createRecentFiles(update, { read: () => input.promise, check, write });
    const done = recent.load();
    recent.add('/tmp/new');
    expect(write).not.toHaveBeenCalled();
    input.resolve(['/tmp/old', '/tmp/removed']);
    await vi.waitFor(() => expect(check).toHaveBeenCalledTimes(2));
    expect(write).toHaveBeenCalledWith(['/tmp/new', '/tmp/old', '/tmp/removed']);
    recent.add('/tmp/old');
    gate.resolve();
    await done;
    expect(update).toHaveBeenLastCalledWith(['/tmp/old', '/tmp/new']);
    await vi.waitFor(() => expect(write).toHaveBeenLastCalledWith(['/tmp/old', '/tmp/new']));
  });

  it('honors Clear Recent while history is still loading', async () => {
    const input = pending<string[]>();
    const update = vi.fn();
    const write = vi.fn(async () => {});
    const recent = createRecentFiles(update, { read: () => input.promise, check: vi.fn(), write });
    const done = recent.load();
    recent.clear();
    recent.add('/tmp/later');
    input.resolve(['/tmp/old']);
    await done;
    expect(update).toHaveBeenLastCalledWith(['/tmp/later']);
    await vi.waitFor(() => expect(write).toHaveBeenLastCalledWith(['/tmp/later']));
    expect(write).toHaveBeenCalledWith([]);
  });
});
