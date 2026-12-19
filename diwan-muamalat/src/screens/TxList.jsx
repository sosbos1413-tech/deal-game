import { useMemo, useState } from 'react';
import * as store from '../lib/store.js';
import { go, useRoute } from '../lib/router.js';
import { STAGES } from '../lib/model.js';
import { normalizeAr, normRef, toAr } from '../lib/digits.js';
import { sortByMove } from '../lib/derive.js';
import TxCard from '../components/TxCard.jsx';
import { Empty } from '../components/ui.jsx';
import Icon from '../components/Icon.jsx';

function matches(t, q, offices) {
  if (!q) return true;
  const nq = normalizeAr(q);
  const rq = normRef(q);
  const hay = [t.number, t.inNumber, t.subject, t.notes, t.party, t.awaitingFrom, offices[t.officeId]?.name,
    ...(t.chain || []).flatMap((n) => [n.number, n.inNumber, n.title, n.from, n.summary, ...(n.names || []).map((x) => x.name)])]
    .filter(Boolean);
  return hay.some((h) => normalizeAr(h).includes(nq) || (rq && normRef(h).includes(rq)));
}

export default function TxList() {
  const { tx, office } = store.useApp();
  const { query } = useRoute();
  const [q, setQ] = useState('');
  const [stage, setStage] = useState(query.stage || 'open');
  const [officeId, setOfficeId] = useState('');

  const all = Object.values(tx);
  const counts = useMemo(() => Object.fromEntries(STAGES.map((s) => [s.id, all.filter((t) => t.stage === s.id).length])), [tx]); // eslint-disable-line
  const list = useMemo(() => sortByMove(all.filter((t) =>
    (stage === 'all' || (stage === 'open' ? t.stage !== 'done' : t.stage === stage))
    && (!officeId || t.officeId === officeId)
    && matches(t, q.trim(), office))), [tx, stage, officeId, q, office]); // eslint-disable-line

  const offices = Object.values(office).sort((a, b) => a.name.localeCompare(b.name, 'ar'));
  return (
    <>
      <div className="search">
        <Icon name="search" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث برقم أو موضوع أو اسم…" aria-label="بحث" />
        {q && <button className="icon-btn" onClick={() => setQ('')} aria-label="مسح"><Icon name="x" size={18} /></button>}
      </div>
      <div className="chips">
        <button className="chip" aria-pressed={stage === 'open'} onClick={() => setStage('open')}>المفتوحة<span className="n">{toAr(all.length - counts.done)}</span></button>
        {STAGES.map((s) => (
          <button key={s.id} className="chip" aria-pressed={stage === s.id} onClick={() => setStage(s.id)}>
            {s.id === 'awaiting' ? 'ننتظر رداً' : s.label}<span className="n">{toAr(counts[s.id])}</span>
          </button>
        ))}
        <button className="chip" aria-pressed={stage === 'all'} onClick={() => setStage('all')}>الكل</button>
      </div>
      {offices.length > 0 && (
        <div className="chips" style={{ paddingTop: 2 }}>
          <button className="chip" aria-pressed={!officeId} onClick={() => setOfficeId('')}>كل المكاتب</button>
          {offices.map((o) => <button key={o.id} className="chip" aria-pressed={officeId === o.id} onClick={() => setOfficeId(o.id)}>{o.name}</button>)}
        </div>
      )}
      <div className="list" style={{ marginTop: 8 }}>
        {list.length ? list.map((t) => <TxCard key={t.id} tx={t} offices={office} />) : (
          <Empty>{all.length ? 'لا نتائج' : 'لا معاملات بعد — أضف أول معاملة من الزر أدناه'}</Empty>
        )}
      </div>
      <button className="fab" onClick={() => go('/tx/new')}><Icon name="plus" />معاملة</button>
    </>
  );
}
