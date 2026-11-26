import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles.css';
import { applyScale, loadScale } from './scale';

// Before the first render, so there's no jump in size.
applyScale(loadScale());

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Register the (network-only) service worker so the dashboard can be installed as an app.
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      /* installing as an app is optional; the page works without it */
    });
  });
}
