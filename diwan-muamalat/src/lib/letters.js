// القوالب واختيار الموقّع تلقائياً، وتركيب الخطاب في نموذج واحد يُعرض ويُصدَّر.
import { PLACEHOLDER, toAr, show, uid } from './digits.js';
import { fmtHijri, todayIso } from './hijri.js';
import { nodeKindLabel } from './model.js';

export const OPENING = 'السلام عليكم ورحمة الله وبركاته، وبعد..';
export const CLOSING = 'وتفضلوا بقبول تحياتي وتقديري،،،';
export const DEPUTY_REQUEST = 'آمل التكرم بالاطلاع والتوجيه بما ترونه مناسباً.';

export const TEMPLATES = {
  dept: {
    id: 'dept',
    name: 'لمخاطبة الإدارات',
    kindLabel: 'خطاب',
    signer: 'dg',
    format: 'docx',
    request: null,
  },
  deputy: {
    id: 'deputy',
    name: 'لمخاطبة وكيل المكاتب والمراكز الخارجية',
    kindLabel: 'مذكرة',
    signer: 'dg',
    format: 'doc',
    request: DEPUTY_REQUEST,
  },
  agency: {
    id: 'agency',
    name: 'لمخاطبات الوكالات',
    kindLabel: 'خطاب',
    signer: 'deputy',
    format: 'doc',
    request: null,
  },
};

/** الجهات: كل جهة تحدد القالب والموقّع والمخاطَب الافتراضي. */
export const RECIPIENTS = [
  { id: 'deputy', label: 'وكيل المكاتب والمراكز الخارجية', hint: 'مذكرة من الإدارة', template: 'deputy', addressee: 'سعادة وكيل المكاتب والمراكز الخارجية' },
  { id: 'office', label: 'مكتب خارجي', hint: 'خطاب من الإدارة', template: 'dept', addressee: null },
  { id: 'dept', label: 'إدارة', hint: 'خطاب من الإدارة', template: 'dept', addressee: 'سعادة ' + PLACEHOLDER },
  { id: 'agency', label: 'وكالة أخرى', hint: 'خطاب من الوكيل', template: 'agency', addressee: 'سعادة ' + PLACEHOLDER },
  { id: 'vice', label: 'نائب الأمين العام', hint: 'خطاب من الوكيل', template: 'agency', addressee: 'سعادة نائب الأمين العام' },
  { id: 'assistant', label: 'مساعد الأمين العام', hint: 'خطاب من الوكيل', template: 'agency', addressee: 'سعادة مساعد الأمين العام' },
  { id: 'exec', label: 'المكتب التنفيذي', hint: 'خطاب من الوكيل', template: 'agency', addressee: 'سعادة ' + PLACEHOLDER },
];
export const recipientOf = (id) => RECIPIENTS.find((r) => r.id === id) || RECIPIENTS[0];
export const templateOf = (letter) => TEMPLATES[recipientOf(letter.recipient).template];

export function defaultAddressee(recipientId, office) {
  const r = recipientOf(recipientId);
  if (r.id === 'office') return office?.directorTitle ? `سعادة ${office.directorTitle}` : 'سعادة ' + PLACEHOLDER;
  return r.addressee;
}

export function newLetter(extra = {}) {
  return {
    id: null,
    recipient: 'deputy',
    officeId: null,
    addressee: defaultAddressee('deputy'),
    txId: null,
    number: '',
    date: null,
    attachCount: null, // null = غير معروف، 0 = لا يوجد
    subject: '',
    body: '',
    copies: [],
    status: 'draft',
    audit: null,
    ...extra,
  };
}

/** فقرة الإشارة من سلسلة المعاملة: ما لا يُعرف يبقى (....). */
export function referenceParagraph(tx) {
  if (!tx) return '';
  const base = (tx.chain || []).find((n) => n.base) || {};
  const what = base.title || nodeKindLabel(base.kind);
  const num = base.number ? toAr(base.number) : PLACEHOLDER;
  const date = base.date ? fmtHijri(base.date) : PLACEHOLDER;
  const inNum = tx.inNumber ? toAr(tx.inNumber) : PLACEHOLDER;
  const inDate = tx.inDate ? fmtHijri(tx.inDate) : PLACEHOLDER;
  const subject = tx.subject?.trim() || PLACEHOLDER;
  return show(`إشارة إلى ${what} رقم ${num} وتاريخ ${date}، الوارد برقم ${inNum} وتاريخ ${inDate}، بشأن ${subject}.`);
}

