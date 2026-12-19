import { useState } from 'react';
import * as store from '../lib/store.js';
import { NODE_KINDS, CURRENCIES, newNode } from '../lib/model.js';
import { Sheet, Field, TextInput, TextArea, HijriField, NumberInput, Select, confirmDialog } from '../components/ui.jsx';
import Attachments from '../components/Attachments.jsx';
import Icon from '../components/Icon.jsx';

/** إضافة أو تعديل سابقة في سلسلة المعاملة. */
export default function NodeSheet({ tx, node, onClose }) {
  const isNew = !node;
  const [n, setN] = useState(() => node ? structuredClone(node) : newNode(false, 'incoming'));
  const set = (p) => setN((x) => ({ ...x, ...p }));
  const others = Object.values(store.getState().tx).filter((t) => t.id !== tx.id);

  const save = async () => {
    const chain = isNew ? [...tx.chain, n] : tx.chain.map((x) => (x.id === n.id ? n : x));
    const patch = { ...tx, chain };
    await store.save('tx', patch);
    onClose();
  };
  const remove = async () => {
    if (!(await confirmDialog({ title: 'حذف السابقة', message: 'تُحذف السابقة ومرفقاتها من السلسلة.', ok: 'حذف', danger: true }))) return;
    for (const a of n.attachments || []) await store.deleteAttachment(a.id);
    await store.save('tx', { ...tx, chain: tx.chain.filter((x) => x.id !== n.id) });
    onClose();
  };

  return (
    <Sheet open title={n.base ? 'أساس المعاملة' : isNew ? 'سابقة جديدة' : 'تعديل سابقة'} onClose={onClose}
      actions={!isNew && !n.base ? <button className="icon-btn" onClick={remove} aria-label="حذف"><Icon name="trash" /></button> : null}>
      <div className="grid2">
        <Field label="النوع"><Select value={n.kind} onChange={(v) => set({ kind: v || 'other' })} options={NODE_KINDS.map((k) => ({ value: k.id, label: k.label }))} /></Field>
        <Field label="الرقم"><TextInput value={n.number} onChange={(v) => set({ number: v })} /></Field>
      </div>
      <Field label="العنوان (اختياري)"><TextInput value={n.title} onChange={(v) => set({ title: v })} /></Field>
      <Field label="التاريخ"><HijriField value={n.date} onChange={(v) => set({ date: v })} /></Field>
      <Field label="من / إلى"><TextInput value={n.from} onChange={(v) => set({ from: v })} /></Field>
      {!n.base && (
        <div className="grid2">
          <Field label="ورد برقم"><TextInput value={n.inNumber} onChange={(v) => set({ inNumber: v })} /></Field>
          <Field label="بتاريخ"><HijriField value={n.inDate} onChange={(v) => set({ inDate: v })} allowToday={false} /></Field>
        </div>
      )}
      <div className="grid2">
        <Field label="المبلغ"><NumberInput value={n.amount} onChange={(v) => set({ amount: v })} /></Field>
        <Field label="العملة"><Select value={n.currency} onChange={(v) => set({ currency: v || 'ريال' })} options={CURRENCIES.map((c) => ({ value: c, label: c }))} /></Field>
      </div>
      {n.amount !== null && n.amount !== undefined && (
        <label className="check small"><input type="checkbox" checked={!!n.amountChange} onChange={(e) => set({ amountChange: e.target.checked })} />
          <span>هذا المبلغ تعديل مقصود (لا يُعدّ تعارضاً)</span></label>
      )}
      <div className="grid2">
        <Field label="يحيل إلى رقم"><TextInput value={n.refNumber} onChange={(v) => set({ refNumber: v })} /></Field>
        <Field label="وتاريخ"><HijriField value={n.refDate} onChange={(v) => set({ refDate: v })} allowToday={false} /></Field>
      </div>

      <Field label="الأسماء الواردة فيه" hint="للمقارنة بين السوابق: الدور ثم الاسم كما ورد">
        <div className="list" style={{ gap: 6 }}>
          {(n.names || []).map((p, i) => (
            <div key={i} className="row">
              <div style={{ width: '38%' }}><TextInput value={p.role} placeholder="الدور" onChange={(v) => set({ names: n.names.map((x, j) => (j === i ? { ...x, role: v } : x)) })} /></div>
              <div className="grow"><TextInput value={p.name} placeholder="الاسم" onChange={(v) => set({ names: n.names.map((x, j) => (j === i ? { ...x, name: v } : x)) })} /></div>
              <button className="icon-btn" onClick={() => set({ names: n.names.filter((_, j) => j !== i) })} aria-label="حذف"><Icon name="x" size={18} /></button>
            </div>
          ))}
          <button className="link-btn" style={{ alignSelf: 'flex-start' }} onClick={() => set({ names: [...(n.names || []), { role: '', name: '' }] })}>+ اسم</button>
        </div>
      </Field>
      <Field label="خلاصة"><TextArea value={n.summary} onChange={(v) => set({ summary: v })} rows={3} /></Field>
      {others.length > 0 && (
        <Field label="معاملة مرتبطة في الديوان">
          <Select value={n.linkedTxId} onChange={(v) => set({ linkedTxId: v })} placeholder="— لا شيء —"
            options={others.map((o) => ({ value: o.id, label: `${o.number || ''} ${o.subject || ''}`.trim() }))} />
        </Field>
      )}
      <Field label="المرفقات"><Attachments list={n.attachments || []} onChange={(list) => set({ attachments: list })} /></Field>
      <button className="btn block" onClick={save}>حفظ</button>
    </Sheet>
  );
}
