import type { ComponentType } from 'react';
import { createRoot } from 'react-dom/client';
import { CustomerReviewSkeleton } from './components/CustomerReviewSkeleton.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import './index.css';

// The public QR/NFC review page and the admin workspace are separate entry
// graphs: the review page must not download Firebase Auth or the admin API.
const CUSTOMER_ROUTE = /^\/(?:r|c|review|nfc)\/[^/?#]+/i;
const isCustomerRoute =
  typeof window !== 'undefined' && CUSTOMER_ROUTE.test(window.location.pathname);

const root = createRoot(document.getElementById('root')!);

const renderRoot = (Root: ComponentType) => {
  root.render(
    <ErrorBoundary>
      <Root />
    </ErrorBoundary>
  );
};

const handleLoadError = (err: unknown) => {
  console.error('[3DBYSD] Failed to load application shell:', err);
  root.render(
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, fontFamily: 'system-ui, sans-serif' }}>
      <div style={{ textAlign: 'center', maxWidth: 320 }}>
        <h1 style={{ fontSize: 16, fontWeight: 800, margin: '0 0 8px' }}>Unable to load 3DBYSD</h1>
        <p style={{ fontSize: 13, color: '#475569', margin: '0 0 16px' }}>
          A required script failed to download. Check your connection and try again.
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          style={{ padding: '10px 16px', borderRadius: 10, border: 0, background: '#1A73E8', color: '#fff', fontWeight: 700, cursor: 'pointer' }}
        >
          Reload
        </button>
      </div>
    </div>
  );
};

if (isCustomerRoute) {
  renderRoot(CustomerReviewSkeleton);
  void import('./customer/CustomerRoot')
    .then(({ CustomerRoot }) => renderRoot(CustomerRoot))
    .catch(handleLoadError);
} else {
  void import('./App.tsx')
    .then(({ default: App }) => renderRoot(App))
    .catch(handleLoadError);
}
