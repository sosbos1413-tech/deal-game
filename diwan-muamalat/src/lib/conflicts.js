// فحص التعارض في سلسلة السوابق: المبلغ، الرقم، التاريخ، الاسم.
import { normalizeAr, normRef, editDistance, fmtNum, show } from './digits.js';
import { nodeKindLabel } from './model.js';
import { fmtHijri } from './hijri.js';

const label = (n) => (n.base ? 'أساس المعاملة' : '') + (n.base && n.kind ? ' — ' : '') + (n.title || nodeKindLabel(n.kind));

/** تطبيع خفيف للأسماء: يُبقي الهمزات والتاء المربوطة (فاختلافها خطأ كتابة). */
function lightNorm(s) {
  return String(s || '').replace(/[\u064B-\u0652\u0670\u0640\u200E\u200F]/g, '').replace(/عبد\s+ال/g, 'عبدال').replace(/\s+/g, ' ').trim();
}

/** أرقام متقاربة: فرق خانة واحدة أو تبديل خانتين. */
function nearRef(a, b) {
  const x = normRef(a), y = normRef(b);
  if (!x || !y || x === y) return false;
  if (editDistance(x, y) <= 1) return true;
  return x.length === y.length && [...x].sort().join('') === [...y].sort().join('');
}

export function chainConflicts(tx) {
  const out = [];
  const nodes = tx.chain || [];

  // ١) المبلغ
  const byCur = {};
  for (const n of nodes) {
    if (n.amount === null || n.amount === undefined || n.amount === '' || n.amountChange) continue;
    (byCur[n.currency || 'ريال'] ||= []).push(n);
  }
  for (const [cur, list] of Object.entries(byCur)) {
    const vals = [...new Set(list.map((n) => Number(n.amount)))];
    if (vals.length > 1) {
      out.push({
        type: 'amount',
        title: 'اختلاف في المبلغ',
        detail: list.map((n) => `${label(n)}: ${fmtNum(n.amount)} ${cur}`).join('\n'),
        nodes: list.map((n) => n.id),
      });
    }
  }

  // ٢) الأرقام والتواريخ المُحال إليها
  const known = [];
  for (const n of nodes) {
    if (n.number) known.push({ ref: n.number, date: n.date, node: n, what: 'رقم' });
    if (n.inNumber) known.push({ ref: n.inNumber, date: n.inDate, node: n, what: 'وارد' });
  }
  if (tx.inNumber) known.push({ ref: tx.inNumber, date: tx.inDate, node: nodes.find((n) => n.base) || null, what: 'وارد المعاملة' });

  for (const n of nodes) {
    if (!n.refNumber) continue;
    const hits = known.filter((k) => k.node?.id !== n.id && normRef(k.ref) === normRef(n.refNumber));
    if (hits.length) {
      const h = hits[0];
      if (n.refDate && h.date && n.refDate !== h.date) {
        out.push({
          type: 'date',
          title: 'تاريخ الإحالة لا يطابق',
          detail: `${label(n)} يحيل إلى ${show(n.refNumber)} بتاريخ ${fmtHijri(n.refDate)}، والمسجل ${fmtHijri(h.date)} (${h.node ? label(h.node) : ''})`,
          nodes: [n.id, h.node?.id].filter(Boolean),
        });
      }
    } else {
      const near = known.find((k) => k.node?.id !== n.id && nearRef(k.ref, n.refNumber));
      if (near) {
        out.push({
          type: 'number',
          title: 'رقم مُحال إليه قريب من رقم آخر',
          detail: `${label(n)} يحيل إلى ${show(n.refNumber)}، والأقرب في السلسلة ${show(near.ref)} (${near.node ? label(near.node) : near.what})`,
          nodes: [n.id, near.node?.id].filter(Boolean),
        });
      } else {
        out.push({
          type: 'missing',
          title: 'سابقة غير موجودة في السلسلة',
          detail: `${label(n)} يحيل إلى ${show(n.refNumber)} ولا توجد سابقة بهذا الرقم`,
          nodes: [n.id],
          soft: true,
        });
      }
    }
  }

  // رقم واحد بتاريخين مختلفين
  const seen = new Map();
  for (const k of known) {
    const key = normRef(k.ref);
    const prev = seen.get(key);
    if (prev && prev.date && k.date && prev.date !== k.date && prev.node?.id !== k.node?.id) {
      out.push({
        type: 'date',
        title: 'رقم واحد بتاريخين',
        detail: `${show(k.ref)}: ${fmtHijri(prev.date)} ↔ ${fmtHijri(k.date)}`,
        nodes: [prev.node?.id, k.node?.id].filter(Boolean),
      });
    } else if (!prev) seen.set(key, k);
  }

  // ٣) الأسماء
  const roles = {};
  const allNames = [];
  for (const n of nodes) {
    for (const p of n.names || []) {
      if (!p.name?.trim()) continue;
      const role = normalizeAr(p.role || '');
      allNames.push({ ...p, node: n, norm: normalizeAr(p.name) });
      if (role) (roles[role] ||= []).push({ ...p, node: n, norm: normalizeAr(p.name) });
    }
  }
  for (const list of Object.values(roles)) {
    const distinct = [...new Set(list.map((x) => lightNorm(x.name)))];
    if (distinct.length > 1) {
      const sameName = new Set(list.map((x) => x.norm)).size === 1;
      out.push({
        type: 'name',
        title: sameName ? `اختلاف في كتابة اسم «${list[0].role}»` : `اختلاف في اسم «${list[0].role}»`,
        detail: list.map((x) => `${x.name} (${label(x.node)})`).join(' ↔ '),
        nodes: list.map((x) => x.node.id),
      });
    }
  }
  // تشابه قد يكون خطأ إملائياً بين أسماء مختلفة الدور
  const flagged = new Set();
  for (let i = 0; i < allNames.length; i++) {
    for (let j = i + 1; j < allNames.length; j++) {
      const a = allNames[i], b = allNames[j];
      if (a.node.id === b.node.id || lightNorm(a.name) === lightNorm(b.name)) continue;
      if (normalizeAr(a.role) && normalizeAr(a.role) === normalizeAr(b.role)) continue; // سبق فحصه
      const d = editDistance(a.norm, b.norm);
      const key = [a.norm, b.norm].sort().join('|');
      if (d <= 2 && Math.min(a.norm.length, b.norm.length) >= 6 && !flagged.has(key)) {
        flagged.add(key);
        out.push({
          type: 'name',
          title: 'اسمان متشابهان',
          detail: `${a.name} (${label(a.node)}) ↔ ${b.name} (${label(b.node)})`,
          nodes: [a.node.id, b.node.id],
        });
      }
    }
  }

  return out;
}
