const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mkdtemp, readFile, rm } = require('node:fs/promises');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { createHash } = require('node:crypto');
const os = require('node:os');
const path = require('node:path');
const { createRequire } = require('node:module');

// Exercise the exact extractor used by Electron Packager, in its own process.
// A resolved test runner can otherwise keep an unfinished extraction alive.
const requireFromPackager = createRequire(require.resolve('@electron/packager'));
const extractor = requireFromPackager.resolve('extract-zip');
const extractInChild = `
require(process.argv[1])(process.argv[2], { dir: process.argv[3] })
  .then(() => console.log('extraction-complete'), error => {
    console.error(error.message);
    process.exitCode = 1;
  });
`;

test('Electron packaging finishes multi-block ZIP extraction before exiting', { timeout: 10000 }, async () => {
  const destination = await mkdtemp(path.join(os.tmpdir(), 'mdviewer-extraction-'));
  try {
    const { stdout } = await promisify(execFile)(process.execPath, [
      '-e', extractInChild, extractor,
      path.join(__dirname, 'fixtures', 'deflated.zip'), destination,
    ], { timeout: 5000 });
    assert.equal(stdout.trim(), 'extraction-complete', 'Extractor exited without completing its promise');
    const payload = await readFile(path.join(destination, 'nested', 'payload.bin'));
    assert.equal(payload.length, 128 * 1024);
    // Synthetic, deterministic fixture data; this digest is not a credential.
    assert.equal(createHash('sha256').update(payload).digest('hex'),
      '6e42efedd7a185ac18ed7c7040659cf6cc30f13d9480025175c7a0b4bf0b63e7');
  } finally {
    await rm(destination, { recursive: true, force: true });
  }
});
