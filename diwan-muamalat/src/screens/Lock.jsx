import { useEffect, useState } from 'react';
import * as store from '../lib/store.js';
import * as vault from '../lib/crypto.js';
import { toAr } from '../lib/digits.js';
import Icon from '../components/Icon.jsx';
import { Stamp } from '../components/ui.jsx';

const MIN = 6;

function Keypad({ onDigit, onDel, left }) {
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];
  return (
    <div className="keypad">
      {keys.map((k) => <button key={k} className="key" onClick={() => onDigit(k)}>{toAr(k)}</button>)}
      {left || <span />}
      <button className="key" onClick={() => onDigit('0')}>{toAr('0')}</button>
      <button className="key fn" onClick={onDel} aria-label="حذف"><Icon name="backspace" /></button>
    </div>
  );
}

function Dots({ n, shake, max = 8 }) {
  return (
    <div className={`pin-dots ${shake ? 'shake' : ''}`} aria-live="polite" aria-label={`${toAr(n)} أرقام`}>
      {Array.from({ length: Math.max(MIN, Math.min(max, n + (n >= MIN ? 1 : 0))) }, (_, i) => <i key={i} className={i < n ? 'on' : ''} />)}
    </div>
  );
}

export default function Lock() {
  const { phase } = store.useApp();
  return phase === 'setup' ? <Setup /> : <Unlock />;
}

function Unlock() {
  const [pin, setPin] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [shake, setShake] = useState(false);
  const [bio, setBio] = useState(false);
  const [wait, setWait] = useState(0);

  useEffect(() => {
    vault.getMeta().then((m) => {
      setBio(!!m?.prf);
      if (m?.fails >= 5) {
        const ms = Math.min(5 * 60, 30 * 2 ** (m.fails - 5)) * 1000 - (Date.now() - (m.lastFail || 0));
        if (ms > 0) setWait(Math.ceil(ms / 1000));
      }
    });
  }, []);
  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const submit = async (p) => {
    setBusy(true);
    try {
      await store.unlock(p);
    } catch {
      setErr('الرمز غير صحيح');
      setShake(true);
      setTimeout(() => setShake(false), 320);
      setPin('');
      const m = await vault.getMeta();
      if (m?.fails >= 5) setWait(Math.min(5 * 60, 30 * 2 ** (m.fails - 5)));
    }
    setBusy(false);
  };

  const tryBio = async () => {
    setErr('');
    try { await store.unlockBio(); } catch { setErr('تعذر الفتح بالبصمة — استعمل الرمز'); }
  };
  useEffect(() => { if (bio) tryBio(); /* محاولة تلقائية مرة واحدة */ }, [bio]); // eslint-disable-line

  const digit = (d) => { if (busy || wait) return; setErr(''); setPin((p) => (p.length < 12 ? p + d : p)); };

  return (
    <div className="lock">
      <Stamp text="مقفل" size={88} rotate={-10} />
      <h1>ديوان المعاملات</h1>
      <p>أدخل رمز القفل</p>
      <Dots n={pin.length} shake={shake} max={12} />
      <div className="err">{wait ? `محاولات كثيرة — انتظر ${toAr(wait)} ثانية` : err}</div>
      <Keypad
        onDigit={digit}
        onDel={() => setPin((p) => p.slice(0, -1))}
        left={bio ? <button className="key fn" onClick={tryBio} aria-label="البصمة"><Icon name="finger" /></button> : null}
      />
      <button className="btn ghost" style={{ marginTop: 18, minWidth: 200 }} disabled={pin.length < MIN || busy || wait > 0} onClick={() => submit(pin)}>
        {busy ? 'جارٍ الفتح…' : 'فتح'}
      </button>
    </div>
  );
}

function Setup() {
  const [step, setStep] = useState('welcome'); // welcome | pin | confirm
  const [pin, setPin] = useState('');
  const [first, setFirst] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const { persistent } = store.useApp();

  if (step === 'welcome') {
    return (
      <div className="lock">
        <Stamp text="الديوان" size={96} rotate={-10} />
        <h1>ديوان المعاملات</h1>
        <p style={{ maxWidth: 340, marginTop: 6 }}>مساعدك لمتابعة المعاملات وتجهيز الخطابات والمذكرات.</p>
        <div className="card" style={{ marginTop: 22 }}>
          <div className="row top-align" style={{ marginBottom: 8 }}>
            <Icon name="shield" style={{ color: 'var(--olive)', flex: 'none' }} />
            <div className="small">بياناتك تبقى على هذا الجهاز فقط، مشفّرة برمز قفل تختاره. لا حسابات ولا خوادم ولا تحليلات.</div>
          </div>
          {!persistent && <div className="notice small" style={{ marginTop: 6 }}><Icon name="alert" /><span>وضع المعاينة: هذا المتصفح لا يسمح بالحفظ، فتُفقد البيانات عند الإغلاق.</span></div>}
        </div>
        <div className="choice">
          <button className="btn" style={{ background: 'var(--copper)' }} onClick={() => setStep('pin')}>إنشاء رمز القفل</button>
        </div>
      </div>
    );
  }

  const isConfirm = step === 'confirm';
  const done = async () => {
    if (!isConfirm) {
      if (pin.length < MIN) return;
      if (/^(\d)\1+$/.test(pin) || '0123456789012'.includes(pin) || '9876543210987'.includes(pin)) {
        setErr('رمز سهل التخمين — اختر غيره');
        setPin('');
        return;
      }
      setFirst(pin); setPin(''); setErr(''); setStep('confirm');
      return;
    }
    if (pin !== first) { setErr('الرمزان غير متطابقين'); setPin(''); return; }
    setBusy(true);
    await store.setupVault(pin);
  };
  return (
    <div className="lock">
      <Stamp text="الديوان" size={80} rotate={-10} />
      <h1 style={{ fontSize: 22 }}>{isConfirm ? 'أعد إدخال الرمز' : 'اختر رمز القفل'}</h1>
      <p className="small">{isConfirm ? 'للتأكيد' : `من ${toAr(MIN)} أرقام على الأقل — يُشفَّر به كل ما تحفظه`}</p>
      <Dots n={pin.length} max={12} />
      <div className="err">{err}</div>
      <Keypad onDigit={(d) => { setErr(''); setPin((p) => (p.length < 12 ? p + d : p)); }} onDel={() => setPin((p) => p.slice(0, -1))} />
      <button className="btn" style={{ marginTop: 18, minWidth: 200, background: 'var(--copper)' }} disabled={pin.length < MIN || busy} onClick={done}>
        {busy ? 'جارٍ التشفير…' : isConfirm ? 'تأكيد' : 'التالي'}
      </button>
    </div>
  );
}
