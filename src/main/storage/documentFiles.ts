import { app } from 'electron';
import { spawn } from 'node:child_process';
import { constants, promises as fs, type BigIntStats } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import path from 'node:path';
import { SECURITY_CONFIG } from '../../constants/index.js';
import { validateFileContent } from '../../utils/fileValidator.js';

// Only call these helpers with main-process resolved selections or native dialog paths.
const changed = () => new Error('The file changed again. Your draft is still open. Please save again.');
export const missing = (error: unknown) => (error as NodeJS.ErrnoException)?.code === 'ENOENT';

function sameFile(a: BigIntStats, b: BigIntStats): boolean {
  return a.dev === b.dev && a.ino === b.ino;
}

function unchanged(a: BigIntStats | null, b: BigIntStats | null): boolean {
  if (!a || !b) return a === b;
  return sameFile(a, b) && a.size === b.size && a.mtimeNs === b.mtimeNs && a.ctimeNs === b.ctimeNs;
}

// Include file identity so replacing a file with another of the same size is detectable.
// The rename that publishes our own write changes ctime, so exclude it from the revision.
function revision(stats: BigIntStats, bytes: Buffer): string {
  return createHash('sha256').update(`${stats.dev}:${stats.ino}:${stats.mtimeNs}:`).update(bytes).digest('hex');
}

export async function readMarkdown(resolved: string) {
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Canonical selected path, final symlinks refused.
  const file = await fs.open(resolved, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const stats = await file.stat({ bigint: true });
    if (!stats.isFile() || stats.size > SECURITY_CONFIG.MAX_FILE_SIZE) throw new Error('Invalid or oversized document.');
    const bytes = await file.readFile();
    if (!unchanged(stats, await file.stat({ bigint: true }))) throw changed();
    const { valid, content, error } = validateFileContent(bytes);
    if (!valid || content === undefined) throw new Error(error || 'Invalid Markdown.');
    if (content.length > SECURITY_CONFIG.MAX_CONTENT_SIZE) throw new Error('Document is too large.');
    return { stats, content, revision: revision(stats, bytes) };
  } finally {
    await file.close();
  }
}

export async function inspectDestination(selected: string) {
  if (!path.isAbsolute(selected)) throw new Error('Choose an absolute destination.');
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Resolve the selected parent before checking the leaf.
  const directory = await fs.realpath(path.dirname(selected));
  const candidate = path.join(directory, path.basename(selected));
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Inspect the selected leaf without following symlinks.
  const stats = await fs.lstat(candidate, { bigint: true }).catch(error => {
    if (missing(error)) return null;
    throw error;
  });
  if (stats && !stats.isFile()) throw new Error('Choose a regular file, not a link or directory.');
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Canonical key for a regular file, rechecked before publishing.
  const resolved = stats ? await fs.realpath(candidate) : candidate;
  return { selected, resolved, stats };
}

type Destination = Awaited<ReturnType<typeof inspectDestination>>;

export async function protectsSource(source: string, target: Destination): Promise<boolean> {
  if (path.resolve(source) === path.resolve(target.selected)) return true;
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Compare the original file identity with the dialog selection.
  const original = await fs.stat(source, { bigint: true }).catch(error => {
    if (missing(error)) return null;
    throw error;
  });
  return !!original && !!target.stats && sameFile(original, target.stats);
}

// The queue is shared across editor windows. Release failed writes without poisoning the next save.
const pending = new Map<string, Promise<void>>();
export async function atDestination<T>(resolved: string, work: () => Promise<T>): Promise<T> {
  const previous = pending.get(resolved);
  const result = (previous ?? Promise.resolve()).then(work);
  const tail = result.then(() => {}, () => {});
  pending.set(resolved, tail);
  try {
    return await result;
  } finally {
    if (pending.get(resolved) === tail) pending.delete(resolved);
  }
}

async function preserveMacMetadata(resolved: string, stats: BigIntStats, stagedFd: number) {
  const helper = app.isPackaged
    ? path.join(path.dirname(process.execPath), 'document-metadata')
    : path.join(app.getAppPath(), 'out', 'document-metadata');
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Refuse links and recheck identity before passing the open descriptor.
  const source = await fs.open(resolved, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    if (!unchanged(stats, await source.stat({ bigint: true }))) throw changed();
    await new Promise<void>((resolve, reject) => {
      const failed = () => reject(new Error('Could not preserve file metadata. Save a new copy instead.'));
      const child = spawn(helper, [], {
        stdio: ['ignore', 'ignore', 'ignore', source.fd, stagedFd],
        timeout: 10000,
      });
      child.once('error', failed);
      child.once('close', code => code === 0 ? resolve() : failed());
    });
  } finally {
    await source.close();
  }
}

export async function atomicWrite(target: Destination, bytes: Buffer, stillAuthorized: () => boolean) {
  const { selected, resolved, stats } = target;
  if (stats) await fs.access(resolved, constants.W_OK);
  const temporary = path.join(path.dirname(resolved), `.mdviewer-${randomUUID()}.tmp`);
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Exclusive random sibling of the checked destination.
  const file = await fs.open(temporary, 'wx', 0o600);
  let published = false;
  try {
    let staged: BigIntStats;
    try {
      await file.writeFile(bytes);
      if (stats) {
        const created = await file.stat({ bigint: true });
        if (created.uid !== stats.uid || created.gid !== stats.gid) {
          await file.chown(Number(stats.uid), Number(stats.gid));
        }
        if (process.platform === 'darwin') await preserveMacMetadata(resolved, stats, file.fd);
        await file.chmod(Number(stats.mode & 0o777n));
      }
      await file.sync();
      staged = await file.stat({ bigint: true });
    } finally {
      await file.close();
    }

    const nextRevision = revision(staged, bytes);
    const current = await inspectDestination(selected);
    if (current.resolved !== resolved || !unchanged(stats, current.stats) ||
        // eslint-disable-next-line security/detect-non-literal-fs-filename -- Confirm the sibling still matches our open handle.
        !unchanged(staged, await fs.lstat(temporary, { bigint: true }))) throw changed();
    if (!stillAuthorized()) throw new Error('Cancelled');

    if (stats) {
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- Both identities and the write grant were just verified.
      await fs.rename(temporary, resolved);
      published = true;
    } else {
      // A file that appeared after the picker closed must never be replaced.
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- Publish the sibling only if the chosen name is still free.
      await fs.link(temporary, resolved);
    }
    return nextRevision;
  } finally {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- Only our exclusively created temporary sibling.
    if (!published) await fs.unlink(temporary).catch(() => {});
  }
}
