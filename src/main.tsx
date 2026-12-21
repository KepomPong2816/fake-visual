import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import { getBridge } from './services/bridge';

window.addEventListener('error', (event) => {
  const err = event.error instanceof Error ? event.error : undefined;
  getBridge().reportRendererError({
    source: 'window.error',
    message: event.message || err?.message || 'Unhandled window error',
    stack: err?.stack,
    context: event.filename ? `${event.filename}:${event.lineno}:${event.colno}` : undefined,
  });
});

window.addEventListener('unhandledrejection', (event) => {
  const reason = event.reason;
  if (reason instanceof Error) {
    getBridge().reportRendererError({
      source: 'unhandledrejection',
      message: reason.message || 'Unhandled promise rejection',
      stack: reason.stack,
    });
  } else {
    getBridge().reportRendererError({
      source: 'unhandledrejection',
      message: String(reason ?? 'Unhandled promise rejection'),
    });
  }
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
