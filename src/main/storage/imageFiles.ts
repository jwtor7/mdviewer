import { constants, promises as fs } from 'node:fs';
import path from 'node:path';
import { IMAGE_CONFIG } from '../../constants/index.js';

const maxEncoded = Math.ceil(IMAGE_CONFIG.MAX_IMAGE_FILE_SIZE / 3) * 4;

export function decodeImageData(uri: string) {
  if (uri.length > maxEncoded + 64) throw new Error('Image too large');
  const comma = uri.indexOf(',');
  const header = comma > 0 && comma <= 64 ? uri.slice(0, comma) : '';
  const match = /^data:image\/([a-z0-9+.-]+);base64$/i.exec(header);
  if (!match) throw new Error('Invalid image data URI');
  const subtype = match[1].toLowerCase();
  const ext = subtype === 'svg+xml' ? '.svg' : '.' + subtype;
  if (!(IMAGE_CONFIG.ALLOWED_IMAGE_EXTENSIONS as readonly string[]).includes(ext)) {
    throw new Error('Invalid image type');
  }
  const encoded = uri.slice(comma + 1);
  if (encoded.length > maxEncoded) throw new Error('Image too large');
  if (encoded.length % 4 || !/^[a-zA-Z0-9+/]+={0,2}$/.test(encoded)) throw new Error('Invalid image data');
  if (Buffer.byteLength(encoded, 'base64') > IMAGE_CONFIG.MAX_IMAGE_FILE_SIZE) throw new Error('Image too large');
  const buffer = Buffer.from(encoded, 'base64');
  if (buffer.length > IMAGE_CONFIG.MAX_IMAGE_FILE_SIZE) throw new Error('Image too large');
  return { buffer, ext };
}

type ImageSource = { buffer: Buffer; ext: string } | { resolved: string; name: string };

/** Publish under a new name only. Both data and file paste can run concurrently. */
export async function storeImage(documentName: string, image: ImageSource) {
  const copied = 'resolved' in image;
  const name = path.parse(copied ? image.name : documentName);
  const ext = copied ? name.ext : image.ext;
  if (!(IMAGE_CONFIG.ALLOWED_IMAGE_EXTENSIONS as readonly string[]).includes(ext.toLowerCase())) {
    throw new Error('Invalid image type');
  }
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Resolve the selected document's directory.
  const parent = await fs.realpath(path.dirname(documentName));
  const images = path.join(parent, 'images');
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Fixed subdirectory of the selected document's canonical parent.
  await fs.mkdir(images, { recursive: true });
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Do not follow an images folder redirected outside the document directory.
  if (await fs.realpath(images) !== images) throw new Error('Choose a local images directory.');
  const base = copied ? name.name : name.name.replace(/[\\/:*?"<>|]/g, '-');
  for (let i = copied ? 0 : 1; ; i++) {
    const filename = base + (i ? '-' + i : '') + ext;
    const destination = path.join(images, filename);
    try {
      if (copied) {
        await fs.copyFile(image.resolved, destination, constants.COPYFILE_EXCL);
      } else {
        // eslint-disable-next-line security/detect-non-literal-fs-filename -- Exclusive creation in the checked directory, including for dangling links.
        await fs.writeFile(destination, image.buffer, { flag: 'wx', mode: 0o600 });
      }
      return { relativePath: './images/' + filename };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    }
  }
}
