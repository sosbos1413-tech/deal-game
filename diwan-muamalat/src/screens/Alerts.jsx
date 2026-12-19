import { useState } from 'react';
import * as store from '../lib/store.js';
import { go, back, useRoute } from '../lib/router.js';
import { ALERT_KINDS, alertKindLabel, newAlert, staleTxs, daysSinceMove, officeName } from '../lib/model.js';
import { toAr, show, safeFileName } from '../lib/digits.js';
import { todayIso, daysBetween, fmtHijri, fmtGreg, relDays } from '../lib/hijri.js';
import { alertIcs } from '../lib/notify.js';
import { DeadlineRing, Eyebrow, Empty, Field, TextInput, TextArea, HijriField, NumberInput, Select, toast, confirmDialog, exportFile } from '../components/ui.jsx';
import { AlertRow } from './Today.jsx';
import Icon from '../components/Icon.jsx';

export default function Alerts() {
  const { alert, office, tx, settings } = store.useApp();
  const today = todayIso();
  const all = Object.values(alert);
  const open = all.filter((a) => !a.done).sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'));
  const groups = [
    ['فات موعدها', open.filter((a) => a.due && daysBetween(today, a.due) < 0)],
    [`خلال ${toAr(settings.urgentDays)} أيام`, open.filter((a) => a.due && daysBetween(today, a.due) >= 0 && daysBetween(today, a.due) <= settings.urgentDays)],
    ['خلال شهر', open.filter((a) => a.due && daysBetween(today, a.due) > settings.urgentDays && daysBetween(today, a.due) <= 30)],
    ['لاحقاً', open.filter((a) => !a.due || daysBetween(today, a.due) > 30)],
  ];
  const stale = staleTxs(tx, settings.waitDays, today);
  const done = all.filter((a) => a.done);
  return (
    <>
      {stale.length > 0 && (
        <>
          <Eyebrow count={stale.length}>معاملات مضى عليها أسبوع دون رد</Eyebrow>
          <div className="list">
            {stale.map((t) => (
              <div key={t.id} className="item tap urgent" onClick={() => go(`/tx/${t.id}`)}>
                <Icon name="clock" style={{ color: 'var(--brick)' }} />
                <div className="grow">
                  <div className="t">{show(t.subject)}</div>
                  <div className="s">{t.stage === 'deputy' ? 'عند الوكيل' : `ننتظر رداً من ${t.awaitingFrom || '(....)'}`} منذ {toAr(daysSinceMove(t))} يوماً</div>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
      {groups.map(([label, list]) => list.length > 0 && (
        <div key={label}>
          <Eyebrow count={list.length}>{label}</Eyebrow>
          <div className="list">
            {list.map((a) => <AlertRow key={a.id} a={a} offices={office} urgentDays={settings.urgentDays} onClick={() => go(`/alerts/${a.id}`)} />)}
          </div>
        </div>
      ))}
      {open.length === 0 && stale.length === 0 && <Empty>لا تنبيهات. أضف مواعيد انتهاء العقود والتصاريح والرسوم.</Empty>}
      {done.length > 0 && (
        <>
          <Eyebrow count={done.length}>منجزة</Eyebrow>
          <div className="list">
            {done.map((a) => (
              <div key={a.id} className="item tap" style={{ opacity: 0.65 }} onClick={() => go(`/alerts/${a.id}`)}>
                <Icon name="check" style={{ color: 'var(--olive)' }} />
                <div className="grow"><div className="t">{a.title}</div><div className="s">{a.due ? fmtHijri(a.due) : ''}</div></div>
              </div>
            ))}
          </div>
        </>
      )}
      <button className="fab" onClick={async () => { const a = await store.save('alert', newAlert()); go(`/alerts/${a.id}?edit=1`); }}><Icon name="plus" />تنبيه</button>
    </>
  );
}

export function AlertDetail({ id }) {
  const state = store.useApp();
  const { query } = useRoute();
  const stored = state.alert[id];
  const [a, setA] = useState(() => (stored ? { ...stored } : null));
  const [edit, setEdit] = useState(query.edit === '1');
  if (!a) return <Empty>التنبيه غير موجود</Empty>;
  const set = (p) => setA((x) => ({ ...x, ...p }));
  const save = async () => {
    if (!a.title.trim()) { toast('اكتب عنوان التنبيه'); return; }
    await store.save('alert', a);
    setEdit(false);
    toast('حُفظ التنبيه');
  };
  const del = async () => {
    if (!(await confirmDialog({ title: 'حذف التنبيه', message: 'حذف هذا التنبيه؟', ok: 'حذف', danger: true }))) return;
    await store.remove('alert', id);
    back('/alerts');
  };
  const cancel = async () => {
    if (!stored.title && !stored.due) { await store.remove('alert', id); back('/alerts'); return; }
    setA({ ...stored }); setEdit(false);
  };

  if (edit) {
    return (
      <>
        <div className="card">
          <Field label="العنوان"><TextInput value={a.title} onChange={(v) => set({ title: v })} placeholder="مثال: نهاية عقد مقر مكتب مصر" /></Field>
          <Field label="النوع">
            <div className="chips" style={{ flexWrap: 'wrap', paddingTop: 0 }}>
              {ALERT_KINDS.map((k) => <button key={k.id} className="chip" aria-pressed={a.kind === k.id} onClick={() => set({ kind: k.id })}>{k.label}</button>)}
            </div>
          </Field>
          <Field label="تاريخ الانتهاء أو الموعد"><HijriField value={a.due} onChange={(v) => set({ due: v })} /></Field>
          <Field label="ابدأ التنبيه قبلها بـ (يوماً)"><NumberInput value={a.remindDays} allowDecimal={false} onChange={(v) => set({ remindDays: v })} /></Field>
          <Field label="المكتب">
            <Select value={a.officeId} placeholder="— لا شيء —" onChange={(v) => set({ officeId: v })} options={Object.values(state.office).map((o) => ({ value: o.id, label: o.name }))} />
          </Field>
          <Field label="المعاملة">
            <Select value={a.txId} placeholder="— لا شيء —" onChange={(v) => set({ txId: v })} options={Object.values(state.tx).map((t) => ({ value: t.id, label: `${t.number || ''} ${t.subject || ''}`.trim() }))} />
          </Field>
          <Field label="ملاحظات"><TextArea value={a.notes} onChange={(v) => set({ notes: v })} rows={3} /></Field>
        </div>
        <div className="btn-row" style={{ marginTop: 14 }}>
          <button className="btn" onClick={save}>حفظ</button>
          <button className="btn ghost" onClick={cancel}>إلغاء</button>
        </div>
      </>
    );
  }

  const left = a.due ? daysBetween(todayIso(), a.due) : null;
  return (
    <>
      <div className={`card ribbon ${left !== null && left <= state.settings.urgentDays && !a.done ? 'urgent' : ''}`}>
        <div className="row">
          {a.due && !a.done && <DeadlineRing due={a.due} size={60} span={Math.max(14, a.remindDays || 30)} urgentDays={state.settings.urgentDays} />}
          <div className="grow">
            <div className="eyebrow" style={{ margin: 0 }}>{alertKindLabel(a.kind)}</div>
            <h2 style={{ fontSize: 19 }}>{a.title || '(....)'}</h2>
          </div>
        </div>
        <div style={{ marginTop: 10 }}>
          <div>{a.due ? <>{fmtHijri(a.due)} <span className="muted small">· {fmtGreg(a.due)} · {relDays(a.due)}</span></> : 'التاريخ (....)'}</div>
          {a.officeId && <div className="small">المكتب: <a onClick={() => go(`/offices/${a.officeId}`)}>{officeName(state.office, a.officeId)}</a></div>}
          {a.txId && state.tx[a.txId] && <div className="small">المعاملة: <a onClick={() => go(`/tx/${a.txId}`)}>{show(state.tx[a.txId].number || state.tx[a.txId].subject)}</a></div>}
          {a.notes && <p className="small muted" style={{ marginTop: 6, whiteSpace: 'pre-wrap' }}>{a.notes}</p>}
        </div>
      </div>
      <div className="btn-row" style={{ marginTop: 12 }}>
        <button className={`btn ${a.done ? 'ghost' : 'olive'}`} onClick={async () => { const r = await store.save('alert', { ...a, done: !a.done }); setA(r); }}>
          <Icon name="check" />{a.done ? 'إعادة فتح' : 'تم'}
        </button>
        <button className="btn ghost" onClick={() => setEdit(true)}><Icon name="edit" />تعديل</button>
      </div>
      {a.due && (
        <button className="btn ghost block" style={{ marginTop: 8 }} onClick={() => exportFile(
          new Blob([alertIcs(a)], { type: 'text/calendar' }), safeFileName('تنبيه ' + a.title, 'ics'), 'الموعد إلى التقويم',
        )}><Icon name="calendar" />إضافة إلى تقويم الجوال</button>
      )}
      <p className="tiny muted" style={{ marginTop: 6 }}>ملف التقويم يحمل عنوان التنبيه وتاريخه فقط، ويُنشأ بطلبك في كل مرة.</p>
      <button className="btn danger block" style={{ marginTop: 20 }} onClick={del}><Icon name="trash" />حذف</button>
    </>
  );
}
