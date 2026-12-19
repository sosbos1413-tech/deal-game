import { useMemo, useState } from 'react';
import * as store from '../lib/store.js';
import { go } from '../lib/router.js';
import { toAr } from '../lib/digits.js';
import { todayIso, fmtHijriLong, fmtGreg, relDays, daysBetween } from '../lib/hijri.js';
import { upcomingAlerts, sortOldestFirst } from '../lib/derive.js';
import { staleTxs, alertKindLabel, officeName, daysSinceMove } from '../lib/model.js';
import { addDemo } from '../lib/demo.js';
import TxCard from '../components/TxCard.jsx';
import { DeadlineRing, Eyebrow, Empty, toast } from '../components/ui.jsx';
import MoveSheet from './MoveSheet.jsx';
import Icon from '../components/Icon.jsx';

export function AlertRow({ a, offices, urgentDays, onClick }) {
  const left = daysBetween(todayIso(), a.due);
  return (
    <div className={`item tap ${left <= urgentDays ? 'urgent' : ''}`} onClick={onClick} role="button" tabIndex={0}>
      <DeadlineRing due={a.due} span={Math.max(14, a.remindDays || 30)} urgentDays={urgentDays} />
      <div className="grow">
        <div className="t">{a.title || '(....)'}</div>
        <div className="s">{alertKindLabel(a.kind)}{a.officeId ? ` · ${officeName(offices, a.officeId)}` : ''} · {relDays(a.due)}</div>
      </div>
    </div>
  );
}

export default function Today() {
  const state = store.useApp();
  const { tx, office, alert, settings } = state;
  const today = todayIso();
  const [move, setMove] = useState(null);
  const [busy, setBusy] = useState(false);

  const all = Object.values(tx);
  const deadlines = useMemo(() => upcomingAlerts(alert, settings.soonDays, today), [alert, settings.soonDays, today]);
  const mine = useMemo(() => sortOldestFirst(all.filter((t) => t.stage === 'arrived' || t.stage === 'preparing')), [tx]); // eslint-disable-line
  const atDeputy = useMemo(() => sortOldestFirst(all.filter((t) => t.stage === 'deputy')), [tx]); // eslint-disable-line
  const stale = useMemo(() => staleTxs(tx, settings.waitDays, today).filter((t) => t.stage === 'awaiting'), [tx, settings.waitDays, today]);
  const urgent = deadlines.filter((a) => daysBetween(today, a.due) <= settings.urgentDays).length;
  const open = all.filter((t) => t.stage !== 'done').length;
  const fresh = all.length === 0 && Object.keys(office).length === 0;

  return (
    <>
      <div className="hello">
        <h2>{fmtHijriLong(today, { weekday: true })}</h2>
        <div className="greg">{fmtGreg(today)}</div>
      </div>

      {fresh ? (
        <div className="card ribbon">
          <h3 style={{ marginBottom: 6 }}>ابدأ ديوانك</h3>
          <p className="small muted" style={{ marginBottom: 12 }}>أضف مكاتبك ومعاملاتك، أو جرّب التطبيق ببيانات تجريبية موسومة تُحذف بزر واحد من الإعدادات.</p>
          <div className="btn-row">
            <button className="btn" onClick={() => go('/tx/new')}><Icon name="plus" />معاملة</button>
            <button className="btn ghost" onClick={() => go('/offices/new')}>مكتب</button>
          </div>
          <button className="btn ghost block" style={{ marginTop: 8 }} disabled={busy}
            onClick={async () => { setBusy(true); await addDemo(); setBusy(false); toast('أُضيفت بيانات تجريبية'); }}>
            جرّب ببيانات تجريبية
          </button>
        </div>
      ) : (
        <div className="stats">
          <div className="stat tap" onClick={() => go('/tx')}><b>{toAr(open)}</b><span>معاملة مفتوحة</span></div>
          <div className="stat tap" onClick={() => go('/tx?stage=deputy')}><b>{toAr(atDeputy.length)}</b><span>عند الوكيل</span></div>
          <div className={`stat tap ${urgent ? 'urgent' : ''}`} onClick={() => go('/alerts')}><b>{toAr(urgent)}</b><span>مهلة عاجلة</span></div>
        </div>
      )}

      <Eyebrow count={deadlines.length} action={<button className="link-btn" onClick={() => go('/alerts')}>كل التنبيهات</button>}>مهل قريبة</Eyebrow>
      <div className="list">
        {deadlines.length ? deadlines.slice(0, 6).map((a) => (
          <AlertRow key={a.id} a={a} offices={office} urgentDays={settings.urgentDays} onClick={() => go(`/alerts/${a.id}`)} />
        )) : <Empty>لا مهل خلال {toAr(settings.soonDays)} يوماً</Empty>}
      </div>

      {stale.length > 0 && (
        <>
          <Eyebrow count={stale.length}>بلا رد منذ أسبوع</Eyebrow>
          <div className="list">
            {stale.map((t) => (
              <div key={t.id} className="item tap urgent" onClick={() => go(`/tx/${t.id}`)}>
                <Icon name="clock" style={{ color: 'var(--brick)' }} />
                <div className="grow">
                  <div className="t">{t.subject}</div>
                  <div className="s">ننتظر رداً من {t.awaitingFrom || '(....)'} منذ {toAr(daysSinceMove(t))} يوماً</div>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      <Eyebrow count={mine.length}>معاملات تنتظرني</Eyebrow>
      <div className="list">
        {mine.length ? mine.map((t) => <TxCard key={t.id} tx={t} offices={office} compact />) : <Empty>لا معاملات تنتظرك</Empty>}
      </div>

      <Eyebrow count={atDeputy.length}>ما يعود من الوكيل</Eyebrow>
      <div className="list">
        {atDeputy.length ? atDeputy.map((t) => (
          <TxCard key={t.id} tx={t} offices={office} compact
            action={
              <div className="spread">
                <span className={`small ${daysSinceMove(t) >= settings.waitDays ? '' : 'muted'}`} style={daysSinceMove(t) >= settings.waitDays ? { color: 'var(--brick)', fontWeight: 700 } : null}>
                  عند الوكيل منذ {toAr(daysSinceMove(t) ?? 0)} يوماً
                </span>
                <button className="btn small" onClick={() => setMove(t)}><Icon name="return" />عادت</button>
              </div>
            } />
        )) : <Empty>لا شيء عند الوكيل الآن</Empty>}
      </div>

      {move && <MoveSheet tx={move} preset="return" onClose={() => setMove(null)} />}
    </>
  );
}
