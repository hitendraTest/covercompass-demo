import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

// Dev-only stand-in for the backend. The container has the same stand-in in docker/nginx.conf.
// Start with QUOTES=off to see the form with quote submission switched off.
const quotesOn = process.env.QUOTES !== 'off';
const quoteApiStub: Plugin = {
  name: 'quote-api-stub',
  configureServer(server) {
    server.middlewares.use('/flags.json', (_req, res) => {
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ quoteSubmission: quotesOn }));
    });
    server.middlewares.use('/api/quotes', (req, res) => {
      res.statusCode = req.method !== 'POST' ? 405 : quotesOn ? 201 : 403;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ reference: 'Q-DEMO', status: 'received' }));
    });
  },
};

export default defineConfig({
  plugins: [react(), quoteApiStub],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
});
