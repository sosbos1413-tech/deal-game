// اختبارات الأساس: الأرقام والاتجاه، التاريخ الهجري، أسماء الملفات، القوالب والموقّعون.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toAr, toLatin, bidiFix, show, stripMarks, fmtNum, parseAmount, safeFileName, fixEditing, RLM, normRef } from '../src/lib/digits.js';
import { isoToHijri, hijriToIso, fmtHijri, relDays } from '../src/lib/hijri.js';
import { composeLetter, newLetter, referenceParagraph, exportName, OPENING, CLOSING, DEPUTY_REQUEST } from '../src/lib/letters.js';
import { DEFAULT_SETTINGS } from '../src/lib/store.js';
import { newNode } from '../src/lib/model.js';

test('الأرقام هندية دائماً', () => {
  assert.equal(toAr('1797/88/48'), '١٧٩٧/٨٨/٤٨');
  assert.equal(toLatin('١٤٤٨'), '1448');
  assert.equal(toAr('1۲3'), '١٢٣'); // الفارسية أيضاً
});

test('فاصل الآلاف «٬» والعشري «٫»', () => {
  assert.equal(fmtNum(12500), '١٢٬٥٠٠');
  assert.equal(fmtNum(1234567.5), '١٬٢٣٤٬٥٦٧٫٥');
  assert.equal(fmtNum(999), '٩٩٩');
  assert.equal(fmtNum(''), '(....)');
  assert.equal(parseAmount('١٢٬٥٠٠'), 12500);
  assert.equal(parseAmount('12,500.75'), 12500.75);
  assert.equal(parseAmount(''), null);
});

test('الاتجاه على الشاشة: RLM حول كل شرطة بين رقمين، والتخزين بالترتيب الرسمي', () => {
  const s = show('رقم 1797/88/48 وتاريخ 26/6/1448هـ');
  assert.equal(s, `رقم ١٧٩٧${RLM}/${RLM}٨٨${RLM}/${RLM}٤٨ وتاريخ ٢٦${RLM}/${RLM}٦${RLM}/${RLM}١٤٤٨هـ`);
  assert.equal(stripMarks(s), 'رقم ١٧٩٧/٨٨/٤٨ وتاريخ ٢٦/٦/١٤٤٨هـ'); // الترتيب الرسمي محفوظ
  assert.equal(bidiFix(s), s); // لا تتضاعف العلامات
  assert.equal(bidiFix('و/أو'), 'و/أو'); // الشرطة بين الحروف لا تُمس
});

test('التحرير يحفظ موضع المؤشر بعد إضافة العلامات', () => {
  const r = fixEditing('١٧٩٧/٨٨', 7);
  assert.equal(stripMarks(r.value), '١٧٩٧/٨٨');
  assert.equal(r.caret, r.value.length);
  const mid = fixEditing('١٧٩٧/٨٨', 5); // بعد الشرطة
  assert.equal(stripMarks(mid.value.slice(0, mid.caret)), '١٧٩٧/');
});

test('مقارنة الأرقام المرجعية بصرف النظر عن نوع الأرقام والعلامات', () => {
  assert.equal(normRef('١٧٩٧‏/‏٨٨/٤٨'), normRef('1797/88/48'));
});

test('اسم الملف: حروف وأرقام ومسافات و . _ - فقط', () => {
  assert.equal(safeFileName('مذكرة: معاملة ٣٠٨/٤٥٥/٤٨ <تجربة>', 'doc'), 'مذكرة معاملة ٣٠٨-٤٥٥-٤٨ تجربة.doc');
  assert.match(safeFileName('a\u200Fb*?"|\\', 'docx'), /^[\p{L}\p{N} ._-]+\.docx$/u);
  assert.equal(safeFileName('', 'doc'), 'ملف.doc');
});

test('الهجري بتقويم أم القرى والترتيب الرسمي يوم/شهر/سنةهـ', () => {
  assert.deepEqual(isoToHijri('2026-12-18'), { d: 9, m: 7, y: 1448 });
  assert.equal(hijriToIso(9, 7, 1448), '2026-12-18');
  assert.equal(hijriToIso(1, 1, 1448), (() => { const iso = hijriToIso(1, 1, 1448); assert.deepEqual(isoToHijri(iso), { d: 1, m: 1, y: 1448 }); return iso; })());
  assert.equal(stripMarks(fmtHijri('2026-12-18')), '٩/٧/١٤٤٨هـ');
  assert.equal(fmtHijri(null), '(....)');
  assert.equal(relDays('2026-12-15', '2026-12-18'), 'منذ ٣ أيام');
  assert.equal(relDays('2026-12-20', '2026-12-18'), 'بعد يومين');
});

