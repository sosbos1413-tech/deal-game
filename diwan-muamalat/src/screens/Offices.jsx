import { useState } from 'react';
import * as store from '../lib/store.js';
import { go, back } from '../lib/router.js';
import { newOffice, newAlert, alertKindLabel } from '../lib/model.js';
import { toAr, show } from '../lib/digits.js';
import { fmtHijri, relDays, todayIso } from '../lib/hijri.js';
import { openAlerts } from '../lib/derive.js';
import TxCard from '../components/TxCard.jsx';
import { DeadlineRing, Eyebrow, Empty, Field, TextInput, TextArea, toast, confirmDialog } from '../components/ui.jsx';
import Icon from '../components/Icon.jsx';

export default function Offices() {
  const { office, tx, alert, settings } = store.useApp();
  const list = Object.values(office).sort((a, b) => a.name.localeCompare(b.name, 'ar'));
  return (
    <>
      <div className="list">
        {list.length ? list.map((o) => {
          const open = Object.values(tx).filter((t) => t.officeId === o.id && t.stage !== 'done').length;
          const next = openAlerts(alert).filter((a) => a.officeId === o.id).sort((a, b) => a.due.localeCompare(b.due))[0];
          return (
            <div key={o.id} className="card ribbon tap" onClick={() => go(`/offices/${o.id}`)}>
              <div className="row">
                <div className="grow">
                  <h3>{o.name}</h3>
                  <div className="small">{o.directorTitle || <span className="muted">المسمى (....)</span>}{o.directorName ? `: ${o.directorName}` : ''}</div>
                  <div className="tiny muted">
                    {toAr(open)} معاملة مفتوحة{o.prefix ? ` · أرقام خطاباته تبدأ بـ${toAr(o.prefix)}` : ''}
                    {next ? ` · ${alertKindLabel(next.kind)} ${relDays(next.due)}` : ''}
                  </div>
                </div>
                {next && <DeadlineRing due={next.due} span={Math.max(14, next.remindDays || 30)} urgentDays={settings.urgentDays} />}
              </div>
            </div>
          );
        }) : <Empty>لا مكاتب بعد. أضف ملف المكتب: المدير ومسماه الصحيح، وبادئة أرقام خطاباته، وعقوده وتصاريحه.</Empty>}
      </div>
      <button className="fab" onClick={() => go('/offices/new')}><Icon name="plus" />مكتب</button>
    </>
  );
}

export function OfficeForm({ id }) {
  const state = store.useApp();
  const existing = id ? state.office[id] : null;
  const [o, setO] = useState(() => (existing ? { ...existing } : newOffice()));
  const set = (p) => setO((x) => ({ ...x, ...p }));
  const save = async () => {
    if (!o.name.trim()) { toast('اكتب اسم المكتب'); return; }
    const rec = await store.save('office', o);
    go(`/offices/${rec.id}`, { replace: true });
  };
  return (
    <>
      <div className="card">
        <Field label="اسم المكتب"><TextInput value={o.name} onChange={(v) => set({ name: v })} placeholder="مثال: مكتب مصر" /></Field>
        <Field label="الدولة"><TextInput value={o.country} onChange={(v) => set({ country: v })} /></Field>
        <Field label="المسمى الصحيح للمدير" hint="كما يُكتب في الخطابات، مثل: ممثل مكتب الرابطة في السودان">
          <TextInput value={o.directorTitle} onChange={(v) => set({ directorTitle: v })} />
        </Field>
        <Field label="اسم المدير"><TextInput value={o.directorName} onChange={(v) => set({ directorName: v })} /></Field>
        <Field label="بادئة أرقام خطاباته" hint="مثال: خطابات مكتب مصر تبدأ بـ٣٥١ — يُنبَّه في التدقيق إذا خالفها رقم">
          <TextInput value={o.prefix} onChange={(v) => set({ prefix: v })} inputMode="numeric" />
        </Field>
        <Field label="ملاحظات"><TextArea value={o.notes} onChange={(v) => set({ notes: v })} rows={3} /></Field>
      </div>
      <div className="btn-row" style={{ marginTop: 14 }}>
        <button className="btn" onClick={save}>حفظ</button>
        <button className="btn ghost" onClick={() => back('/offices')}>إلغاء</button>
      </div>
    </>
  );
}

