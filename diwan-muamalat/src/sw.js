// عامل الخدمة: يخزّن ملفات التطبيق للعمل دون إنترنت. لا يقرأ البيانات المشفّرة ولا يرسل شيئاً.
const VERSION = '__VERSION__';
const ASSETS = __ASSETS__;
const CACHE = 'diwan-' + VERSION;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('diwan-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    e.respondWith(caches.match('./index.html').then((r) => r || fetch(req)));
    return;
  }
  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req).then((res) => {
      // خطوط يضيفها المستخدم لاحقاً في مجلد fonts تُحفظ عند أول تحميل
      if (res.ok && url.pathname.includes('/fonts/')) {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(req, copy));
      }
      return res;
    })),
  );
});

// ——— تذكير الخلفية (حيث يدعمه المتصفح): تواريخ فقط بلا عناوين ———
const AR = '٠١٢٣٤٥٦٧٨٩';
const toAr = (n) => String(n).replace(/[0-9]/g, (d) => AR[d]);

function idb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open('diwan-muamalat');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
function idbGet(db, store, key) {
  return new Promise((res, rej) => {
    const t = db.transaction(store, 'readonly').objectStore(store).get(key);
    t.onsuccess = () => res(t.result);
    t.onerror = () => rej(t.error);
  });
}
function idbSet(db, store, key, val) {
  return new Promise((res, rej) => {
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).put(val, key);
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });
}

async function dailyCheck() {
  const db = await idb();
  const sched = await idbGet(db, 'plain', 'schedule');
  if (!sched || !sched.dates || !sched.dates.length) return;
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  if ((await idbGet(db, 'plain', 'bgNotified')) === today) return;
  const day = 86400000;
  const n = sched.dates.filter((d) => (Date.parse(d) - Date.parse(today)) / day <= (sched.urgentDays || 3)).length;
  if (!n) return;
  await self.registration.showNotification('ديوان المعاملات', {
    body: `لديك ${toAr(n)} ${n > 2 && n < 11 ? 'مواعيد تقترب أو تجاوزت' : 'موعد يقترب أو تجاوز'} — افتح الديوان`,
    dir: 'rtl', lang: 'ar', tag: 'diwan-bg', icon: 'icons/icon-192.png',
  });
  await idbSet(db, 'plain', 'bgNotified', today);
}

self.addEventListener('periodicsync', (e) => {
  if (e.tag === 'diwan-daily') e.waitUntil(dailyCheck());
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      const c = list[0];
      if (c) { c.focus(); return c.navigate ? c.navigate('./#/alerts') : null; }
      return self.clients.openWindow('./#/alerts');
    }),
  );
});
