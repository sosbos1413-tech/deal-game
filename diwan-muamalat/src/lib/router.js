import { useEffect, useState } from 'react';

let depth = 0;

function parse(hash) {
  const path = (hash || '').replace(/^#/, '') || '/today';
  const [pathname, qs] = path.split('?');
  const parts = pathname.split('/').filter(Boolean);
  const query = Object.fromEntries(new URLSearchParams(qs || ''));
  return { path: pathname, parts, query, tab: parts[0] || 'today' };
}

export function useRoute() {
  const [hash, setHash] = useState(location.hash);
  useEffect(() => {
    const f = () => { setHash(location.hash); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', f);
    return () => window.removeEventListener('hashchange', f);
  }, []);
  return parse(hash);
}

export function go(path, { replace = false } = {}) {
  if (replace) {
    history.replaceState(null, '', '#' + path);
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  } else {
    depth++;
    location.hash = path;
  }
}

export function back(fallback = '/today') {
  if (depth > 0) { depth--; history.back(); } else go(fallback, { replace: true });
}

export function resetDepth() { depth = 0; }
