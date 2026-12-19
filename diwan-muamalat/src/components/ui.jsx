import { useEffect, useLayoutEffect, useRef, useState, useId } from 'react';
import Icon from './Icon.jsx';
import { toAr, toLatin, fixEditing, PLACEHOLDER } from '../lib/digits.js';
import { isoToHijri, hijriToIso, todayIso, fmtGreg, daysBetween } from '../lib/hijri.js';

// ——— الختم الدائري ———
export function Stamp({ text, size = 70, rotate = -12, ring = 'ديوان المعاملات' }) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const lines = String(text).split(' ');
  const two = lines.length > 1 && text.length > 6;
  return (
    <svg className="stamp" width={size} height={size} viewBox="0 0 72 72" style={{ transform: `rotate(${rotate}deg)` }} aria-label={text} role="img">
      <defs>
        {/* يبدأ المسار من الأسفل ويُوسَّط النص أعلاه: مع اتجاه RTL يخرج النص من المسار إن بدأ من طرفه */}
        <path id={`c${id}`} d="M36 63.5 a27.5 27.5 0 1 1 0 -55 a27.5 27.5 0 1 1 0 55" />
      </defs>
      <circle cx="36" cy="36" r="34" fill="none" stroke="currentColor" strokeWidth="2" />
      <circle cx="36" cy="36" r="22" fill="none" stroke="currentColor" strokeWidth="1" />
      <text fontSize="6.6" fill="currentColor" fontWeight="700" textAnchor="middle">
        <textPath href={`#c${id}`} startOffset="50%">{`✦ ${ring} ✦ ${ring} ✦`}</textPath>
      </text>
      {two ? (
        <text x="36" y="36" textAnchor="middle" fill="currentColor" fontWeight="700" fontSize="10.5">
          <tspan x="36" dy="-2">{lines[0]}</tspan>
          <tspan x="36" dy="12">{lines.slice(1).join(' ')}</tspan>
        </text>
      ) : (
        <text x="36" y="40.5" textAnchor="middle" fill="currentColor" fontWeight="700" fontSize={text.length > 4 ? 11 : 13}>{text}</text>
      )}
    </svg>
  );
}

// ——— حلقة المهلة ———
export function DeadlineRing({ due, span = 30, size = 44, urgentDays = 3, today = todayIso() }) {
  const left = daysBetween(today, due);
  const r = 17, c = 2 * Math.PI * r;
  const frac = left === null ? 0 : Math.max(0, Math.min(1, left / span));
  const color = left === null ? 'var(--line)' : left <= urgentDays ? 'var(--brick)' : left <= 7 ? 'var(--amber)' : 'var(--olive)';
  const label = left === null ? '؟' : left < 0 ? 'فات' : toAr(left);
  return (
    <div className="ring" style={{ width: size, height: size }} title={left === null ? '' : `${toAr(left)} يوماً`}>
      <svg width={size} height={size} viewBox="0 0 42 42">
        <circle cx="21" cy="21" r={r} fill="none" stroke="var(--line-soft)" strokeWidth="4" />
        <circle cx="21" cy="21" r={r} fill="none" stroke={color} strokeWidth="4" strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={left !== null && left < 0 ? 0 : c * (1 - frac)} />
      </svg>
      <div className="val">
        <div>
          <b style={{ color }}>{label}</b>
          {left !== null && left >= 0 && <small>{left === 1 ? 'يوم' : 'يوماً'}</small>}
        </div>
      </div>
    </div>
  );
}

// ——— حقل نصي: أرقام هندية واتجاه صحيح أثناء الكتابة ———
function useCaretFix(value, onChange) {
  const ref = useRef(null);
  const caret = useRef(null);
  useLayoutEffect(() => {
    if (caret.current !== null && ref.current && document.activeElement === ref.current) {
      ref.current.setSelectionRange(caret.current, caret.current);
      caret.current = null;
    }
  }, [value]);
  const handle = (e) => {
    const { value: v, caret: c } = fixEditing(e.target.value, e.target.selectionStart);
    caret.current = c;
    onChange(v);
  };
  return [ref, handle];
}

export function TextInput({ value, onChange, placeholder, ...rest }) {
  const [ref, handle] = useCaretFix(value, onChange);
  return <input ref={ref} className="input" value={value || ''} onChange={handle} placeholder={placeholder} dir="rtl" {...rest} />;
}

