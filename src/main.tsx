import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/alegreya/400.css';
import '@fontsource/alegreya/400-italic.css';
import '@fontsource/alegreya/500.css';
import '@fontsource/alegreya-sc/400.css';
import '@fontsource/alegreya-sc/500.css';
import '@fontsource/alegreya-sc/700.css';
import './styles.css';
import App from './App';

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js');
}

// A phone keeps the installed app open for days. When it comes back to the front, ask the server
// (past every cache) which bundle is current; if it isn't this one, reload. Edits are saved locally first.
if (import.meta.env.PROD) {
  const mine = (document.querySelector('script[type="module"][src]') as HTMLScriptElement | null)?.src;
  const check = async () => {
    if (document.visibilityState !== 'visible' || !mine) return;
    try {
      const html = await (await fetch(import.meta.env.BASE_URL, { cache: 'no-store' })).text();
      const m = html.match(/<script[^>]+type="module"[^>]+src="([^"]+)"/);
      if (m && new URL(m[1], location.href).href !== mine) location.reload();
    } catch { /* offline: keep what we have */ }
  };
  document.addEventListener('visibilitychange', check);
  check();
}
