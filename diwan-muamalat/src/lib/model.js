// هيكل البيانات: معاملة، سابقة، خطاب، مرفق، مكتب، تنبيه.
import { uid } from './digits.js';
import { todayIso, daysBetween } from './hijri.js';

export const STAGES = [
  { id: 'arrived', label: 'وصلت', stamp: 'وارد' },
  { id: 'preparing', label: 'قيد الإعداد', stamp: 'قيد الإعداد' },
  { id: 'deputy', label: 'عند الوكيل', stamp: 'عند الوكيل' },
  { id: 'awaiting', label: 'ننتظر رداً من…', stamp: 'بانتظار رد' },
  { id: 'done', label: 'منجزة', stamp: 'منجز' },
];
export const stageOf = (id) => STAGES.find((s) => s.id === id) || STAGES[0];
export const stageLabel = (tx) =>
  tx.stage === 'awaiting' ? `ننتظر رداً من ${tx.awaitingFrom || '(....)'}` : stageOf(tx.stage).label;

export const NODE_KINDS = [
  { id: 'minutes', label: 'محضر لجنة' },
  { id: 'incoming', label: 'خطاب وارد' },
  { id: 'outgoing', label: 'خطاب صادر' },
  { id: 'contract', label: 'عقد' },
  { id: 'budget', label: 'رد الميزانية' },
  { id: 'memo', label: 'مذكرة' },
  { id: 'directive', label: 'توجيه' },
  { id: 'other', label: 'أخرى' },
];
export const nodeKindLabel = (id) => NODE_KINDS.find((k) => k.id === id)?.label || 'مستند';

export const ALERT_KINDS = [
  { id: 'contract', label: 'عقد' },
  { id: 'permit', label: 'تصريح' },
  { id: 'fees', label: 'رسوم' },
  { id: 'meeting', label: 'موعد' },
  { id: 'followup', label: 'متابعة' },
  { id: 'other', label: 'أخرى' },
];
export const alertKindLabel = (id) => ALERT_KINDS.find((k) => k.id === id)?.label || 'تنبيه';

export const CURRENCIES = ['ريال', 'دولار', 'يورو', 'جنيه'];

/** سابقة في سلسلة المعاملة. أول سابقة دائماً «أساس المعاملة». */
export function newNode(base = false, kind = 'minutes') {
  return {
    id: uid(),
    base,
    kind,
    title: '',
    number: '',
    date: null,
    inNumber: '',
    inDate: null,
    from: '',
    amount: null,
    currency: 'ريال',
    amountChange: false, // تعديل مقصود للمبلغ (لا يُعدّ تعارضاً)
    refNumber: '',
    refDate: null,
    names: [], // [{ role, name }]
    summary: '',
    attachments: [],
    linkedTxId: null,
  };
}

export function newTx() {
  const base = newNode(true, 'minutes');
  return {
    id: null,
    number: '',
    inNumber: '',
    inDate: null,
    subject: '',
    officeId: null,
    party: '',
    stage: 'arrived',
    awaitingFrom: '',
    notes: '',
    attachments: [],
    chain: [base],
    movements: [{ id: uid(), date: todayIso(), text: 'قُيّدت المعاملة', stage: 'arrived' }],
  };
}

export function newOffice() {
  return { id: null, name: '', country: '', directorName: '', directorTitle: '', prefix: '', notes: '', reports: [] };
}

export function newAlert(extra = {}) {
  return { id: null, title: '', kind: 'contract', due: null, officeId: null, txId: null, remindDays: 30, notes: '', done: false, ...extra };
}

export function lastMove(tx) {
  const m = tx.movements || [];
  return m.length ? m.reduce((a, b) => ((b.date || '') >= (a.date || '') ? b : a)) : null;
}

export function daysSinceMove(tx, today = todayIso()) {
  const m = lastMove(tx);
  return m?.date ? daysBetween(m.date, today) : null;
}

export const officeName = (offices, id, fallback = '') => (id && offices[id]?.name) || fallback;
export const txParty = (tx, offices) => officeName(offices, tx.officeId, tx.party || '(....)');

/** المعاملات المفتوحة التي مضى على آخر حركتها أكثر من waitDays دون رد. */
export function staleTxs(txs, waitDays = 7, today = todayIso()) {
  return Object.values(txs).filter((t) =>
    (t.stage === 'awaiting' || t.stage === 'deputy') && (daysSinceMove(t, today) ?? 0) >= waitDays);
}
