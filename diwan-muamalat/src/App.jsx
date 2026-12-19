import { useEffect, useRef } from 'react';
import * as store from './lib/store.js';
import { useRoute, go, back, resetDepth } from './lib/router.js';
import { urgentCount } from './lib/derive.js';
import { checkAndNotify, syncBackground } from './lib/notify.js';
import { ToastHost, ConfirmHost } from './components/ui.jsx';
import Icon from './components/Icon.jsx';
import Lock from './screens/Lock.jsx';
import Today from './screens/Today.jsx';
import TxList from './screens/TxList.jsx';
import TxDetail from './screens/TxDetail.jsx';
import TxForm from './screens/TxForm.jsx';
import Letters from './screens/Letters.jsx';
import LetterEditor from './screens/LetterEditor.jsx';
import Offices, { OfficeDetail, OfficeForm } from './screens/Offices.jsx';
import Alerts, { AlertDetail } from './screens/Alerts.jsx';
import Journal from './screens/Journal.jsx';
import Settings from './screens/Settings.jsx';
import { toAr } from './lib/digits.js';

const TABS = [
  { id: 'today', label: 'اليوم', icon: 'today' },
  { id: 'tx', label: 'المعاملات', icon: 'folder' },
  { id: 'letters', label: 'الخطابات', icon: 'letter' },
  { id: 'offices', label: 'المكاتب', icon: 'office' },
  { id: 'journal', label: 'المجلة', icon: 'journal' },
];
const TITLES = { today: 'اليوم', tx: 'المعاملات', letters: 'الخطابات', offices: 'المكاتب', journal: 'المجلة', alerts: 'التنبيهات', settings: 'الإعدادات' };

function useTheme(theme) {
  useEffect(() => {
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
      document.documentElement.dataset.theme = dark ? 'dark' : 'light';
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#2a0e16' : '#5e1a2b');
    };
    apply();
    const mq = matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener?.('change', apply);
    return () => mq.removeEventListener?.('change', apply);
  }, [theme]);
}

/** قفل تلقائي بعد مدة بلا استعمال، وعند العودة بعد غياب. */
function useAutoLock(open, minutes) {
  const last = useRef(Date.now());
  useEffect(() => {
    if (!open) return;
    const ms = (minutes || 5) * 60000;
    const touch = () => { last.current = Date.now(); };
    const check = () => { if (Date.now() - last.current > ms) store.lock(); };
    const vis = () => { if (document.visibilityState === 'visible') check(); else touch(); };
    const evs = ['pointerdown', 'keydown', 'scroll', 'touchstart'];
    evs.forEach((e) => window.addEventListener(e, touch, { passive: true }));
    document.addEventListener('visibilitychange', vis);
    const t = setInterval(check, 15000);
    return () => { evs.forEach((e) => window.removeEventListener(e, touch)); document.removeEventListener('visibilitychange', vis); clearInterval(t); };
  }, [open, minutes]);
}

function screenFor(r) {
  const [a, b, c] = r.parts;
  switch (a) {
    case 'tx':
      if (b === 'new') return { el: <TxForm key="new" />, title: 'معاملة جديدة', back: '/tx' };
      if (b && c === 'edit') return { el: <TxForm key={b} id={b} />, title: 'تعديل المعاملة', back: `/tx/${b}` };
      if (b) return { el: <TxDetail key={b} id={b} />, title: 'المعاملة', back: '/tx' };
      return { el: <TxList />, title: TITLES.tx };
    case 'letters':
      if (b) return { el: <LetterEditor key={b} id={b} />, title: 'الخطاب', back: '/letters' };
      return { el: <Letters />, title: TITLES.letters };
    case 'offices':
      if (b === 'new') return { el: <OfficeForm key="new" />, title: 'مكتب جديد', back: '/offices' };
      if (b && c === 'edit') return { el: <OfficeForm key={b} id={b} />, title: 'تعديل المكتب', back: `/offices/${b}` };
      if (b) return { el: <OfficeDetail key={b} id={b} />, title: 'ملف المكتب', back: '/offices' };
      return { el: <Offices />, title: TITLES.offices };
    case 'alerts':
      if (b) return { el: <AlertDetail key={b} id={b} />, title: 'تنبيه', back: '/alerts', tab: 'today' };
      return { el: <Alerts />, title: TITLES.alerts, back: '/today', tab: 'today' };
    case 'journal': return { el: <Journal />, title: TITLES.journal };
    case 'settings': return { el: <Settings />, title: TITLES.settings, back: '/today', tab: null };
    default: return { el: <Today />, title: TITLES.today };
  }
}

export default function App() {
  const state = store.useApp();
  const route = useRoute();
  useTheme(state.plain.theme);
  useAutoLock(state.phase === 'open', state.settings.autoLockMin);

  useEffect(() => {
    if (state.phase !== 'open') return;
    resetDepth();
    checkAndNotify(state).catch(() => {});
    syncBackground(state).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.phase]);

  useEffect(() => {
    if (state.phase === 'open') syncBackground(state).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.alert, state.tx]);

  if (state.phase === 'boot') return <div className="lock" />;
  if (state.phase !== 'open') return (<><Lock /><ConfirmHost /><ToastHost /></>);

  const scr = screenFor(route);
  const tab = scr.tab === undefined ? route.tab : scr.tab;
  const urgent = urgentCount(state);

  return (
    <div className="app">
      {!state.persistent && <div className="preview-banner">وضع المعاينة: البيانات لا تُحفظ بعد الإغلاق</div>}
      <header className="top">
        {scr.back && <button className="icon-btn" onClick={() => back(scr.back)} aria-label="رجوع"><Icon name="back" /></button>}
        <h1>{scr.title}{route.tab === 'today' && !scr.back && <span className="sub">ديوان المعاملات</span>}</h1>
        <button className="icon-btn" onClick={() => go('/alerts')} aria-label="التنبيهات">
          <Icon name="bell" />{urgent > 0 && <span className="badge-dot">{toAr(urgent)}</span>}
        </button>
        <button className="icon-btn" onClick={() => go('/settings')} aria-label="الإعدادات"><Icon name="gear" /></button>
        <button className="icon-btn" onClick={() => store.lock()} aria-label="قفل"><Icon name="lock" /></button>
      </header>
      <main className="screen" key={route.path}>{scr.el}</main>
      <nav className="tabs" aria-label="التبويبات">
        {TABS.map((t) => (
          <button key={t.id} className="tab" aria-current={tab === t.id ? 'page' : undefined} onClick={() => go('/' + t.id)}>
            <Icon name={t.icon} />{t.label}
          </button>
        ))}
      </nav>
      <ConfirmHost />
      <ToastHost />
    </div>
  );
}
