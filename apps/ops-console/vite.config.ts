import react from '@vitejs/plugin-react';
import { defineConfig, type Connect, type Plugin, type ProxyOptions } from 'vite';

// The console calls same-origin /api/... URLs; the dev server forwards them to the services,
// as nginx does in the image (nginx/default.conf.template). Same variables and defaults in
// both: outside Docker the services are on localhost, inside Compose they are set to the
// Compose service names (compose.yaml).
const webhookApi = process.env.WEBHOOK_API_URL ?? 'http://localhost:3000';
const ledgerWorker = process.env.LEDGER_WORKER_URL ?? 'http://localhost:3001';
const aiCopilot = process.env.AI_COPILOT_URL ?? 'http://localhost:8000';

/**
 * Builds a dev-server proxy rule that strips the /api prefix: the services serve
 * /webhook-events, not /api/webhook-events.
 * @param target Base URL of the service.
 * @returns Vite proxy options for one /api route.
 */
function toService(target: string): ProxyOptions {
  return { target, rewrite: (path) => path.replace(/^\/api/, '') };
}

/**
 * Builds a dev-server proxy rule for a service's readiness probe.
 * @param target Base URL of the service.
 * @returns Vite proxy options that always request /readyz.
 */
function toReadyz(target: string): ProxyOptions {
  return { target, rewrite: () => '/readyz' };
}

/**
 * Serves the React app for every page under /dashboard, so client-side routes
 * (/dashboard/ledger, reloaded or opened from a link) load it. nginx does the same in the
 * image. Covers `vite` and `vite preview`; it has no effect on the build.
 * @returns The Vite plugin.
 */
function dashboardFallback(): Plugin {
  const rewriteToApp: Connect.NextHandleFunction = (req, _res, next) => {
    const [path, query] = (req.url ?? '').split('?', 2);
    const inDashboard = path === '/dashboard' || path.startsWith('/dashboard/');
    // Page loads only: scripts and other assets don't ask for text/html.
    if (inDashboard && req.headers.accept?.includes('text/html')) {
      req.url = '/dashboard/index.html' + (query ? `?${query}` : '');
    }
    next();
  };
  return {
    name: 'payops:dashboard-fallback',
    configureServer(server) {
      server.middlewares.use(rewriteToApp);
    },
    configurePreviewServer(server) {
      server.middlewares.use(rewriteToApp);
    },
  };
}

// https://vite.dev/config/
export default defineConfig({
  devtools: {
    // Remove this `apply` property to enable devtools for build as well
    apply: 'serve',
  },
  // Two separate pages, not one single-page app: an unknown path is a 404 instead of the
  // landing page, as in nginx.
  appType: 'mpa',
  build: {
    // Only old browsers need the polyfill, and it would add a script to the landing page that
    // is shared with the React app.
    modulePreload: { polyfill: false },
    rolldownOptions: {
      input: {
        landing: 'index.html', // static HTML/CSS/JS, served at /
        dashboard: 'dashboard/index.html', // the React app, served at /dashboard
      },
    },
  },
  plugins: [react(), dashboardFallback()],
  server: {
    // Only the operations routes and each service's readiness. Anything else under /api (e.g. /api/metrics) is not
    // forwarded, matching nginx, so the console can't come to depend on internal endpoints.
    proxy: {
      '/api/webhook-events': toService(webhookApi),
      '/api/ledger': toService(ledgerWorker),
      '/api/dead-letters': toService(ledgerWorker),
      // Not rewritten: the AI Copilot's own paths start with /api. Its conversations and
      // dead-letter classification only (/api/dead-letters is ledger-worker's, above).
      '/api/v1/conversations': { target: aiCopilot },
      '/api/v1/dead-letters': { target: aiCopilot },
      // A key that starts with ^ is a regular expression: these exact paths only.
      '^/api/health/webhook-api$': toReadyz(webhookApi),
      '^/api/health/ledger-worker$': toReadyz(ledgerWorker),
      '^/api/health/ai-copilot$': toReadyz(aiCopilot),
    },
  },
});
