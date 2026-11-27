import { defineConfig, Plugin } from 'vite';
import react from '@vitejs/plugin-react';

import { cloudflare } from "@cloudflare/vite-plugin";

// What the built app may load: its own code, Google Fonts' CSS and font files, and its own /api. Nothing else runs.
// 'unsafe-inline' for styles only: React's style={{...}} attributes need it. Workers (pdf.js) are served from the app itself.
const CSP = [
  "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com", "img-src 'self' data: blob:", "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://*.workers.dev wss://*.workers.dev", "worker-src 'self' blob:",
  "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'",
].join('; ');
const HEADERS = {
  'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()', 'Cross-Origin-Opener-Policy': 'same-origin',
};

/** Cloudflare Pages reads dist/_headers: every response gets the same headers as the local server, plus the full policy. */
const pagesHeaders = (): Plugin => ({
  name: 'pages-headers', apply: 'build',
  generateBundle() {
    const all = { ...HEADERS, 'Content-Security-Policy': CSP };
    this.emitFile({ type: 'asset', fileName: '_headers', source: '/*\n' + Object.entries(all).map(([k, v]) => `  ${k}: ${v}`).join('\n') + '\n' });
  },
});

/** The policy also goes into the built index.html, so it applies wherever the files are hosted (frame-ancestors needs the header). */
const cspMeta = (): Plugin => ({
  name: 'csp-meta', apply: 'build',
  transformIndexHtml: html => html.replace('<head>', `<head>\n<meta http-equiv="Content-Security-Policy" content="${CSP.replace("; frame-ancestors 'none'", '')}" />`),
});

// /api goes to the intake server (server/proxy.mjs), which holds the keys. Dev has no CSP: the React refresh preamble is an inline script.
export default defineConfig({
  plugins: [react(), cspMeta(), pagesHeaders(), cloudflare()],
  server: { host: '127.0.0.1', proxy: { '/api': 'http://127.0.0.1:8787' }, headers: HEADERS },
  preview: { host: '127.0.0.1', proxy: { '/api': 'http://127.0.0.1:8787' }, headers: { ...HEADERS, 'Content-Security-Policy': CSP } },
});