export function splitParagraphs(body) {
  return String(body || '')
    .split(/\n\s*\n|\n/)
    .map((p) => p.trim())
    .filter(Boolean);
}

/**
 * النموذج المركّب للخطاب: كل ما يظهر في المعاينة ويُصدَّر.
 * النصوص بالترتيب الرسمي المنطقي، والأرقام هندية.
 */
export function composeLetter(letter, { settings, offices = {} }) {
  const t = templateOf(letter);
  const signer = settings.signers[t.signer];
  const office = letter.officeId ? offices[letter.officeId] : null;
  const attach = letter.attachCount === null || letter.attachCount === undefined || letter.attachCount === ''
    ? PLACEHOLDER
    : Number(letter.attachCount) === 0 ? 'لا يوجد' : toAr(letter.attachCount);
  const paragraphs = splitParagraphs(letter.body).map(show);
  return {
    template: t,
    org: settings.orgLines,
    meta: [
      { label: 'الرقم', value: letter.number ? show(letter.number) : PLACEHOLDER, kind: 'ref' },
      { label: 'التاريخ', value: letter.date ? fmtHijri(letter.date) : PLACEHOLDER, kind: 'date' },
      { label: 'المرفقات', value: attach, kind: 'text' },
    ],
    title: t.id === 'deputy' ? 'مذكرة' : '',
    subject: letter.subject?.trim() ? show(letter.subject.trim()) : PLACEHOLDER,
    addressee: show(letter.addressee?.trim() || defaultAddressee(letter.recipient, office) || PLACEHOLDER),
    honorific: settings.honorific || 'سلمه الله',
    opening: OPENING,
    paragraphs: paragraphs.length ? paragraphs : [PLACEHOLDER],
    request: t.request,
    closing: CLOSING,
    signer: { title: signer?.title || PLACEHOLDER, name: signer?.name || PLACEHOLDER },
    copies: (letter.copies || []).filter(Boolean).map((c) => `صورة لسعادة ${show(c)} ${settings.honorific || 'سلمه الله'}،`),
  };
}

/** كل نصوص النموذج بالترتيب (للتدقيق والبحث). */
export function modelTexts(m) {
  return [
    ...m.meta.map((x) => ({ where: x.label, text: x.value })),
    { where: 'الموضوع', text: m.subject },
    { where: 'المخاطَب', text: m.addressee },
    { where: 'الافتتاح', text: m.opening },
    ...m.paragraphs.map((p, i) => ({ where: `الفقرة ${toAr(i + 1)}`, text: p, para: i })),
    ...(m.request ? [{ where: 'طلب المذكرة', text: m.request }] : []),
    { where: 'الختام', text: m.closing },
    { where: 'الموقّع', text: `${m.signer.title} ${m.signer.name}` },
    ...m.copies.map((c, i) => ({ where: `الصورة ${toAr(i + 1)}`, text: c })),
  ];
}

/** بصمة بسيطة لمحتوى الخطاب: يتغير التدقيق إذا تغير المحتوى. */
export function letterHash(letter, settings) {
  const s = JSON.stringify([letter.recipient, letter.officeId, letter.addressee, letter.txId, letter.number, letter.date,
    letter.attachCount, letter.subject, letter.body, letter.copies, settings.signers, settings.orgLines, settings.honorific]);
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  return String(h >>> 0);
}

export function exportName(letter, tx) {
  const t = templateOf(letter);
  const parts = [t.kindLabel, recipientOf(letter.recipient).label];
  if (tx?.number) parts.push('معاملة ' + toAr(tx.number));
  else if (letter.subject) parts.push(letter.subject.slice(0, 40));
  parts.push(toAr(todayIso()));
  return parts.join(' - ');
}

export { uid };
