import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import './i18n';
import { App, AppFailed } from './app/App';
import { ErrorBoundary } from './components/ui/ErrorBoundary';
import { initPwa } from './pwa/register';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary fallback={() => <AppFailed />}>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);

initPwa();
