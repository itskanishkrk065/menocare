import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { ToastProvider } from './components/shared/ToastProvider';
import { initThemeFromCache } from './utils/themeManager';
import './index.css';

initThemeFromCache();

if (typeof window !== 'undefined') {
  console.info(
    '%c🌿 MenoCare %c— Clear, compassionate menopause care.',
    'background:#1E4D44;color:#fff;padding:3px 8px;border-radius:999px;font-weight:600;',
    'color:#1E4D44;font-weight:500;'
  );
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <ToastProvider>
        <App />
      </ToastProvider>
    </ErrorBoundary>
  </React.StrictMode>
);