test('ذهاب وإياب هجري لكل أيام سنة كاملة', () => {
  let iso = '2026-06-16';
  for (let i = 0; i < 360; i++) {
    const h = isoToHijri(iso);
    assert.equal(hijriToIso(h.d, h.m, h.y), iso, iso);
    const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + 1); iso = d.toISOString().slice(0, 10);
  }
});

const settings = DEFAULT_SETTINGS;

test('مذكرة للوكيل: قالب «لمخاطبة وكيل المكاتب والمراكز الخارجية» يوقعها المدير العام، وتنتهي بطلب التوجيه', () => {
  const m = composeLetter(newLetter({ recipient: 'deputy', subject: 'تجديد عقد', body: 'نص' }), { settings });
  assert.equal(m.template.name, 'لمخاطبة وكيل المكاتب والمراكز الخارجية');
  assert.equal(m.template.format, 'doc');
  assert.equal(m.title, 'مذكرة');
  assert.equal(m.signer.title, 'المدير العام المكلف');
  assert.equal(m.signer.name, 'عبد المجيد بن متعب الغفيري');
  assert.equal(m.request, DEPUTY_REQUEST);
  assert.equal(DEPUTY_REQUEST, 'آمل التكرم بالاطلاع والتوجيه بما ترونه مناسباً.');
  assert.equal(m.opening, 'السلام عليكم ورحمة الله وبركاته، وبعد..');
  assert.equal(m.closing, 'وتفضلوا بقبول تحياتي وتقديري،،،');
  assert.equal(OPENING, m.opening); assert.equal(CLOSING, m.closing);
});

test('خطاب إدارة أو مكتب: «لمخاطبة الإدارات» docx بتوقيع المدير العام', () => {
  for (const recipient of ['dept', 'office']) {
    const m = composeLetter(newLetter({ recipient }), { settings });
    assert.equal(m.template.name, 'لمخاطبة الإدارات');
    assert.equal(m.template.format, 'docx');
    assert.equal(m.signer.name, 'عبد المجيد بن متعب الغفيري');
    assert.equal(m.request, null);
  }
});

test('من الوكيل إلى الوكالات ونائب الأمين ومساعده والمكتب التنفيذي: «لمخاطبات الوكالات» doc بتوقيع الوكيل', () => {
  for (const recipient of ['agency', 'vice', 'assistant', 'exec']) {
    const m = composeLetter(newLetter({ recipient, addressee: '' }), { settings });
    assert.equal(m.template.name, 'لمخاطبات الوكالات', recipient);
    assert.equal(m.template.format, 'doc');
    assert.equal(m.signer.title, 'وكيل المكاتب والمراكز الخارجية');
    assert.equal(m.signer.name, 'حسام بن صديق خوجة');
  }
});

test('ما لا يُعرف يبقى (....) ولا يُخترع', () => {
  const m = composeLetter(newLetter({ recipient: 'dept', addressee: '' }), { settings });
  assert.equal(m.meta[0].value, '(....)');
  assert.equal(m.meta[1].value, '(....)');
  assert.equal(m.meta[2].value, '(....)');
  assert.equal(m.subject, '(....)');
  assert.equal(m.addressee, 'سعادة (....)');
  assert.deepEqual(m.paragraphs, ['(....)']);
  const p = stripMarks(referenceParagraph({ chain: [newNode(true)], subject: '' }));
  assert.equal(p, 'إشارة إلى محضر لجنة رقم (....) وتاريخ (....)، الوارد برقم (....) وتاريخ (....)، بشأن (....).');
});

test('أسطر الصورة للمطلوبين فقط وبالصيغة الرسمية', () => {
  const m = composeLetter(newLetter({ copies: ['نائب الأمين العام', ''] }), { settings });
  assert.deepEqual(m.copies, ['صورة لسعادة نائب الأمين العام سلمه الله،']);
  assert.deepEqual(composeLetter(newLetter(), { settings }).copies, []);
});

test('اسم الملف المصدَّر', () => {
  const name = exportName(newLetter({ recipient: 'deputy' }), { number: '1204' });
  assert.match(name, /^مذكرة - وكيل المكاتب والمراكز الخارجية - معاملة ١٢٠٤ - /);
});
