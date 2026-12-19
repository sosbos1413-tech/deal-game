// الأرقام الهندية، واتجاه الأرقام المركّبة، وتطبيع النص العربي للمقارنة.

const AR = '٠١٢٣٤٥٦٧٨٩';
export const RLM = '\u200F';
export const PLACEHOLDER = '(....)';
export const THOUSANDS = '٬';
export const DECIMAL = '٫';

/** يحوّل كل الأرقام (اللاتينية والفارسية) إلى هندية. */
export function toAr(s) {
  return String(s ?? '')
    .replace(/[0-9]/g, (d) => AR[d.charCodeAt(0) - 48])
    .replace(/[۰-۹]/g, (d) => AR[d.charCodeAt(0) - 0x6f0]);
}

/** يحوّل الأرقام إلى لاتينية (للحساب والمقارنة فقط، لا للعرض). */
export function toLatin(s) {
  return String(s ?? '')
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0));
}

/** يحذف علامات الاتجاه الخفية. */
export function stripMarks(s) {
  return String(s ?? '').replace(/[\u200E\u200F\u061C\u202A-\u202E\u2066-\u2069]/g, '');
}

/**
 * يضع علامة RLM حول كل شرطة مائلة بين رقمين، فتظهر الأرقام المركّبة
 * بترتيبها الرسمي على الشاشة: ١٧٩٧/٨٨/٤٨ و ٢٦/٦/١٤٤٨هـ.
 * النص المخزّن يبقى بالترتيب الرسمي المنطقي (يوم/شهر/سنة، رقم/إدارة/سنة).
 */
export function bidiFix(s) {
  return String(s ?? '').replace(
    /([0-9٠-٩])[\u200E\u200F]*\/[\u200E\u200F]*(?=[0-9٠-٩])/g,
    `$1${RLM}/${RLM}`,
  );
}

/** للعرض: أرقام هندية + اتجاه صحيح. */
export function show(s) {
  return bidiFix(toAr(s));
}

/** يطبّق bidiFix على نص يُحرَّر مع الحفاظ على موضع المؤشر. */
export function fixEditing(value, caret) {
  const v = toAr(value);
  const c = caret ?? v.length;
  const nBefore = stripMarks(v.slice(0, c)).length;
  const fixed = bidiFix(stripMarks(v));
  // ضع المؤشر بعد العدد نفسه من الحروف الظاهرة (قبل أي علامة خفية تليها)
  let seen = 0, pos = 0;
  while (pos < fixed.length && seen < nBefore) {
    if (fixed[pos] !== RLM) seen++;
    pos++;
  }
  return { value: fixed, caret: pos };
}

/** رقم بفواصل آلاف هندية. */
export function fmtNum(n, decimals) {
  if (n === null || n === undefined || n === '' || Number.isNaN(Number(n))) return PLACEHOLDER;
  const num = Number(n);
  const fixed = decimals === undefined
    ? (Number.isInteger(num) ? String(Math.abs(num)) : Math.abs(num).toFixed(2).replace(/0+$/, '').replace(/\.$/, ''))
    : Math.abs(num).toFixed(decimals);
  const [int, frac] = fixed.split('.');
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ',').replace(/,/g, THOUSANDS);
  return (num < 0 ? '-' : '') + toAr(grouped) + (frac ? DECIMAL + toAr(frac) : '');
}

/** يقرأ مبلغاً كتبه المستخدم بأي أرقام وفواصل. */
export function parseAmount(s) {
  if (s === null || s === undefined) return null;
  const t = toLatin(stripMarks(String(s)))
    .replace(/[٬,\s]/g, '')
    .replace(/[٫]/g, '.');
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/** إزالة التشكيل والتطويل وتوحيد الهمزات والتاء المربوطة والياء: للمقارنة فقط. */
export function normalizeAr(s) {
  return toLatin(stripMarks(String(s ?? '')))
    .replace(/[\u064B-\u0652\u0670\u0640]/g, '')
    .replace(/[إأآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/عبد\s+ال/g, 'عبدال')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/** مقارنة أرقام مرجعية بصرف النظر عن نوع الأرقام والعلامات والمسافات. */
export function normRef(s) {
  return toLatin(stripMarks(String(s ?? ''))).replace(/\s+/g, '').replace(/[\\|]/g, '/');
}

/** اسم ملف آمن: حروف وأرقام ومسافات و . _ - فقط. */
export function safeFileName(s, ext) {
  const base = stripMarks(String(s ?? ''))
    .replace(/\//g, '-')
    .replace(/[^\p{L}\p{N} ._-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120) || 'ملف';
  return ext ? `${base}.${ext.replace(/[^a-z0-9]/gi, '')}` : base;
}

/** مسافة تحرير (Levenshtein) صغيرة للمقارنة التقريبية. */
export function editDistance(a, b) {
  a = String(a); b = String(b);
  const m = a.length, n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[n];
}

/** عدد النقاط المتبقية (....) أو (…) في نص. */
export function countPlaceholders(s) {
  const m = String(s ?? '').match(/\.{3,}|…/g);
  return m ? m.length : 0;
}

export function uid() {
  const b = crypto.getRandomValues(new Uint8Array(9));
  return Array.from(b, (x) => x.toString(36).padStart(2, '0')).join('').slice(0, 14);
}
