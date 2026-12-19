import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import * as store from './lib/store.js';
import { loadStoredFonts } from './lib/fonts.js';
import './styles/app.css';

document.documentElement.lang = 'ar';
document.documentElement.dir = 'rtl';

store.boot().then(() => {
  const theme = store.getState().plain.theme;
  const dark = theme === 'dark' || (theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
});
loadStoredFonts();

createRoot(document.getElementById('root')).render(<App />);

// العمل دون إنترنت: عامل الخدمة يخزّن ملفات التطبيق فقط (لا بيانات)
if ('serviceWorker' in navigator && import.meta.env.PROD && !import.meta.env.VITE_SINGLE) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}
