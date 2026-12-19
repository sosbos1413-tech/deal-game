import { useEffect, useMemo, useRef, useState } from 'react';
import * as store from '../lib/store.js';
import { go } from '../lib/router.js';
import { STAGES, stageLabel } from '../lib/model.js';
import { toAr, show } from '../lib/digits.js';
import { todayIso, addDays, fmtHijriLong, relDays, daysBetween } from '../lib/hijri.js';
import { weekRange, inRange, upcomingAlerts } from '../lib/derive.js';
import { Eyebrow, Empty, TextArea, DeadlineRing } from '../components/ui.jsx';
import Icon from '../components/Icon.jsx';

/** المجلة الأسبوعية: خاصة بالمستخدم، بلا تصدير ولا مشاركة. */
export default function Journal() {
  const state = store.useApp();
  const [anchor, setAnchor] = useState(todayIso());
  const r = weekRange(anchor);
  const key = r.from;
  const isCurrent = inRange(todayIso(), r);
  const entry = state.journal[key] || { id: key, notes: '', reports: {} };
  const [draft, setDraft] = useState(entry);
  const timer = useRef(null);
  useEffect(() => { setDraft(state.journal[key] || { id: key, notes: '', reports: {} }); }, [key]); // eslint-disable-line
  const update = (patch) => {
    const next = { ...draft, ...patch };
    setDraft(next);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => store.save('journal', next), 500);
  };

  const txs = Object.values(state.tx);
  const doneThisWeek = useMemo(() => txs.filter((t) => (t.movements || []).some((m) => m.stage === 'done' && inRange(m.date, r)) && t.stage === 'done'), [state.tx, key]); // eslint-disable-line
  const approved = Object.values(state.letter).filter((l) => l.status === 'approved' && l.approvedAt && inRange(todayIso(new Date(l.approvedAt)), r));
  const moves = txs.flatMap((t) => (t.movements || []).filter((m) => inRange(m.date, r)).map((m) => ({ ...m, tx: t })));
  const pending = txs.filter((t) => t.stage !== 'done');
  const upcoming = upcomingAlerts(state.alert, 14, isCurrent ? todayIso() : r.to).filter((a) => daysBetween(isCurrent ? todayIso() : r.to, a.due) >= -7);
  const offices = Object.values(state.office).sort((a, b) => a.name.localeCompare(b.name, 'ar'));

  return (
    <>
      <div className="card ribbon">
        <div className="spread">
          <button className="icon-btn" onClick={() => setAnchor(addDays(r.from, -7))} aria-label="الأسبوع السابق"><Icon name="back" /></button>
          <div style={{ textAlign: 'center' }}>
            <div className="bold">{isCurrent ? 'هذا الأسبوع' : 'أسبوع'}</div>
            <div className="small muted">{fmtHijriLong(r.from)} — {fmtHijriLong(r.to)}</div>
          </div>
          <button className="icon-btn" disabled={isCurrent} style={isCurrent ? { opacity: 0.3 } : null} onClick={() => setAnchor(addDays(r.from, 7))} aria-label="الأسبوع التالي"><Icon name="chevron" /></button>
        </div>
        <div className="stats" style={{ marginTop: 10 }}>
          <div className="stat"><b style={{ color: 'var(--olive)' }}>{toAr(doneThisWeek.length + approved.length)}</b><span>أُنجز</span></div>
          <div className="stat"><b>{toAr(pending.length)}</b><span>معلّق</span></div>
          <div className="stat"><b style={{ color: 'var(--amber)' }}>{toAr(upcoming.length)}</b><span>يقترب موعده</span></div>
        </div>
        <div className="tiny muted" style={{ marginTop: 8, display: 'flex', gap: 6, alignItems: 'center' }}><Icon name="lock" size={14} />خاصة بك: لا تُنشر ولا تُشارك ولا تُصدَّر.</div>
      </div>

      <Eyebrow count={doneThisWeek.length + approved.length}>ما أُنجز</Eyebrow>
      <div className="list">
        {doneThisWeek.map((t) => (
          <div key={t.id} className="item tap" onClick={() => go(`/tx/${t.id}`)}>
            <Icon name="check" style={{ color: 'var(--olive)' }} />
            <div className="grow"><div className="t">{show(t.subject)}</div><div className="s">معاملة {show(t.number || '(....)')} · منجزة</div></div>
          </div>
        ))}
        {approved.map((l) => (
          <div key={l.id} className="item tap" onClick={() => go(`/letters/${l.id}`)}>
            <Icon name="letter" style={{ color: 'var(--olive)' }} />
            <div className="grow"><div className="t">{show(l.subject) || 'خطاب'}</div><div className="s">اعتُمد</div></div>
          </div>
        ))}
        {!doneThisWeek.length && !approved.length && <Empty>لا إنجاز مسجل في هذا الأسبوع</Empty>}
      </div>

      <Eyebrow count={pending.length}>المعلّق</Eyebrow>
      <div className="card">
        {STAGES.filter((s) => s.id !== 'done').map((s) => {
          const list = pending.filter((t) => t.stage === s.id);
          if (!list.length) return null;
          return (
            <div key={s.id} style={{ marginBottom: 8 }}>
              <div className="bold small">{s.id === 'awaiting' ? 'ننتظر رداً' : s.label} ({toAr(list.length)})</div>
              {list.map((t) => (
                <div key={t.id} className="small tap" style={{ padding: '2px 0' }} onClick={() => go(`/tx/${t.id}`)}>
                  • {show(t.subject)} <span className="muted">{t.stage === 'awaiting' ? `— ${stageLabel(t)}` : ''}</span>
                </div>
              ))}
            </div>
          );
        })}
        {!pending.length && <div className="muted small">لا معلّق</div>}
      </div>

      <Eyebrow count={upcoming.length}>ما يقترب موعده</Eyebrow>
      <div className="list">
        {upcoming.length ? upcoming.map((a) => (
          <div key={a.id} className="item tap" onClick={() => go(`/alerts/${a.id}`)}>
            <DeadlineRing due={a.due} size={38} span={Math.max(14, a.remindDays || 30)} urgentDays={state.settings.urgentDays} />
            <div className="grow"><div className="t">{a.title}</div><div className="s">{relDays(a.due)}</div></div>
          </div>
        )) : <Empty>لا مواعيد قريبة</Empty>}
      </div>

      <Eyebrow>تقارير المكاتب</Eyebrow>
      {offices.length ? offices.map((o) => {
        const om = moves.filter((m) => m.tx.officeId === o.id);
        return (
          <div key={o.id} className="card" style={{ marginBottom: 10 }}>
            <div className="spread"><h3>{o.name}</h3><span className="tiny muted">{toAr(om.length)} حركة</span></div>
            {om.slice(-5).map((m) => <div key={m.id} className="small" style={{ padding: '2px 0' }}>• {show(m.text)} <span className="muted">— {show(m.tx.subject)}</span></div>)}
            <div style={{ marginTop: 8 }}>
              <TextArea rows={2} value={draft.reports?.[o.id] || ''} placeholder="ما ورد من المكتب هذا الأسبوع…"
                onChange={(v) => update({ reports: { ...(draft.reports || {}), [o.id]: v } })} />
            </div>
          </div>
        );
      }) : <Empty>أضف المكاتب لتظهر تقاريرها هنا</Empty>}

      <Eyebrow>ملاحظاتي</Eyebrow>
      <TextArea rows={4} value={draft.notes || ''} onChange={(v) => update({ notes: v })} placeholder="ما أريد تذكّره من هذا الأسبوع…" />
    </>
  );
}
