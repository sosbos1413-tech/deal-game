import { useState } from 'react';
import * as store from '../lib/store.js';
import { go } from '../lib/router.js';
import { RECIPIENTS, newLetter, templateOf, recipientOf, defaultAddressee } from '../lib/letters.js';
import { show, toAr } from '../lib/digits.js';
import { fmtHijri } from '../lib/hijri.js';
import { Empty, Sheet, Stamp } from '../components/ui.jsx';
import Icon from '../components/Icon.jsx';

export function RecipientPicker({ onPick }) {
  return (
    <div className="list">
      {RECIPIENTS.map((r) => {
        const t = templateOf({ recipient: r.id });
        return (
          <button key={r.id} className="item tap" style={{ textAlign: 'start' }} onClick={() => onPick(r.id)}>
            <Icon name={r.id === 'deputy' ? 'seal' : r.id === 'office' ? 'office' : 'letter'} style={{ color: 'var(--copper)' }} />
            <div className="grow">
              <div className="t">{r.label}</div>
              <div className="s">{r.hint} · قالب «{t.name}» · {t.format}</div>
            </div>
          </button>
        );
      })}
    </div>
  );
}

export default function Letters() {
  const { letter, tx } = store.useApp();
  const [pick, setPick] = useState(false);
  const list = Object.values(letter).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  const drafts = list.filter((l) => l.status !== 'approved');
  const approved = list.filter((l) => l.status === 'approved');

  const create = async (recipient) => {
    const l = await store.save('letter', newLetter({ recipient, addressee: defaultAddressee(recipient) }));
    setPick(false);
    go(`/letters/${l.id}`);
  };

  const Row = ({ l }) => {
    const t = templateOf(l);
    const linked = l.txId ? tx[l.txId] : null;
    return (
      <div className="card ribbon tap" style={{ position: 'relative', paddingInlineEnd: 76 }} onClick={() => go(`/letters/${l.id}`)}>
        <div className="eyebrow" style={{ margin: 0, fontSize: 12 }}>{t.kindLabel} · {recipientOf(l.recipient).label}</div>
        <h3 className="clamp2">{show(l.subject) || 'بلا موضوع'}</h3>
        <div className="small muted">
          {linked ? `معاملة ${show(linked.number || '(....)')} · ` : ''}{l.date ? fmtHijri(l.date) : 'بلا تاريخ'} · {t.format}
        </div>
        <div style={{ position: 'absolute', top: 10, insetInlineEnd: 10 }}>
          <Stamp text={l.status === 'approved' ? 'معتمد' : 'مسودة'} size={58} />
        </div>
      </div>
    );
  };

  return (
    <>
      {list.length === 0 && <Empty>لا خطابات بعد. أنشئ مذكرة أو خطاباً: يُختار القالب والموقّع تلقائياً حسب الجهة.</Empty>}
      {drafts.length > 0 && <div className="eyebrow">مسودات <span className="count">({toAr(drafts.length)})</span></div>}
      <div className="list">{drafts.map((l) => <Row key={l.id} l={l} />)}</div>
      {approved.length > 0 && <div className="eyebrow">معتمدة <span className="count">({toAr(approved.length)})</span></div>}
      <div className="list">{approved.map((l) => <Row key={l.id} l={l} />)}</div>
      <button className="fab" onClick={() => setPick(true)}><Icon name="plus" />خطاب</button>
      <Sheet open={pick} onClose={() => setPick(false)} title="إلى أي جهة؟">
        <RecipientPicker onPick={create} />
      </Sheet>
    </>
  );
}
