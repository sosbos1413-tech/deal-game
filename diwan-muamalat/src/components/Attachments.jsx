import { useEffect, useRef, useState } from 'react';
import * as store from '../lib/store.js';
import { toAr } from '../lib/digits.js';
import Icon from './Icon.jsx';
import { confirmDialog, toast } from './ui.jsx';

/** رابط مؤقت لمرفق مفكوك التشفير في الذاكرة فقط. */
export function useAttachmentUrl(meta) {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    let u = null, alive = true;
    if (meta) store.attachmentBlob(meta).then((b) => { if (b && alive) { u = URL.createObjectURL(b); setUrl(u); } });
    return () => { alive = false; if (u) URL.revokeObjectURL(u); };
  }, [meta?.id]); // eslint-disable-line
  return url;
}

function Thumb({ meta, onOpen }) {
  const url = useAttachmentUrl(meta.type.startsWith('image/') ? meta : null);
  return (
    <button className="thumb" onClick={() => onOpen(meta)} aria-label={meta.name}>
      {url ? <img src={url} alt="" /> : <Icon name={meta.type === 'application/pdf' ? 'pdf' : 'file'} />}
      <span className="fname">{meta.name}</span>
    </button>
  );
}

export function Viewer({ meta, onClose, onDelete }) {
  const url = useAttachmentUrl(meta);
  return (
    <div className="viewer" role="dialog" aria-label={meta.name}>
      <div className="bar">
        <button className="icon-btn" onClick={onClose} aria-label="إغلاق"><Icon name="x" /></button>
        <div className="grow ellipsis">{meta.name}</div>
        {onDelete && <button className="icon-btn" onClick={onDelete} aria-label="حذف"><Icon name="trash" /></button>}
      </div>
      <div className="body">
        {!url ? <span style={{ color: '#fff' }}>…</span>
          : meta.type.startsWith('image/') ? <img src={url} alt={meta.name} />
          : meta.type === 'application/pdf' ? <iframe src={url} title={meta.name} />
          : <a href={url} download={meta.name} style={{ color: '#fff' }}>فتح الملف</a>}
      </div>
    </div>
  );
}

/** أزرار الإضافة: تصوير أو اختيار صورة/PDF. */
export function AddAttachment({ onAdd, label = 'إضافة مرفق' }) {
  const cam = useRef(null), pick = useRef(null);
  const [busy, setBusy] = useState(false);
  const handle = async (files) => {
    if (!files?.length) return;
    setBusy(true);
    const added = [];
    for (const f of files) {
      if (f.size > 40e6) { toast('الملف أكبر من ٤٠ ميجابايت'); continue; }
      added.push(await store.addAttachment(f));
    }
    setBusy(false);
    if (added.length) onAdd(added);
  };
  return (
    <div className="btn-row">
      <button type="button" className="btn ghost small" disabled={busy} onClick={() => cam.current.click()}><Icon name="camera" />تصوير</button>
      <button type="button" className="btn ghost small" disabled={busy} onClick={() => pick.current.click()}><Icon name="file" />{busy ? 'جارٍ التشفير…' : label}</button>
      <input ref={cam} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { handle([...e.target.files]); e.target.value = ''; }} />
      <input ref={pick} type="file" accept="image/*,application/pdf" multiple hidden onChange={(e) => { handle([...e.target.files]); e.target.value = ''; }} />
    </div>
  );
}

export default function Attachments({ list = [], onChange, editable = true }) {
  const [open, setOpen] = useState(null);
  const del = async (m) => {
    if (!(await confirmDialog({ title: 'حذف المرفق', message: `حذف «${m.name}» نهائياً من الجهاز؟`, ok: 'حذف', danger: true }))) return;
    await store.deleteAttachment(m.id);
    onChange(list.filter((x) => x.id !== m.id));
    setOpen(null);
  };
  return (
    <div>
      {list.length > 0 && (
        <div className="thumbs" style={{ marginBottom: 10 }}>
          {list.map((m) => <Thumb key={m.id} meta={m} onOpen={setOpen} />)}
        </div>
      )}
      {editable && <AddAttachment onAdd={(added) => onChange([...list, ...added])} label={list.length ? `إضافة (${toAr(list.length)})` : 'صورة أو PDF'} />}
      {open && <Viewer meta={open} onClose={() => setOpen(null)} onDelete={editable ? () => del(open) : null} />}
    </div>
  );
}
