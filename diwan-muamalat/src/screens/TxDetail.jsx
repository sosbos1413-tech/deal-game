import { useMemo, useState } from 'react';
import * as store from '../lib/store.js';
import { go, back } from '../lib/router.js';
import { STAGES, stageOf, stageLabel, txParty, nodeKindLabel } from '../lib/model.js';
import { chainConflicts } from '../lib/conflicts.js';
import { show, fmtNum, toAr } from '../lib/digits.js';
import { fmtHijri, relDays, todayIso } from '../lib/hijri.js';
import { newLetter, defaultAddressee } from '../lib/letters.js';
import { newAlert } from '../lib/model.js';
import { Stamp, Eyebrow, Empty, confirmDialog, toast } from '../components/ui.jsx';
import Attachments from '../components/Attachments.jsx';
import Icon from '../components/Icon.jsx';
import NodeSheet from './NodeSheet.jsx';
import MoveSheet from './MoveSheet.jsx';

function sortChain(chain) {
  const base = chain.filter((n) => n.base);
  const rest = chain.filter((n) => !n.base).sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999'));
  return [...base, ...rest];
}

export default function TxDetail({ id }) {
  const state = store.useApp();
  const tx = state.tx[id];
  const [node, setNode] = useState(null); // {node} | 'new'
  const [move, setMove] = useState(null);
  const conflicts = useMemo(() => (tx ? chainConflicts(tx) : []), [tx]);
  if (!tx) return <Empty>المعاملة غير موجودة</Empty>;

  const bad = new Set(conflicts.filter((c) => !c.soft).flatMap((c) => c.nodes));
  const chain = sortChain(tx.chain || []);
  const stageIdx = STAGES.findIndex((s) => s.id === tx.stage);
  const letters = Object.values(state.letter).filter((l) => l.txId === tx.id);
  const alerts = Object.values(state.alert).filter((a) => a.txId === tx.id && !a.done);

  const newMemo = async (recipient = 'deputy') => {
    const office = tx.officeId ? state.office[tx.officeId] : null;
    const l = await store.save('letter', newLetter({
      recipient, txId: tx.id, subject: tx.subject?.replace(/\s*\(تجريبي\)\s*$/, '') || '',
      officeId: recipient === 'office' ? tx.officeId : null,
      addressee: defaultAddressee(recipient, office),
    }));
    go(`/letters/${l.id}`);
  };
  const del = async () => {
    if (!(await confirmDialog({ title: 'حذف المعاملة', message: 'تُحذف المعاملة وسلسلتها ومرفقاتها من هذا الجهاز نهائياً.', ok: 'حذف', danger: true }))) return;
    await store.remove('tx', tx.id);
    toast('حُذفت المعاملة');
    back('/tx');
  };

  return (
    <>
      <div className="folder hero">
        <div className="folder-tab">{tx.number ? `معاملة ${show(tx.number)}` : 'معاملة (....)'}</div>
        <Stamp text={stageOf(tx.stage).stamp} size={78} />
        <h3>{show(tx.subject) || '(....)'}</h3>
        <div className="meta">
          <span>{txParty(tx, state.office)}</span>
          <span>وارد {tx.inNumber ? show(tx.inNumber) : '(....)'} في {tx.inDate ? fmtHijri(tx.inDate) : '(....)'}</span>
        </div>
        <div className="stepper" style={{ marginTop: 12 }}>
          {STAGES.map((s, i) => (
            <button key={s.id} className={`step ${i < stageIdx ? 'done' : ''} ${i === stageIdx ? 'current' : ''}`} onClick={() => setMove({ stage: s.id })}>
              <i />{s.id === 'awaiting' ? 'ننتظر رداً' : s.label}
            </button>
          ))}
        </div>
        {tx.stage === 'awaiting' && <div className="small" style={{ marginTop: 6 }}>{stageLabel(tx)}</div>}
      </div>

      <div className="btn-row" style={{ marginTop: 12 }}>
        <button className="btn" onClick={() => newMemo('deputy')}><Icon name="letter" />مذكرة للوكيل</button>
        <button className="btn ghost" onClick={() => setMove({})}><Icon name="plus" />حركة</button>
      </div>
      <div className="btn-row" style={{ marginTop: 8 }}>
        {tx.officeId && <button className="btn ghost small" onClick={() => newMemo('office')}>خطاب للمكتب</button>}
        <button className="btn ghost small" onClick={async () => {
          const a = await store.save('alert', newAlert({ title: tx.subject, kind: 'followup', txId: tx.id, officeId: tx.officeId }));
          go(`/alerts/${a.id}?edit=1`);
        }}>تنبيه</button>
        <button className="btn ghost small" onClick={() => go(`/tx/${tx.id}/edit`)}><Icon name="edit" />تعديل</button>
      </div>

      {conflicts.length > 0 && (
        <>
          <Eyebrow count={conflicts.length}>تنبيهات السلسلة</Eyebrow>
          <div className="list">
            {conflicts.map((c, i) => (
              <div key={i} className={`notice ${c.soft ? '' : 'brick'}`}>
                <Icon name="alert" />
                <div><b>{c.title}</b><div className="small">{c.detail}</div></div>
              </div>
            ))}
          </div>
        </>
      )}

      <Eyebrow count={chain.length}>سلسلة السوابق</Eyebrow>
      <div className="thread">
        {chain.map((n) => (
          <div key={n.id} className={`thread-item ${bad.has(n.id) ? 'conflict' : ''}`}>
            <span className={`knot ${n.base ? 'base' : ''} ${bad.has(n.id) ? 'conflict' : ''}`} />
            <div className="card tap" onClick={() => setNode({ node: n })}>
              <div className="spread">
                <span className="kind">{n.base ? `أساس المعاملة · ${nodeKindLabel(n.kind)}` : nodeKindLabel(n.kind)}</span>
                <span className="tiny muted">{n.date ? fmtHijri(n.date) : 'التاريخ (....)'}</span>
              </div>
              <div className="bold">{n.title || nodeKindLabel(n.kind)} {n.number ? <>رقم <span className="num">{show(n.number)}</span></> : <span className="muted">رقم (....)</span>}</div>
              {n.base && <div className="small">وارد برقم <b>{tx.inNumber ? show(tx.inNumber) : '(....)'}</b> وتاريخ {tx.inDate ? fmtHijri(tx.inDate) : '(....)'}</div>}
              {!n.base && n.inNumber && <div className="small">ورد برقم {show(n.inNumber)}{n.inDate ? ` وتاريخ ${fmtHijri(n.inDate)}` : ''}</div>}
              <div className="small muted">
                {[
                  n.from,
                  n.amount !== null && n.amount !== undefined && n.amount !== '' ? `${fmtNum(n.amount)} ${n.currency}${n.amountChange ? ' (تعديل مقصود)' : ''}` : null,
                  n.refNumber ? `يحيل إلى ${show(n.refNumber)}${n.refDate ? ` (${fmtHijri(n.refDate)})` : ''}` : null,
                  (n.attachments || []).length ? `${toAr(n.attachments.length)} مرفق` : null,
                ].filter(Boolean).join(' · ')}
              </div>
              {(n.names || []).filter((x) => x.name).length > 0 && (
                <div className="tiny muted">{n.names.filter((x) => x.name).map((x) => `${x.role ? x.role + ': ' : ''}${x.name}`).join('، ')}</div>
              )}
              {n.summary && <div className="small" style={{ marginTop: 4 }}>{show(n.summary)}</div>}
              {n.linkedTxId && state.tx[n.linkedTxId] && (
                <button className="link-btn" onClick={(e) => { e.stopPropagation(); go(`/tx/${n.linkedTxId}`); }}>
                  <Icon name="link" size={14} /> معاملة {show(state.tx[n.linkedTxId].number)}
                </button>
              )}
            </div>
          </div>
        ))}
        <div className="thread-item thread-add">
          <span className="knot" />
          <button className="btn ghost block" onClick={() => setNode('new')}><Icon name="plus" />إضافة سابقة</button>
        </div>
      </div>

      <Eyebrow count={(tx.movements || []).length}>الحركات</Eyebrow>
      <div className="card">
        <div className="moves">
          {[...(tx.movements || [])].map((m, i) => ({ ...m, i })).sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.i - a.i).map((m) => (
            <div key={m.id} className="move">
              <div>{show(m.text)}</div>
              <div className="tiny muted">{fmtHijri(m.date)} · {relDays(m.date)}</div>
            </div>
          ))}
        </div>
      </div>

      {(letters.length > 0 || alerts.length > 0) && (
        <>
          <Eyebrow>مرتبط بها</Eyebrow>
          <div className="list">
            {letters.map((l) => (
              <div key={l.id} className="item tap" onClick={() => go(`/letters/${l.id}`)}>
                <Icon name="letter" style={{ color: 'var(--copper)' }} />
                <div className="grow"><div className="t">{l.subject || 'خطاب بلا موضوع'}</div><div className="s">{l.status === 'approved' ? 'معتمد' : 'مسودة'}</div></div>
              </div>
            ))}
            {alerts.map((a) => (
              <div key={a.id} className="item tap" onClick={() => go(`/alerts/${a.id}`)}>
                <Icon name="bell" style={{ color: 'var(--copper)' }} />
                <div className="grow"><div className="t">{a.title}</div><div className="s">{a.due ? `${fmtHijri(a.due)} · ${relDays(a.due, todayIso())}` : 'بلا تاريخ'}</div></div>
              </div>
            ))}
          </div>
        </>
      )}

      <Eyebrow>المرفقات</Eyebrow>
      <div className="card"><Attachments list={tx.attachments || []} onChange={(list) => store.save('tx', { ...tx, attachments: list })} /></div>

      {tx.notes && (<><Eyebrow>ملاحظات</Eyebrow><div className="card"><p style={{ whiteSpace: 'pre-wrap' }}>{show(tx.notes)}</p></div></>)}

      <button className="btn danger block" style={{ marginTop: 24 }} onClick={del}><Icon name="trash" />حذف المعاملة</button>

      {node && <NodeSheet tx={tx} node={node === 'new' ? null : node.node} onClose={() => setNode(null)} />}
      {move && <MoveSheet tx={tx} stage={move.stage} onClose={() => setMove(null)} />}
    </>
  );
}
