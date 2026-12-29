const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('only the development server relaxes the strict source script policy', async () => {
  const { default: config, verifyRendererCsp } = await import('../../vite.renderer.config.mjs');
  const html = fs.readFileSync(path.join(__dirname, '../../index.html'), 'utf8');
  verifyRendererCsp(html);
  const development = config.plugins.find(plugin => plugin.name === 'development-csp');
  assert.equal(development.apply, 'serve');
  const served = development.transformIndexHtml(html);
  assert.match(served, /script-src 'self' 'unsafe-inline';/);
  const production = config.plugins.find(plugin => plugin.name === 'verify-renderer-csp');
  assert.equal(production.apply, 'build');
  const check = source => production.generateBundle.handler({}, { 'index.html': { type: 'asset', source } });
  check(html);
  assert.throws(() => check(served), /only local scripts/);
  assert.throws(() => check(html.replace("script-src 'self'", "script-src 'self'; script-src-elem *")), /only local scripts/);
  assert.throws(() => check(''), /only local scripts/);
});
