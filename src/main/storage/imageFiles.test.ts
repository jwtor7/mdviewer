/* eslint-disable security/detect-non-literal-fs-filename -- All files are fixtures under a test-owned temporary directory. */
import { promises as fs } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { describe, expect, it } from 'vitest';
import { IMAGE_CONFIG } from '../../constants';
import { decodeImageData, storeImage } from './imageFiles';

describe('Clipboard image files', () => {
  it('accepts an exact-size payload, rejects one extra byte even at the same encoded length, and maps SVG', () => {
    const limit = IMAGE_CONFIG.MAX_IMAGE_FILE_SIZE;
    const uri = (size: number) => 'data:image/png;base64,' + Buffer.alloc(size).toString('base64');
    expect(decodeImageData(uri(limit)).buffer.length).toBe(limit);
    expect(() => decodeImageData(uri(limit + 1))).toThrow('Image too large');
    expect(() => decodeImageData(uri(limit + 100))).toThrow('Image too large');
    expect(decodeImageData('data:image/svg+xml;base64,' + Buffer.from('<svg/>').toString('base64')).ext).toBe('.svg');
    expect(() => decodeImageData('data:image/unknown;base64,AAAA')).toThrow('Invalid image type');
    expect(() => decodeImageData('data:image/png;base64,!!!!')).toThrow('Invalid image data');
  });

  it('reserves unique names for simultaneous writes, existing links and file copies', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mdviewer-images-'));
    const doc = path.join(dir, 'note.md');
    const images = path.join(dir, 'images');
    const dangling = path.join(dir, 'missing.png');
    try {
      await fs.mkdir(images);
      await fs.symlink(dangling, path.join(images, 'note-1.png'));
      const source = path.join(dir, 'source.png');
      await fs.writeFile(source, 'source');
      const pasted = (value: string) => storeImage(doc, { buffer: Buffer.from(value), ext: '.png' });
      const copied = () => storeImage(doc, { resolved: source, name: 'source.png' });
      const results = await Promise.all([pasted('one'), pasted('two'), copied(), copied()]);
      expect(new Set(results.map(result => result.relativePath)).size).toBe(4);
      const contents = await Promise.all(results.map(result => fs.readFile(path.join(dir, result.relativePath), 'utf8')));
      expect(contents).toEqual(['one', 'two', 'source', 'source']);
      await expect(fs.stat(dangling)).rejects.toMatchObject({ code: 'ENOENT' });
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });
});
