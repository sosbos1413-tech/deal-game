// إشعارات الجوال: تُعرض محلياً فقط، ولا خادم ولا دفع من الخارج.
import { todayIso, daysBetween } from './hijri.js';
import { toAr } from './digits.js';
import { openAlerts } from './derive.js';
import { staleTxs } from './model.js';
import * as store from './store.js';
import { scheduleDates } from './derive.js';

export function notifySupported() {
  return 'Notification' in window && 'serviceWorker' in navigator;
}

export async function askPermission() {
  if (!notifySupported()) return 'unsupported';
  if (Notification.permission === 'granted') return 'granted';
  return Notification.requestPermission();
}

async function show(title, body, tag) {
  const reg = await navigator.serviceWorker?.getRegistration();
  const opts = { body, tag, dir: 'rtl', lang: 'ar', icon: 'icons/icon-192.png', badge: 'icons/icon-192.png' };
  if (reg) return reg.showNotification(title, opts);
  return new Notification(title, opts);
}

/** يُستدعى عند الفتح: ينبّه مرة واحدة في اليوم لكل مهلة عاجلة أو معاملة بلا رد. */
export async function checkAndNotify(state) {
  const s = state.settings;
  if (!s.notify || !notifySupported() || Notification.permission !== 'granted') return;
  const today = todayIso();
  const notified = { ...(s.notified || {}) };
  const due = [];
  for (const a of openAlerts(state.alert)) {
    const left = daysBetween(today, a.due);
    if (left <= s.urgentDays && notified['a:' + a.id] !== today) {
      due.push({ key: 'a:' + a.id, text: left < 0 ? `فات موعد: ${a.title}` : left === 0 ? `ينتهي اليوم: ${a.title}` : `بعد ${toAr(left)} أيام: ${a.title}` });
    }
  }
  for (const t of staleTxs(state.tx, s.waitDays, today)) {
    if (notified['s:' + t.id] !== today) due.push({ key: 's:' + t.id, text: `بلا رد منذ أسبوع: معاملة ${toAr(t.number || '')}` });
  }
  if (!due.length) return;
  const body = s.notifyDetails
    ? due.slice(0, 4).map((x) => x.text).join('\n') + (due.length > 4 ? `\nو${toAr(due.length - 4)} غيرها` : '')
    : `لديك ${toAr(due.length)} ${due.length > 2 && due.length < 11 ? 'تنبيهات' : 'تنبيه'} عاجلة — افتح الديوان`;
  await show('ديوان المعاملات', body, 'diwan-' + today);
  for (const x of due) notified[x.key] = today;
  // تنظيف المفاتيح القديمة
  for (const k of Object.keys(notified)) if (notified[k] < today) delete notified[k];
  await store.saveSettings({ notified });
}

/** تنبيه الخلفية (أندرويد/كروم عند تثبيت التطبيق): يحفظ تواريخ فقط بلا عناوين. */
export async function syncBackground(state) {
  await store.writeSchedule(scheduleDates(state).map((x) => x.due));
  if (!state.settings.bgNotify) return false;
  try {
    const reg = await navigator.serviceWorker?.ready;
    if (!reg?.periodicSync) return false;
    const st = await navigator.permissions.query({ name: 'periodic-background-sync' });
    if (st.state !== 'granted') return false;
    await reg.periodicSync.register('diwan-daily', { minInterval: 12 * 60 * 60 * 1000 });
    return true;
  } catch {
    return false;
  }
}

/** ملف تقويم لموعد واحد: بطلب صريح من المستخدم. */
export function alertIcs(alert, extra = '') {
  const d = alert.due.replace(/-/g, '');
  const next = new Date(Date.UTC(+alert.due.slice(0, 4), +alert.due.slice(5, 7) - 1, +alert.due.slice(8, 10) + 1));
  const d2 = next.toISOString().slice(0, 10).replace(/-/g, '');
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const esc = (s) => String(s || '').replace(/([,;\\])/g, '\\$1').replace(/\n/g, '\\n');
  const alarms = [...new Set([alert.remindDays || 7, 3, 1])].filter((n) => n > 0)
    .map((n) => `BEGIN:VALARM\r\nACTION:DISPLAY\r\nDESCRIPTION:${esc(alert.title)}\r\nTRIGGER:-P${n}D\r\nEND:VALARM\r\n`).join('');
  return 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//diwan-muamalat//AR\r\nCALSCALE:GREGORIAN\r\n'
    + `BEGIN:VEVENT\r\nUID:${alert.id}@diwan\r\nDTSTAMP:${stamp}\r\nDTSTART;VALUE=DATE:${d}\r\nDTEND;VALUE=DATE:${d2}\r\n`
    + `SUMMARY:${esc(alert.title)}\r\n${extra ? `DESCRIPTION:${esc(extra)}\r\n` : ''}${alarms}END:VEVENT\r\nEND:VCALENDAR\r\n`;
}
