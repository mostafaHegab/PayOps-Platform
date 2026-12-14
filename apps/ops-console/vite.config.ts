import react from '@vitejs/plugin-react';
import { defineConfig, type ProxyOptions } from 'vite';

// The console calls same-origin /api/... URLs; the dev server forwards them to the services,
// as nginx does in the image (nginx/default.conf.template). Same variables and defaults in
// both: outside Docker the services are on localhost, inside Compose they are set to the
// Compose service names (compose.yaml).
const webhookApi = process.env.WEBHOOK_API_URL ?? 'http://localhost:3000';
const ledgerWorker = process.env.LEDGER_WORKER_URL ?? 'http://localhost:3001';

/**
 * Builds a dev-server proxy rule that strips the /api prefix: the services serve
 * /webhook-events, not /api/webhook-events.
 * @param target Base URL of the service.
 * @returns Vite proxy options for one /api route.
 */
function toService(target: string): ProxyOptions {
  return { target, rewrite: (path) => path.replace(/^\/api/, '') };
}

// https://vite.dev/config/
export default defineConfig({
  devtools: {
    // Remove this `apply` property to enable devtools for build as well
    apply: 'serve',
  },
  plugins: [react()],
  server: {
    // Only the operations routes. Anything else under /api (e.g. /api/metrics) is not
    // forwarded, matching nginx, so the console can't come to depend on internal endpoints.
    proxy: {
      '/api/webhook-events': toService(webhookApi),
      '/api/ledger': toService(ledgerWorker),
      '/api/dead-letters': toService(ledgerWorker),
    },
  },
});