export function OfficeDetail({ id }) {
  const state = store.useApp();
  const o = state.office[id];
  if (!o) return <Empty>المكتب غير موجود</Empty>;
  const txs = Object.values(state.tx).filter((t) => t.officeId === id);
  const open = txs.filter((t) => t.stage !== 'done');
  const deadlines = Object.values(state.alert).filter((a) => a.officeId === id).sort((a, b) => (a.done - b.done) || (a.due || '').localeCompare(b.due || ''));

  const del = async () => {
    if (!(await confirmDialog({ title: 'حذف المكتب', message: 'يُحذف ملف المكتب فقط؛ تبقى معاملاته وتنبيهاته.', ok: 'حذف', danger: true }))) return;
    await store.remove('office', id);
    back('/offices');
  };

  return (
    <>
      <div className="card ribbon">
        <div className="spread">
          <h2 style={{ fontSize: 20 }}>{o.name}</h2>
          <button className="btn ghost small" onClick={() => go(`/offices/${id}/edit`)}><Icon name="edit" />تعديل</button>
        </div>
        <div className="eyebrow" style={{ margin: '10px 0 4px' }}>المسمى الصحيح</div>
        <div className="bold" style={{ fontSize: 17 }}>{o.directorTitle || '(....)'}</div>
        <div className="small">{o.directorName || <span className="muted">اسم المدير (....)</span>}</div>
        <div className="grid2" style={{ marginTop: 10 }}>
          <div><div className="tiny muted">بادئة الخطابات</div><div className="num">{o.prefix ? show(o.prefix) : '—'}</div></div>
          <div><div className="tiny muted">معاملات مفتوحة</div><div className="num">{toAr(open.length)}</div></div>
        </div>
        {o.notes && <p className="small muted" style={{ marginTop: 8, whiteSpace: 'pre-wrap' }}>{o.notes}</p>}
      </div>

      <Eyebrow count={deadlines.length} action={
        <button className="link-btn" onClick={async () => {
          const a = await store.save('alert', newAlert({ officeId: id, kind: 'contract' }));
          go(`/alerts/${a.id}?edit=1`);
        }}>+ عقد أو تصريح</button>
      }>العقود والتصاريح والمهل</Eyebrow>
      <div className="list">
        {deadlines.length ? deadlines.map((a) => (
          <div key={a.id} className="item tap" onClick={() => go(`/alerts/${a.id}`)} style={a.done ? { opacity: 0.6 } : null}>
            {a.due && !a.done ? <DeadlineRing due={a.due} span={Math.max(14, a.remindDays || 30)} urgentDays={state.settings.urgentDays} /> : <Icon name="check" style={{ color: 'var(--olive)' }} />}
            <div className="grow">
              <div className="t">{a.title || '(....)'}</div>
              <div className="s">{alertKindLabel(a.kind)} · ينتهي {a.due ? `${fmtHijri(a.due)} (${relDays(a.due, todayIso())})` : '(....)'}</div>
            </div>
          </div>
        )) : <Empty>لا عقود ولا تصاريح مسجلة</Empty>}
      </div>

      <Eyebrow count={open.length}>المعاملات المفتوحة</Eyebrow>
      <div className="list">
        {open.length ? open.map((t) => <TxCard key={t.id} tx={t} offices={state.office} compact />) : <Empty>لا معاملات مفتوحة</Empty>}
      </div>

      <button className="btn danger block" style={{ marginTop: 24 }} onClick={del}><Icon name="trash" />حذف ملف المكتب</button>
    </>
  );
}
