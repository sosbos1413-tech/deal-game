// قائمة التدقيق قبل التوقيع، وتعارضات سلسلة السوابق.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { auditLetter, applyFixes } from '../src/lib/audit.js';
import { chainConflicts } from '../src/lib/conflicts.js';
import { DEFAULT_SETTINGS } from '../src/lib/store.js';
import { newNode } from '../src/lib/model.js';
import { newLetter } from '../src/lib/letters.js';
import { show, stripMarks } from '../src/lib/digits.js';

const eg = { id: 'eg', name: 'مكتب مصر', country: 'مصر', directorTitle: 'مدير مكتب مصر', prefix: '٣٥١' };
const sd = { id: 'sd', name: 'مكتب السودان', country: 'السودان', directorTitle: 'ممثل مكتب الرابطة في السودان' };
const tx = {
  id: 't1', number: '١٢٠٤', subject: 'تجديد عقد إيجار مقر مكتب مصر', inNumber: '٣٠٨/٤٥٥/٤٨', inDate: '2026-12-07',
  chain: [
    { ...newNode(true), id: 'n1', title: 'محضر', number: '١٧٩٧/٨٨/٤٨', date: '2026-12-05', amount: 12500, currency: 'ريال', names: [{ role: 'المؤجر', name: 'شركة النيل العقارية' }] },
    { ...newNode(false, 'contract'), id: 'n2', number: '٣٥١/٢٢٠/٤٨', date: '2026-11-29', amount: 12500, currency: 'ريال', names: [{ role: 'المؤجر', name: 'شركة النيل العقاريه' }] },
    { ...newNode(false, 'budget'), id: 'n3', number: '٩٤/٣٣/٤٨', date: '2026-12-15', amount: 12000, currency: 'ريال', refNumber: '١٧٩٧/٨٨/٤٧' },
  ],
};
const ctx = { settings: DEFAULT_SETTINGS, offices: { eg, sd }, txs: { t1: tx }, today: '2026-12-18' };
const clean = (over = {}) => newLetter({
  recipient: 'deputy', txId: 't1', number: '٤٠٠/٨٨/٤٨', date: '2026-12-18', attachCount: 2,
  subject: 'تجديد عقد إيجار مقر مكتب مصر',
  body: show('إشارة إلى محضر لجنة المكاتب رقم ١٧٩٧/٨٨/٤٨ وتاريخ ٢٥/٦/١٤٤٨هـ، الوارد برقم ٣٠٨/٤٥٥/٤٨ وتاريخ ٢٧/٦/١٤٤٨هـ، بشأن تجديد عقد إيجار مقر مكتب مصر بمبلغ ١٢٬٥٠٠ ريال لمدة سنة.\nومرفق لسعادتكم صورة المحضر والعقد.'),
  ...over,
});
const has = (r, re) => r.issues.some((x) => re.test(x.reason));

test('التدقيق يكتشف الإملاء والهمزات', () => {
  const r = auditLetter(clean({ body: clean().body + '\nونأمل الاطلاع على الاجراءات المتخذة الى تاريخه.' }), ctx);
  const spell = r.issues.filter((x) => x.cat === 'spell');
  assert.ok(spell.some((x) => x.from === 'الاجراءات' && x.to === 'الإجراءات'));
  assert.ok(spell.some((x) => x.from === 'الى' && x.to === 'إلى'));
  assert.equal(r.ready, false);
});

test('التدقيق يكتشف فاصل الآلاف ويصححه بموافقة المستخدم فقط', () => {
  const l = clean({ body: clean().body.replace('١٢٬٥٠٠', '١٢٥٠٠') });
  const r = auditLetter(l, ctx);
  const fix = r.issues.find((x) => x.from === '١٢٥٠٠');
  assert.ok(fix && fix.to === '١٢٬٥٠٠');
  assert.ok(stripMarks(l.body).includes('١٢٥٠٠'), 'التدقيق لا يغيّر شيئاً بنفسه');
  const fixed = applyFixes(l, [fix]);
  assert.ok(stripMarks(fixed.body).includes('١٢٬٥٠٠ ريال'));
  assert.ok(stripMarks(fixed.body).includes('رقم ١٧٩٧/٨٨/٤٨'), 'الأرقام الأخرى لم تتغير');
});

test('التدقيق يطابق رقم الوارد مع المعاملة', () => {
  const r = auditLetter(clean({ body: show(stripMarks(clean().body).replace('٣٠٨/٤٥٥/٤٨', '٣٠٨/٤٥٥/٤٧')) }), ctx);
  const hit = r.issues.find((x) => x.cat === 'refs' && x.severity === 'error');
  assert.ok(hit, JSON.stringify(r.issues.map((x) => x.reason)));
  assert.equal(hit.from, '٣٠٨/٤٥٥/٤٧');
  assert.equal(hit.to, '٣٠٨/٤٥٥/٤٨');
});

test('التدقيق يكتشف تكرار صيغة يضيفها القالب', () => {
  const r = auditLetter(clean({ body: 'السلام عليكم ورحمة الله وبركاته، وبعد..\n' + clean().body }), ctx);
  assert.ok(has(r, /يضيفه القالب تلقائياً/));
});

test('التدقيق ينبه على مواضع (....) والمرفقات غير المحددة', () => {
  const r = auditLetter(clean({ number: '', attachCount: null }), ctx);
  assert.ok(r.issues.some((x) => x.cat === 'dots'));
  assert.equal(r.ready, false);
});

test('التدقيق ينبه على تعارض لم يُحسم في سلسلة السوابق', () => {
  const r = auditLetter(clean(), ctx);
  assert.ok(r.issues.some((x) => x.where === 'سلسلة السوابق'));
});

test('خطاب سليم بلا سلسلة متعارضة: جاهز للتوقيع', () => {
  const okTx = { ...tx, chain: [tx.chain[0]] };
  const r = auditLetter(clean(), { ...ctx, txs: { t1: okTx } });
  assert.deepEqual(r.issues.filter((x) => x.severity !== 'info').map((x) => x.reason), []);
  assert.equal(r.ready, true);
});

test('تعارضات السلسلة: المبلغ والرقم القريب واختلاف كتابة الاسم', () => {
  const c = chainConflicts(tx);
  const types = c.map((x) => x.type);
  assert.ok(types.includes('amount'));
  assert.ok(types.includes('number'));
  assert.ok(c.some((x) => /اختلاف في كتابة اسم/.test(x.title)));
  const amount = c.find((x) => x.type === 'amount');
  assert.equal(amount.detail.split('\n').length, 3);
  assert.ok(amount.detail.includes('١٢٬٥٠٠ ريال') && amount.detail.includes('١٢٬٠٠٠ ريال'));
});

test('تعديل مقصود في المبلغ لا يُعد تعارضاً', () => {
  const t2 = { ...tx, chain: tx.chain.map((n) => (n.id === 'n3' ? { ...n, amountChange: true, refNumber: '' } : n)).map((n) => ({ ...n, names: [] })) };
  assert.deepEqual(chainConflicts(t2), []);
});

test('التدقيق يكتشف تاريخ إحالة لا يطابق السجل', () => {
  const r = auditLetter(clean({ body: show(stripMarks(clean().body).replace('٢٥/٦/١٤٤٨هـ', '٥/٦/١٤٤٨هـ')) }), { ...ctx, txs: { t1: { ...tx, chain: [tx.chain[0]] } } });
  assert.ok(r.issues.some((x) => /في السجل/.test(x.reason)));
  assert.equal(r.ready, false);
});
