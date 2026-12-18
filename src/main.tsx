import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { App } from './App';

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Root mount element #root not found in index.html');
}

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

if (import.meta.env.PROD && window.isSecureContext && 'serviceWorker' in navigator) {
  void navigator.serviceWorker
    .register('/sw.js', { updateViaCache: 'none' })
    .then((reg) => {
      const checkUpdate = () => {
        if (reg.waiting && navigator.serviceWorker.controller)
          window.dispatchEvent(new Event('case-update'));
      };
      checkUpdate();
      reg.addEventListener('updatefound', () =>
        reg.installing?.addEventListener('statechange', () => setTimeout(checkUpdate, 0)),
      );
      return navigator.serviceWorker.ready;
    })
    .then(() => window.dispatchEvent(new Event('case-ready')))
    .catch(() => {});
}
