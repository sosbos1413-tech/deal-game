import { useState } from 'react';
import * as store from '../lib/store.js';
import { go, back } from '../lib/router.js';
import { newTx, STAGES, NODE_KINDS, CURRENCIES } from '../lib/model.js';
import { uid } from '../lib/digits.js';
import { todayIso } from '../lib/hijri.js';
import { Field, TextInput, TextArea, HijriField, NumberInput, Select, Eyebrow, toast, confirmDialog } from '../components/ui.jsx';
import Attachments, { useAttachmentUrl } from '../components/Attachments.jsx';

function ScanPreview({ meta }) {
  const url = useAttachmentUrl(meta && meta.type.startsWith('image/') ? meta : null);
  if (!url) return null;
  return <div className="scan-preview"><img src={url} alt="المعاملة الممسوحة" /></div>;
}

export default function TxForm({ id }) {
  const state = store.useApp();
  const existing = id ? state.tx[id] : null;
  const [t, setT] = useState(() => existing ? structuredClone(existing) : newTx());
  const [added, setAdded] = useState([]);
  const set = (patch) => setT((x) => ({ ...x, ...patch }));
  const baseIdx = Math.max(0, t.chain.findIndex((n) => n.base));
  const base = t.chain[baseIdx];
  const setBase = (patch) => setT((x) => ({ ...x, chain: x.chain.map((n, i) => (i === baseIdx ? { ...n, ...patch } : n)) }));
  const offices = Object.values(state.office).sort((a, b) => a.name.localeCompare(b.name, 'ar'));

  if (id && !existing) return <div className="empty">المعاملة غير موجودة</div>;

  const save = async () => {
    if (!t.subject.trim() && !t.number.trim()) { toast('اكتب رقم المعاملة أو موضوعها على الأقل'); return; }
    let rec = t;
    if (!existing) {
      rec = { ...t, movements: [{ id: uid(), date: todayIso(), text: 'قُيّدت المعاملة', stage: t.stage }] };
    } else if (existing.stage !== t.stage) {
      rec = { ...t, movements: [...t.movements, { id: uid(), date: todayIso(), text: `عُدّلت المرحلة`, stage: t.stage }] };
    }
    const saved = await store.save('tx', rec);
    toast('حُفظت المعاملة');
    go(`/tx/${saved.id}`, { replace: true });
  };

  const cancel = async () => {
    if (added.length && !(await confirmDialog({ title: 'تجاهل التغييرات', message: 'ستُحذف المرفقات التي أضفتها الآن.', ok: 'تجاهل', danger: true }))) return;
    for (const a of added) await store.deleteAttachment(a.id);
    back('/tx');
  };

  const firstImage = t.attachments.find((a) => a.type.startsWith('image/'));

  return (
    <>
      <Eyebrow>المعاملة الممسوحة</Eyebrow>
      <div className="card">
        <ScanPreview meta={firstImage} />
        <Attachments list={t.attachments} onChange={(list) => {
          setAdded((a) => [...a, ...list.filter((x) => !t.attachments.some((y) => y.id === x.id))]);
          set({ attachments: list });
        }} />
        <p className="tiny muted" style={{ marginTop: 8 }}>اقرأ من الصورة وعبّئ الحقول بنفسك. ما لا يُقرأ بوضوح اتركه فارغاً فيظهر (....).</p>
      </div>

      <Eyebrow>بيانات المعاملة</Eyebrow>
      <div className="card">
        <div className="grid2">
          <Field label="رقم المعاملة"><TextInput value={t.number} onChange={(v) => set({ number: v })} inputMode="numeric" /></Field>
          <Field label="رقم الوارد"><TextInput value={t.inNumber} onChange={(v) => set({ inNumber: v })} placeholder="رقم/إدارة/سنة" /></Field>
        </div>
        <Field label="تاريخ الوارد"><HijriField value={t.inDate} onChange={(v) => set({ inDate: v })} /></Field>
        <Field label="الموضوع"><TextArea value={t.subject} onChange={(v) => set({ subject: v })} rows={2} /></Field>
        <Field label="المكتب">
          <Select value={t.officeId} onChange={(v) => set({ officeId: v })} placeholder="— جهة أخرى —"
            options={offices.map((o) => ({ value: o.id, label: o.name }))} />
        </Field>
        {!t.officeId && <Field label="الجهة"><TextInput value={t.party} onChange={(v) => set({ party: v })} placeholder="مثال: الإدارة المالية" /></Field>}
        <Field label="المرحلة">
          <div className="chips" style={{ flexWrap: 'wrap', paddingTop: 0 }}>
            {STAGES.map((s) => <button key={s.id} type="button" className="chip" aria-pressed={t.stage === s.id} onClick={() => set({ stage: s.id })}>{s.id === 'awaiting' ? 'ننتظر رداً' : s.label}</button>)}
          </div>
        </Field>
        {t.stage === 'awaiting' && <Field label="ننتظر رداً من"><TextInput value={t.awaitingFrom} onChange={(v) => set({ awaitingFrom: v })} /></Field>}
        <Field label="ملاحظات"><TextArea value={t.notes} onChange={(v) => set({ notes: v })} rows={3} /></Field>
      </div>

      <Eyebrow>أساس المعاملة</Eyebrow>
      <div className="card ribbon">
        <p className="small muted" style={{ marginBottom: 10 }}>تبدأ السلسلة دائماً من أساس المعاملة (مثل محضر اللجنة)، ويُذكر معه رقم الوارد أعلاه.</p>
        <div className="grid2">
          <Field label="نوعه">
            <Select value={base.kind} onChange={(v) => setBase({ kind: v || 'other' })} options={NODE_KINDS.map((k) => ({ value: k.id, label: k.label }))} />
          </Field>
          <Field label="رقمه"><TextInput value={base.number} onChange={(v) => setBase({ number: v })} /></Field>
        </div>
        <Field label="عنوانه (اختياري)"><TextInput value={base.title} onChange={(v) => setBase({ title: v })} placeholder="مثال: محضر لجنة المكاتب" /></Field>
        <Field label="تاريخه"><HijriField value={base.date} onChange={(v) => setBase({ date: v })} /></Field>
        <Field label="من"><TextInput value={base.from} onChange={(v) => setBase({ from: v })} /></Field>
        <div className="grid2">
          <Field label="المبلغ"><NumberInput value={base.amount} onChange={(v) => setBase({ amount: v })} /></Field>
          <Field label="العملة"><Select value={base.currency} onChange={(v) => setBase({ currency: v || 'ريال' })} options={CURRENCIES.map((c) => ({ value: c, label: c }))} /></Field>
        </div>
      </div>

      <div className="btn-row" style={{ marginTop: 16 }}>
        <button className="btn" onClick={save}>حفظ</button>
        <button className="btn ghost" onClick={cancel}>إلغاء</button>
      </div>
    </>
  );
}