export function TextArea({ value, onChange, placeholder, rows = 7, ...rest }) {
  const [ref, handle] = useCaretFix(value, onChange);
  return <textarea ref={ref} className="textarea" value={value || ''} onChange={handle} placeholder={placeholder} rows={rows} dir="rtl" {...rest} />;
}

export function Field({ label, hint, hintKind, children }) {
  return (
    <div className="field">
      {label && <label>{label}</label>}
      {children}
      {hint && <div className={`hint ${hintKind || ''}`}>{hint}</div>}
    </div>
  );
}

/** حقل رقمي: يعرض أرقاماً هندية ويعيد قيمة رقمية أو null. */
export function NumberInput({ value, onChange, allowDecimal = true, placeholder, ...rest }) {
  const [text, setText] = useState(value === null || value === undefined ? '' : toAr(String(value)));
  useEffect(() => {
    const cur = toLatin(text).replace(/[٬,]/g, '').replace('٫', '.');
    if (String(value ?? '') !== cur) setText(value === null || value === undefined ? '' : toAr(String(value)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return (
    <input
      className="input" inputMode={allowDecimal ? 'decimal' : 'numeric'} dir="rtl" placeholder={placeholder}
      value={text}
      onChange={(e) => {
        let raw = toLatin(e.target.value).replace(/[٬,\s]/g, '').replace(/[٫]/g, '.');
        raw = raw.replace(allowDecimal ? /[^0-9.]/g : /[^0-9]/g, '');
        const parts = raw.split('.');
        if (parts.length > 2) raw = parts[0] + '.' + parts.slice(1).join('');
        setText(toAr(raw).replace('.', '٫'));
        onChange(raw === '' || raw === '.' ? null : Number(raw));
      }}
      {...rest}
    />
  );
}

/** تاريخ هجري (يوم/شهر/سنة) يُخزَّن ISO ميلادياً. */
export function HijriField({ value, onChange, allowToday = true }) {
  const h = value ? isoToHijri(value) : null;
  const [d, setD] = useState(h ? String(h.d) : '');
  const [m, setM] = useState(h ? String(h.m) : '');
  const [y, setY] = useState(h ? String(h.y) : '');
  const [bad, setBad] = useState(false);

  useEffect(() => {
    const hh = value ? isoToHijri(value) : null;
    if (hh) { setD(String(hh.d)); setM(String(hh.m)); setY(String(hh.y)); setBad(false); }
    else if (value === null) { /* اترك ما يكتبه المستخدم */ }
  }, [value]);

  const update = (nd, nm, ny) => {
    setD(nd); setM(nm); setY(ny);
    if (!nd && !nm && !ny) { setBad(false); onChange(null); return; }
    if (nd && nm && ny && ny.length === 4) {
      const iso = hijriToIso(nd, nm, ny);
      setBad(!iso);
      onChange(iso || null);
    } else {
      setBad(false);
      if (value) onChange(null);
    }
  };
  const digits = (s, max) => toLatin(s).replace(/[^0-9]/g, '').slice(0, max);
  return (
    <div>
      <div className="date-field">
        <input className="input" inputMode="numeric" aria-label="اليوم" placeholder="يوم" value={toAr(d)} onChange={(e) => update(digits(e.target.value, 2), m, y)} />
        <input className="input" inputMode="numeric" aria-label="الشهر" placeholder="شهر" value={toAr(m)} onChange={(e) => update(d, digits(e.target.value, 2), y)} />
        <input className="input" inputMode="numeric" aria-label="السنة" placeholder="سنة" value={toAr(y)} onChange={(e) => update(d, m, digits(e.target.value, 4))} />
        {allowToday ? (
          <button type="button" className="btn ghost small" onClick={() => onChange(todayIso())}>اليوم</button>
        ) : <span />}
      </div>
      <div className={`hint ${bad ? 'err' : ''}`} style={{ marginTop: 4, fontSize: 12.5 }}>
        {bad ? 'تاريخ غير موجود في تقويم أم القرى' : value ? `يوافق ${fmtGreg(value)}` : 'هجري: يوم / شهر / سنة — يُترك فارغاً إن لم يُعرف'}
      </div>
    </div>
  );
}

export function Select({ value, onChange, options, placeholder }) {
  return (
    <select className="select" value={value ?? ''} onChange={(e) => onChange(e.target.value || null)}>
      {placeholder !== undefined && <option value="">{placeholder}</option>}
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}

export function Switch({ checked, onChange, label }) {
  return (
    <label className="switch" aria-label={label}>
      <input type="checkbox" checked={!!checked} onChange={(e) => onChange(e.target.checked)} />
      <span />
    </label>
  );
}

// ——— ورقة منبثقة ———
export function Sheet({ open, onClose, title, children, actions }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => e.key === 'Escape' && onClose?.();
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="sheet-back" onClick={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title}>
        <div className="sheet-grip" />
        <div className="sheet-head">
          <h2>{title}</h2>
          {actions}
          <button className="icon-btn" onClick={onClose} aria-label="إغلاق"><Icon name="x" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

// ——— رسائل قصيرة وتأكيد ———
let toastFn = null;
export function toast(msg) { toastFn?.(msg); }
export function ToastHost() {
  const [msg, setMsg] = useState(null);
  useEffect(() => {
    toastFn = (m) => { setMsg(m); clearTimeout(toastFn.t); toastFn.t = setTimeout(() => setMsg(null), 2600); };
    return () => { toastFn = null; };
  }, []);
  return msg ? <div className="toast" role="status">{msg}</div> : null;
}

let confirmFn = null;
export function confirmDialog(opts) {
  return new Promise((resolve) => confirmFn ? confirmFn({ ...opts, resolve }) : resolve(window.confirm(opts.message)));
}
export function ConfirmHost() {
  const [o, setO] = useState(null);
  useEffect(() => { confirmFn = setO; return () => { confirmFn = null; }; }, []);
  if (!o) return null;
  const done = (v) => { o.resolve(v); setO(null); };
  return (
    <Sheet open title={o.title || 'تأكيد'} onClose={() => done(false)}>
      <div style={{ marginBottom: 16, whiteSpace: 'pre-line' }}>{o.message}</div>
      {o.choices ? (
        <div className="list">
          {o.choices.map((c) => (
            <button key={c.value} className={`btn block ${c.kind || ''}`} onClick={() => done(c.value)}>
              {c.icon && <Icon name={c.icon} />}{c.label}
            </button>
          ))}
          <button className="btn ghost block" onClick={() => done(false)}>{o.cancel || 'إلغاء'}</button>
        </div>
      ) : (
        <div className="btn-row">
          <button className={`btn ${o.danger ? 'danger' : ''}`} onClick={() => done(true)}>{o.ok || 'متابعة'}</button>
          <button className="btn ghost" onClick={() => done(false)}>{o.cancel || 'إلغاء'}</button>
        </div>
      )}
    </Sheet>
  );
}

/** تصدير ملف: بطلب صريح في كل مرة — حفظ على الجهاز أو مشاركة يختار المستخدم جهتها. */
export async function exportFile(blob, name, what = 'الملف') {
  const file = typeof File !== 'undefined' ? new File([blob], name, { type: blob.type }) : null;
  const canShare = !!(file && navigator.canShare && navigator.canShare({ files: [file] }));
  const choice = await confirmDialog({
    title: 'تصدير ' + what,
    message: `اسم الملف: ${name}\nلن يُرسل شيء إلى أي جهة إلا إذا اخترت المشاركة بنفسك.`,
    choices: [
      { value: 'save', label: 'حفظ على الجهاز', icon: 'download' },
      ...(canShare ? [{ value: 'share', label: 'مشاركة…', icon: 'share', kind: 'ghost' }] : []),
    ],
  });
  if (choice === 'save') {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name; a.rel = 'noopener';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    return true;
  }
  if (choice === 'share') {
    try { await navigator.share({ files: [file], title: name }); return true; } catch { return false; }
  }
  return false;
}

export function Empty({ children }) {
  return <div className="empty">{children}</div>;
}

export function Eyebrow({ children, count, action }) {
  return (
    <div className="eyebrow">
      <span>{children}{count !== undefined && <span className="count"> ({toAr(count)})</span>}</span>
      {action}
    </div>
  );
}

/** يبرز (....) في النص المعروض. */
export function WithPlaceholders({ text }) {
  const parts = String(text).split(/(\(\.{3,}\)|\.{4,}|…)/g);
  return parts.map((p, i) => (/^\(?\.{3,}\)?$|^…$/.test(p) ? <span key={i} className="ph">{p}</span> : p));
}

export { PLACEHOLDER };
