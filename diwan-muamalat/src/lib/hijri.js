// التقويم الهجري (أم القرى) عبر Intl، دون أي خدمة خارجية.
import { toAr, RLM, PLACEHOLDER } from './digits.js';

export const HIJRI_MONTHS = [
  'محرم', 'صفر', 'ربيع الأول', 'ربيع الآخر', 'جمادى الأولى', 'جمادى الآخرة',
  'رجب', 'شعبان', 'رمضان', 'شوال', 'ذو القعدة', 'ذو الحجة',
];
export const GREG_MONTHS = [
  'يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
  'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر',
];
export const WEEKDAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

const DAY = 86400000;
let fmt;
function hijriFmt() {
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', {
      day: 'numeric', month: 'numeric', year: 'numeric', timeZone: 'UTC',
    });
  }
  return fmt;
}

export function isoToDate(iso) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return null;
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function dateToIso(dt) {
  return dt.toISOString().slice(0, 10);
}

/** تاريخ اليوم المحلي بصيغة ISO. */
export function todayIso(now = new Date()) {
  const y = now.getFullYear(), m = now.getMonth() + 1, d = now.getDate();
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function addDays(iso, n) {
  return dateToIso(new Date(isoToDate(iso).getTime() + n * DAY));
}

/** عدد الأيام من a إلى b (b - a). */
export function daysBetween(a, b) {
  const da = isoToDate(a), db = isoToDate(b);
  if (!da || !db) return null;
  return Math.round((db - da) / DAY);
}

export function isoToHijri(iso) {
  const dt = isoToDate(iso);
  if (!dt) return null;
  const parts = hijriFmt().formatToParts(dt);
  const get = (t) => Number(parts.find((p) => p.type === t)?.value);
  return { d: get('day'), m: get('month'), y: get('year') };
}

/** تحويل هجري (أم القرى) إلى ISO بالبحث حول تقدير تقريبي. */
export function hijriToIso(d, m, y) {
  d = Number(d); m = Number(m); y = Number(y);
  if (!d || !m || !y || m < 1 || m > 12 || d < 1 || d > 30 || y < 1300 || y > 1600) return null;
  // تقدير: بداية التقويم الهجري 16 يوليو 622م، والسنة 354.367 يوماً
  const approx = Date.UTC(622, 6, 16) + ((y - 1) * 354.367 + (m - 1) * 29.53 + (d - 1)) * DAY;
  for (let off = 0; off <= 45; off++) {
    for (const sign of off ? [1, -1] : [1]) {
      const iso = dateToIso(new Date(approx + sign * off * DAY));
      const h = isoToHijri(iso);
      if (h && h.d === d && h.m === m && h.y === y) return iso;
    }
  }
  return null; // اليوم غير موجود (مثل ٣٠ في شهر من ٢٩ يوماً)
}

/**
 * التاريخ الهجري بالترتيب الرسمي يوم/شهر/سنةهـ، بأرقام هندية.
 * withMarks: يضيف RLM حول الشرطات ليظهر صحيحاً على الشاشة.
 */
export function fmtHijri(iso, { withMarks = true, suffix = true } = {}) {
  const h = isoToHijri(iso);
  if (!h) return PLACEHOLDER;
  const sep = withMarks ? `${RLM}/${RLM}` : '/';
  return toAr(`${h.d}${sep}${h.m}${sep}${h.y}`) + (suffix ? 'هـ' : '');
}

export function fmtHijriLong(iso, { weekday = false } = {}) {
  const h = isoToHijri(iso);
  if (!h) return PLACEHOLDER;
  const wd = weekday ? WEEKDAYS[isoToDate(iso).getUTCDay()] + ' ' : '';
  return `${wd}${toAr(h.d)} ${HIJRI_MONTHS[h.m - 1]} ${toAr(h.y)}هـ`;
}

export function fmtGreg(iso) {
  const dt = isoToDate(iso);
  if (!dt) return PLACEHOLDER;
  return `${toAr(dt.getUTCDate())} ${GREG_MONTHS[dt.getUTCMonth()]} ${toAr(dt.getUTCFullYear())}م`;
}

/** «منذ ٣ أيام» / «اليوم» / «بعد يومين». */
export function relDays(iso, today = todayIso()) {
  const n = daysBetween(today, iso);
  if (n === null) return '';
  if (n === 0) return 'اليوم';
  if (n === -1) return 'أمس';
  if (n === 1) return 'غداً';
  const a = Math.abs(n);
  const unit = a === 2 ? 'يومين' : a <= 10 ? `${toAr(a)} أيام` : `${toAr(a)} يوماً`;
  return n < 0 ? `منذ ${unit}` : `بعد ${unit}`;
}

/** بداية الأسبوع (الأحد) لتاريخ ISO. */
export function weekStart(iso) {
  const dt = isoToDate(iso);
  return addDays(iso, -dt.getUTCDay());
}
