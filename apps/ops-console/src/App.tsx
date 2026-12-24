import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { DashboardLayout } from './components/layout';
import { CopilotPage } from './features/copilot/CopilotPage';
import { DeadLetterPage } from './features/dead-letters/DeadLetterPage';
import { DeadLettersPage } from './features/dead-letters/DeadLettersPage';
import { HomePage } from './features/home/HomePage';
import { LedgerTransactionPage } from './features/ledger-accounts/LedgerTransactionPage';
import { LedgerTransactionsPage } from './features/ledger-accounts/LedgerTransactionsPage';
import { MerchantPage } from './features/ledger-accounts/MerchantPage';
import { MerchantsPage } from './features/ledger-accounts/MerchantsPage';
import { ServicesHealthPage } from './features/services-health/ServicesHealthPage';
import { PublishEventPage } from './features/webhook-events/PublishEventPage';
import { WebhookEventPage } from './features/webhook-events/WebhookEventPage';
import { WebhookEventsPage } from './features/webhook-events/WebhookEventsPage';
import { useI18n } from './i18n';

function PageNotFound() {
  return <h1>{useI18n().t.common.pageNotFound}</h1>;
}

/**
 * The dashboard app: its routes, all shown inside the dashboard layout.
 */
export default function App() {
  return (
    // The app is served under /dashboard (the landing page is at /), so every route and link
    // below is relative to that.
    <BrowserRouter basename="/dashboard">
      <Routes>
        {/* No path: it only wraps the pages, which render in its <Outlet />. */}
        <Route element={<DashboardLayout />}>
          <Route index element={<HomePage />} />
          <Route path="webhook-events" element={<WebhookEventsPage />} />
          <Route path="webhook-events/new" element={<PublishEventPage />} />
          <Route path="webhook-events/:id" element={<WebhookEventPage />} />
          {/* The group has no page of its own. replace: Back doesn't return to the redirect. */}
          <Route
            path="ledger-accounts"
            element={<Navigate to="/ledger-accounts/merchants" replace />}
          />
          <Route path="ledger-accounts/merchants" element={<MerchantsPage />} />
          <Route path="ledger-accounts/merchants/:merchantId" element={<MerchantPage />} />
          <Route path="ledger-accounts/transactions" element={<LedgerTransactionsPage />} />
          <Route path="ledger-accounts/dead-letter" element={<DeadLettersPage />} />
          <Route path="ledger-accounts/dead-letter/:id" element={<DeadLetterPage />} />
          <Route path="ledger-accounts/transactions/:id" element={<LedgerTransactionPage />} />
          <Route path="copilot" element={<CopilotPage />} />
          <Route path="copilot/:conversationId" element={<CopilotPage />} />
          <Route path="services-health" element={<ServicesHealthPage />} />
          <Route path="*" element={<PageNotFound />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
