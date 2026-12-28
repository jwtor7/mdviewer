import { app, type IpcMainInvokeEvent, type WebContents } from 'electron';
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import path from 'node:path';
import { z } from 'zod';
import { IMAGE_CONFIG } from '../constants/index.js';
import type { ImageTextLine } from '../types/electron';

const lines = z.array(z.object({
  text: z.string(),
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  width: z.number().positive().max(1),
  height: z.number().positive().max(1),
})).max(1000);

// Keep only recognition results in memory. A mode switch can mount the same
// image again, and a changed image at the same path must be recognized anew.
const cache = new WeakMap<WebContents, Map<string, ImageTextLine[]>>();
let active = 0;

// The renderer supplies a bounded canvas snapshot, never a file path or URL.
export async function recognizeImageText(png: Uint8Array, { sender }: IpcMainInvokeEvent): Promise<ImageTextLine[]> {
  if (process.platform !== 'darwin') return [];
  const bytes = Buffer.from(png.buffer, png.byteOffset, png.byteLength);
  if (bytes.length < 24 || bytes.readBigUInt64BE() !== 0x89504e470d0a1a0an ||
      bytes.readUInt32BE(16) > IMAGE_CONFIG.OCR_MAX_EDGE ||
      bytes.readUInt32BE(20) > IMAGE_CONFIG.OCR_MAX_EDGE) {
    throw new Error('Invalid image snapshot');
  }
  const key = createHash('sha256').update(bytes).digest('hex');
  const results = cache.get(sender) ?? new Map<string, ImageTextLine[]>();
  const cached = results.get(key);
  if (cached) return cached;
  if (active >= 2) throw new Error('Image recognition busy');
  const helper = app.isPackaged
    ? path.join(path.dirname(process.execPath), 'image-text')
    : path.join(app.getAppPath(), 'out', 'image-text');
  active++;
  try {
    const output = await new Promise<string>((resolve, reject) => {
      const child = execFile(helper, [], { timeout: 90000, maxBuffer: 1024 * 1024 },
        (error, stdout) => error ? reject(new Error('Image recognition failed')) : resolve(stdout));
      child.stdin?.on('error', reject);
      child.stdin?.end(bytes);
    });
    const recognized = lines.parse(JSON.parse(output));
    if (results.size >= 20) {
      const oldest = results.keys().next().value;
      if (oldest) results.delete(oldest);
    }
    results.set(key, recognized);
    cache.set(sender, results);
    return recognized;
  } finally {
    active--;
  }
}
