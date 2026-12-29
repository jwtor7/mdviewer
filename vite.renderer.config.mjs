import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const strictScripts = "script-src 'self'";

export function verifyRendererCsp(html) {
  const meta = html.match(/<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]+)"/i);
  const rules = meta?.[1].split(';').map(rule => rule.trim());
  const scripts = rules?.filter(rule => /^script-src(?:\s|$|-)/i.test(rule));
  if (scripts?.length !== 1 || scripts[0] !== strictScripts) {
    throw new Error('The production renderer must allow only local scripts.');
  }
}

// The source HTML is safe by default. HMR's inline React preamble is served
// only when running the development server.
const developmentCsp = {
  name: 'development-csp',
  apply: 'serve',
  transformIndexHtml(html) {
    return html.replace(strictScripts + ';', strictScripts + " 'unsafe-inline';");
  },
};

const productionCsp = {
  name: 'verify-renderer-csp',
  apply: 'build',
  generateBundle: {
    order: 'post',
    handler(_options, bundle) {
      const html = bundle['index.html'];
      if (html?.type !== 'asset') this.error('Missing renderer index.html');
      verifyRendererCsp(String(html.source));
    },
  },
};

export default defineConfig({
  plugins: [react(), developmentCsp, productionCsp],
  resolve: {
    extensions: ['.tsx', '.ts', '.jsx', '.js']
  },
  server: {
    open: false,
  },
});
