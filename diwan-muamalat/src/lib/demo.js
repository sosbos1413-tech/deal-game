// بيانات تجريبية للتجربة فقط: كل سجل يحمل demo: true ويُحذف بزر واحد.
// الأرقام والأسماء هنا وهمية وموسومة «تجريبي»، ولا تدخل أي خطاب إلا إذا اختارها المستخدم.
import * as store from './store.js';
import { todayIso, addDays } from './hijri.js';
import { uid } from './digits.js';
import { newNode } from './model.js';

const h = (iso, shiftDays = 0) => addDays(iso, shiftDays);

export async function addDemo() {
  const t = todayIso();

  const eg = await store.save('office', {
    name: 'مكتب مصر', country: 'مصر', directorName: '', directorTitle: 'مدير مكتب مصر', prefix: '٣٥١',
    notes: 'بيانات تجريبية — اسم المدير يُعبّأ من الأصل.', demo: true,
  });
  const sd = await store.save('office', {
    name: 'مكتب السودان', country: 'السودان', directorName: '', directorTitle: 'ممثل مكتب الرابطة في السودان', prefix: '',
    notes: 'بيانات تجريبية.', demo: true,
  });

  const base1 = { ...newNode(true, 'minutes'), title: 'محضر لجنة المكاتب (تجريبي)', number: '١٧٩٧/٨٨/٤٨', date: h(t, -17), from: 'لجنة المكاتب', amount: 12500, currency: 'ريال', names: [{ role: 'المؤجر', name: 'شركة النيل العقارية' }], summary: 'توصية بتجديد عقد مقر مكتب مصر لسنة.' };
  const contract = { ...newNode(false, 'contract'), title: 'عقد الإيجار الحالي', number: '٣٥١/٢٢٠/٤٨', date: h(t, -24), from: 'مكتب مصر', amount: 12500, currency: 'ريال', names: [{ role: 'المؤجر', name: 'شركة النيل العقاريه' }], summary: 'صورة العقد المنتهي.' };
  const budget = { ...newNode(false, 'budget'), title: 'رد الميزانية', number: '٩٤/٣٣/٤٨', date: h(t, -4), from: 'الإدارة المالية', amount: 12000, currency: 'ريال', refNumber: '١٧٩٧/٨٨/٤٧', summary: 'الاعتماد المتاح في البند.' };

  const tx1 = await store.save('tx', {
    number: '١٢٠٤', inNumber: '٣٠٨/٤٥٥/٤٨', inDate: h(t, -15), subject: 'تجديد عقد إيجار مقر مكتب مصر (تجريبي)',
    officeId: eg.id, party: '', stage: 'deputy', awaitingFrom: '', notes: 'المؤجر يطلب الرد قبل نهاية العقد.',
    attachments: [], chain: [base1, contract, budget], demo: true,
    movements: [
      { id: uid(), date: h(t, -15), text: 'وصلت المعاملة', stage: 'arrived' },
      { id: uid(), date: h(t, -12), text: 'أُعدّت مذكرة للوكيل', stage: 'preparing' },
      { id: uid(), date: h(t, -9), text: 'رُفعت للوكيل', stage: 'deputy' },
    ],
  });
  await store.save('tx', {
    number: '١٢١١', inNumber: '٤١٢/٤٥٥/٤٨', inDate: h(t, -3), subject: 'تجديد تصريح مزاولة نشاط مكتب السودان (تجريبي)',
    officeId: sd.id, stage: 'preparing', notes: '', attachments: [], demo: true,
    chain: [{ ...newNode(true, 'incoming'), title: 'خطاب المكتب', number: '٧٧/٤٨', date: h(t, -6), from: 'مكتب السودان' }],
    movements: [{ id: uid(), date: h(t, -3), text: 'وصلت المعاملة', stage: 'arrived' }, { id: uid(), date: h(t, -1), text: 'بدأ الإعداد', stage: 'preparing' }],
  });
  await store.save('tx', {
    number: '١١٨٩', inNumber: '٢٩٠/٤٥٥/٤٨', inDate: h(t, -20), subject: 'رسوم تأشيرات منسوبي مكتب مصر (تجريبي)',
    officeId: eg.id, stage: 'awaiting', awaitingFrom: 'الإدارة المالية', notes: '', attachments: [], demo: true,
    chain: [{ ...newNode(true, 'incoming'), title: 'خطاب المكتب', number: '٣٥١/٢٠٤/٤٨', date: h(t, -24), from: 'مكتب مصر', amount: 8400, currency: 'ريال' }],
    movements: [{ id: uid(), date: h(t, -20), text: 'وصلت المعاملة', stage: 'arrived' }, { id: uid(), date: h(t, -10), text: 'أُحيلت للإدارة المالية', stage: 'awaiting' }],
  });
  await store.save('tx', {
    number: '١١٧٥', inNumber: '٢٦١/٤٥٥/٤٨', inDate: h(t, -30), subject: 'اعتماد التقرير الربعي لمكتب السودان (تجريبي)',
    officeId: sd.id, stage: 'done', notes: '', attachments: [], demo: true,
    chain: [{ ...newNode(true, 'incoming'), title: 'التقرير الربعي', number: '٥١/٤٨', date: h(t, -33), from: 'مكتب السودان' }],
    movements: [{ id: uid(), date: h(t, -30), text: 'وصلت المعاملة', stage: 'arrived' }, { id: uid(), date: h(t, -2), text: 'أُنجزت: أُبلغ المكتب بالاعتماد', stage: 'done' }],
  });
  await store.save('tx', {
    number: '١٢٢٠', inNumber: '', inDate: t, subject: 'طلب صيانة مقر مكتب مصر (تجريبي)',
    officeId: eg.id, stage: 'arrived', notes: '', attachments: [], demo: true,
    chain: [{ ...newNode(true, 'incoming'), title: 'خطاب المكتب' }],
    movements: [{ id: uid(), date: t, text: 'وصلت المعاملة', stage: 'arrived' }],
  });

  await store.save('alert', { title: 'نهاية عقد إيجار مقر مكتب مصر', kind: 'contract', due: h(t, 2), officeId: eg.id, txId: tx1.id, remindDays: 30, notes: '', done: false, demo: true });
  await store.save('alert', { title: 'نهاية تصريح مكتب السودان', kind: 'permit', due: h(t, 12), officeId: sd.id, remindDays: 30, notes: '', done: false, demo: true });
  await store.save('alert', { title: 'سداد رسوم البلدية لمكتب مصر', kind: 'fees', due: h(t, 25), officeId: eg.id, remindDays: 7, notes: '', done: false, demo: true });
  await store.save('alert', { title: 'اجتماع لجنة المكاتب', kind: 'meeting', due: h(t, 1), remindDays: 1, notes: '', done: false, demo: true });

  await store.save('letter', {
    recipient: 'deputy', officeId: null, addressee: 'سعادة وكيل المكاتب والمراكز الخارجية', txId: tx1.id,
    number: '', date: null, attachCount: 2, subject: 'تجديد عقد إيجار مقر مكتب مصر',
    body: 'إشارة إلى محضر لجنة المكاتب رقم ١٧٩٧\u200F/\u200F٨٨\u200F/\u200F٤٨، الوارد برقم ٣٠٨\u200F/\u200F٤٥٥\u200F/\u200F٤٨، بشأن تجديد عقد إيجار مقر مكتب مصر بمبلغ ١٢٥٠٠ ريال لمدة سنة.\nوقد أفادت الإدارة المالية بأن الاعتماد المتاح ١٢٬٠٠٠ ريال، ومرفق لسعادتكم صورة المحضر والعقد.',
    copies: [], status: 'draft', audit: null, demo: true,
  });
}

export async function removeDemo() {
  const s = store.getState();
  for (const kind of store.KINDS) {
    for (const rec of Object.values(s[kind])) if (rec.demo) await store.remove(kind, rec.id);
  }
}

export function hasDemo(state) {
  return store.KINDS.some((k) => Object.values(state[k]).some((r) => r.demo));
}
