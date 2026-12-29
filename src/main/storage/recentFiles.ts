import { app } from 'electron';
import path from 'node:path';
import { promises as fs } from 'node:fs';

export const MAX_RECENT_FILES = 50;
const CHECK_CONCURRENCY = 2;

interface RecentStorage {
  read: () => Promise<unknown>;
  write: (paths: string[]) => Promise<void>;
  check: (file: string) => Promise<void>;
}

const storagePath = () => path.join(app.getPath('userData'), 'recent-files.json');

const storage: RecentStorage = {
  async read() {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- Fixed filename in Electron's user data directory.
    return JSON.parse(await fs.readFile(storagePath(), 'utf8'));
  },
  async write(paths) {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- Fixed filename in Electron's user data directory.
    await fs.writeFile(storagePath(), JSON.stringify(paths, null, 2), { mode: 0o600 });
  },
  check: file => fs.access(file),
};

function missing(error: unknown) {
  return (error as NodeJS.ErrnoException)?.code === 'ENOENT';
}

// A slow network volume must not hold up the first window or monopolize
// the filesystem worker pool. Publish the menu before checking old entries.
export function createRecentFiles(update: (files: string[]) => void, io: RecentStorage = storage) {
  let files: string[] = [];
  let loaded = false;
  let cleared = false;
  let checking = true;
  const reopened = new Set<string>();
  let writes = Promise.resolve();

  function publish(persist: boolean) {
    if (persist && loaded) {
      const snapshot = files;
      writes = writes.then(() => io.write(snapshot)).catch(() => {
        console.warn('Could not save recent files.');
      });
    }
    update(files);
  }

  function add(file: string) {
    if (checking) reopened.add(file);
    files = [file, ...files.filter(existing => existing !== file)].slice(0, MAX_RECENT_FILES);
    publish(true);
  }

  function clear() {
    loaded = cleared = true;
    files = [];
    publish(true);
  }

  async function load() {
    try {
      if (cleared) return;
      const data = await io.read().catch(error => {
        if (!missing(error)) console.warn('Could not read recent files.');
        return [];
      });
      if (cleared) return;
      const previous = new Set<string>();
      if (Array.isArray(data)) {
        for (const file of data) {
          if (typeof file === 'string' && path.isAbsolute(file) && !file.includes('\0')) previous.add(file);
          if (previous.size === MAX_RECENT_FILES) break;
        }
      }
      const changed = files.length > 0;
      files = Array.from(new Set([...files, ...previous])).slice(0, MAX_RECENT_FILES);
      loaded = true;
      publish(changed);
      const candidates = previous.values();
      const removed = new Set<string>();
      const worker = async () => {
        for (const file of candidates) {
          if (cleared) return;
          if (reopened.has(file)) continue;
          try {
            await io.check(file);
          } catch (error) {
            if (missing(error)) removed.add(file);
          }
        }
      };
      await Promise.all(Array.from({ length: CHECK_CONCURRENCY }, worker));
      if (!cleared && removed.size) {
        const remaining = files.filter(file => !removed.has(file) || reopened.has(file));
        if (remaining.length !== files.length) {
          files = remaining;
          publish(true);
        }
      }
    } finally {
      checking = false;
      reopened.clear();
    }
  }

  return { load, add, clear };
}
