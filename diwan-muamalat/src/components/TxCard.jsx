import { stageOf, txParty, lastMove } from '../lib/model.js';
import { show, toAr } from '../lib/digits.js';
import { fmtHijri, relDays } from '../lib/hijri.js';
import { chainConflicts } from '../lib/conflicts.js';
import { go } from '../lib/router.js';
import { Stamp } from './ui.jsx';
import Icon from './Icon.jsx';

/** بطاقة المعاملة: غلاف ملف بلسان يحمل الرقم، وشريط نحاسي، وختم المرحلة. */
export default function TxCard({ tx, offices, compact = false, action }) {
  const m = lastMove(tx);
  const conflicts = chainConflicts(tx).filter((c) => !c.soft).length;
  return (
    <div className="folder tap" onClick={() => go(`/tx/${tx.id}`)} role="link" tabIndex={0}
      onKeyDown={(e) => e.key === 'Enter' && go(`/tx/${tx.id}`)}>
      <div className="folder-tab">{tx.number ? `معاملة ${show(tx.number)}` : 'معاملة (....)'}</div>
      <Stamp text={stageOf(tx.stage).stamp} size={compact ? 58 : 66} />
      <h3 className="clamp2">{show(tx.subject) || '(....)'}</h3>
      <div className="meta">
        <span>{txParty(tx, offices)}</span>
        {tx.inNumber && <span>وارد {show(tx.inNumber)}{tx.inDate ? ` في ${fmtHijri(tx.inDate)}` : ''}</span>}
      </div>
      <div className="meta" style={{ marginTop: 4 }}>
        {tx.stage === 'awaiting' && <span className="pill amber">ننتظر رداً من {tx.awaitingFrom || '(....)'}</span>}
        {m && <span>آخر حركة {relDays(m.date)}{!compact ? `: ${m.text}` : ''}</span>}
        {conflicts > 0 && <span className="pill brick"><Icon name="alert" size={14} /> {toAr(conflicts)} تعارض</span>}
      </div>
      {action && <div style={{ marginTop: 10 }} onClick={(e) => e.stopPropagation()}>{action}</div>}
    </div>
  );
}
