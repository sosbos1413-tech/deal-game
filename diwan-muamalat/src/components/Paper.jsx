import { WithPlaceholders } from './ui.jsx';

/** معاينة الخطاب على ورقة: نفس النموذج الذي يُصدَّر. */
export default function Paper({ model: m, full = false }) {
  return (
    <div className={`paper ${full ? 'full' : ''}`} dir="rtl">
      <div className="p-head">
        <div className="p-org">{m.org.map((l, i) => <div key={i}>{l}</div>)}</div>
        <div className="p-meta">
          {m.meta.map((x) => <div key={x.label}><b>{x.label}: </b><WithPlaceholders text={x.value} /></div>)}
        </div>
      </div>
      {m.title && <div className="p-title">{m.title}</div>}
      <div className="p-subject">الموضوع: <WithPlaceholders text={m.subject} /></div>
      <div className="p-addr"><span><WithPlaceholders text={m.addressee} /></span><span>{m.honorific}</span></div>
      <div>{m.opening}</div>
      {m.paragraphs.map((p, i) => <p key={i} className="p-body"><WithPlaceholders text={p} /></p>)}
      {m.request && <p className="p-body">{m.request}</p>}
      <div className="p-closing">{m.closing}</div>
      <div className="p-sign">
        <div>
          <div>{m.signer.title}</div>
          <div className="gap" />
          <div>{m.signer.name}</div>
        </div>
      </div>
      {m.copies.length > 0 && <div className="p-copies">{m.copies.map((c, i) => <div key={i}>{c}</div>)}</div>}
    </div>
  );
}
