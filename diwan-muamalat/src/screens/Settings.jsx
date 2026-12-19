import { useEffect, useRef, useState } from 'react';
import * as store from '../lib/store.js';
import * as vault from '../lib/crypto.js';
import * as db from '../lib/db.js';
import { askPermission, notifySupported, syncBackground } from '../lib/notify.js';
import { addDemo, removeDemo, hasDemo } from '../lib/demo.js';
import { toAr, safeFileName } from '../lib/digits.js';
import { todayIso } from '../lib/hijri.js';
import { loadStoredFonts, fontStatus } from '../lib/fonts.js';
import { Eyebrow, Field, TextInput, NumberInput, Switch, Sheet, toast, confirmDialog, exportFile } from '../components/ui.jsx';
import Icon from '../components/Icon.jsx';

function Row({ title, sub, children }) {
  return (
    <div className="switch-row">
      <div className="grow"><div>{title}</div>{sub && <div className="tiny muted">{sub}</div>}</div>
      {children}
    </div>
  );
}

export default function Settings() {
  const state = store.useApp();
  const s = state.settings;
  const [bioOk, setBioOk] = useState(false);
  const [bioOn, setBioOn] = useState(false);
  const [pinSheet, setPinSheet] = useState(false);
  const [backup, setBackup] = useState(null); // 'export' | 'import'
  const [fonts, setFonts] = useState(fontStatus());
  const fontReg = useRef(null), fontBold = useRef(null), importRef = useRef(null);
  const [signers, setSigners] = useState(s.signers);
  const [newCopy, setNewCopy] = useState('');

  useEffect(() => {
    vault.biometricSupported().then(setBioOk);
    vault.getMeta().then((m) => setBioOn(!!m?.prf));
    const t = setInterval(() => setFonts(fontStatus()), 1500);
    return () => clearInterval(t);
  }, []);

  const theme = state.plain.theme || 'light';

  const toggleBio = async (on) => {
    try {
      if (on) { await vault.enableBiometric(store.getDek()); toast('فُعّل الفتح بالبصمة'); }
      else { await vault.disableBiometric(); toast('أُوقف الفتح بالبصمة'); }
      setBioOn(on);
    } catch (e) {
      toast(e.message === 'prf-unsupported' ? 'هذا الجهاز لا يدعم الفتح الآمن بالبصمة في المتصفح' : 'تعذّر تفعيل البصمة');
    }
  };

  const toggleNotify = async (on) => {
    if (on) {
      const p = await askPermission();
      if (p !== 'granted') { toast('لم يُسمح بالإشعارات'); return; }
    }
    await store.saveSettings({ notify: on });
  };

  const uploadFont = async (file, weight) => {
    if (!file) return;
    const buf = await file.arrayBuffer();
    try {
      const face = new FontFace('AL-Mohanad', buf, { weight: String(weight) });
      await face.load();
      await db.set('plain', `font:${weight}`, buf);
      document.fonts.add(face);
      toast(weight === 700 ? 'حُمّل خط المهند العريض' : 'حُمّل خط المهند');
      setFonts(fontStatus());
    } catch {
      toast('الملف ليس خطاً صالحاً');
    }
  };

  return (
    <>
      <Eyebrow>المظهر</Eyebrow>
      <div className="card">
        <div className="seg">
          {[['light', 'نهاري'], ['dark', 'ليلي'], ['auto', 'حسب الجهاز']].map(([v, l]) => (
            <button key={v} aria-pressed={theme === v} onClick={() => store.setPlain({ theme: v })}>{l}</button>
          ))}
        </div>
        <div style={{ marginTop: 12 }}>
          <Row title="خط المهند" sub={fonts.regular ? `محمّل${fonts.bold ? ' مع العريض' : ' — العريض غير محمّل (يُحاكى)'}` : 'غير محمّل — يُستعمل الخط البديل'}>
            <span className={`pill ${fonts.regular ? 'olive' : 'amber'}`}>{fonts.regular ? 'المهند' : 'بديل'}</span>
          </Row>
          <div className="btn-row" style={{ marginTop: 6 }}>
            <button className="btn ghost small" onClick={() => fontReg.current.click()}>ملف الخط العادي</button>
            <button className="btn ghost small" onClick={() => fontBold.current.click()}>ملف الخط العريض</button>
          </div>
          <input ref={fontReg} type="file" accept=".ttf,.otf,.woff,.woff2,font/*" hidden onChange={(e) => uploadFont(e.target.files[0], 400)} />
          <input ref={fontBold} type="file" accept=".ttf,.otf,.woff,.woff2,font/*" hidden onChange={(e) => uploadFont(e.target.files[0], 700)} />
          <p className="tiny muted" style={{ marginTop: 6 }}>يُحفظ الخط على هذا الجهاز ولا يُجلب من الإنترنت.</p>
        </div>
      </div>

      <Eyebrow>القفل والخصوصية</Eyebrow>
      <div className="card">
        <Row title="الفتح بالبصمة أو الوجه" sub={bioOk ? 'يفك التشفير بمفتاح يحفظه الجهاز' : 'غير متاح في هذا المتصفح'}>
          <Switch checked={bioOn} onChange={toggleBio} label="البصمة" />
        </Row>
        <Row title="القفل التلقائي بعد" sub="دقائق دون استعمال">
          <div style={{ width: 90 }}><NumberInput value={s.autoLockMin} allowDecimal={false} onChange={(v) => store.saveSettings({ autoLockMin: Math.max(1, Math.min(60, v || 5)) })} /></div>
        </Row>
        <div className="btn-row" style={{ marginTop: 10 }}>
          <button className="btn ghost small" onClick={() => setPinSheet(true)}>تغيير رمز القفل</button>
          <button className="btn ghost small" onClick={() => store.lock()}><Icon name="lock" />قفل الآن</button>
        </div>
        <div className="notice olive small" style={{ marginTop: 12 }}>
          <Icon name="shield" />
          <span>كل البيانات مشفّرة (AES-256) على هذا الجهاز فقط. لا خوادم ولا تحليلات ولا روابط عامة. أي تصدير أو مشاركة يكون بطلبك في كل مرة.</span>
        </div>
      </div>

      <Eyebrow>التنبيهات</Eyebrow>
      <div className="card">
        <Row title="إشعارات الجوال" sub={notifySupported() ? 'عند فتح التطبيق: المهل العاجلة والمعاملات بلا رد' : 'غير مدعومة في هذا المتصفح'}>
          <Switch checked={s.notify} onChange={toggleNotify} label="الإشعارات" />
        </Row>
        <Row title="إظهار التفاصيل في الإشعار" sub="عند الإيقاف يظهر عدد التنبيهات فقط (أخصّ)">
          <Switch checked={!!s.notifyDetails} onChange={(v) => store.saveSettings({ notifyDetails: v })} label="التفاصيل" />
        </Row>
        <Row title="تذكير يومي في الخلفية" sub="أندرويد/كروم بعد تثبيت التطبيق. تُحفظ التواريخ فقط بلا عناوين">
          <Switch checked={!!s.bgNotify} onChange={async (v) => { await store.saveSettings({ bgNotify: v }); const ok = await syncBackground(store.getState()); if (v && !ok) toast('الجهاز لا يدعم التذكير في الخلفية — استعمل «إضافة إلى التقويم»'); }} label="الخلفية" />
        </Row>
        <div className="grid2" style={{ marginTop: 10 }}>
          <Field label="مهلة عاجلة (أيام)"><NumberInput value={s.urgentDays} allowDecimal={false} onChange={(v) => store.saveSettings({ urgentDays: v ?? 3 })} /></Field>
          <Field label="بلا رد بعد (أيام)"><NumberInput value={s.waitDays} allowDecimal={false} onChange={(v) => store.saveSettings({ waitDays: v ?? 7 })} /></Field>
        </div>
      </div>

      <Eyebrow>الموقّعون والقوالب</Eyebrow>
      <div className="card">
        <p className="tiny muted" style={{ marginBottom: 8 }}>يُختار الموقّع تلقائياً حسب الجهة: الإدارات والوكيل (مذكرة) ← المدير العام المكلف، والوكالات ← الوكيل.</p>
        {[['dg', 'المدير العام'], ['deputy', 'الوكيل']].map(([k, l]) => (
          <div key={k} className="grid2">
            <Field label={`${l}: المسمى`}><TextInput value={signers[k].title} onChange={(v) => setSigners({ ...signers, [k]: { ...signers[k], title: v } })} /></Field>
            <Field label="الاسم"><TextInput value={signers[k].name} onChange={(v) => setSigners({ ...signers, [k]: { ...signers[k], name: v } })} /></Field>
          </div>
        ))}
        <Field label="سطرا الجهة في رأس الخطاب">
          <TextInput value={s.orgLines[0]} onChange={(v) => store.saveSettings({ orgLines: [v, s.orgLines[1]] })} />
          <div style={{ height: 6 }} />
          <TextInput value={s.orgLines[1]} onChange={(v) => store.saveSettings({ orgLines: [s.orgLines[0], v] })} />
        </Field>
        <button className="btn small" onClick={() => { store.saveSettings({ signers }); toast('حُفظ الموقّعون'); }}>حفظ الموقّعين</button>
        <div className="field" style={{ marginTop: 14 }}>
          <div className="label">جهات «صورة لسعادة …»</div>
          {s.copyTitles.map((c) => (
            <div key={c} className="spread small" style={{ padding: '4px 0' }}>
              <span>{c}</span>
              <button className="icon-btn" aria-label="حذف" onClick={() => store.saveSettings({ copyTitles: s.copyTitles.filter((x) => x !== c) })}><Icon name="x" size={16} /></button>
            </div>
          ))}
          <div className="row">
            <div className="grow"><TextInput value={newCopy} onChange={setNewCopy} placeholder="مسمى الجهة" /></div>
            <button className="btn ghost small" onClick={() => { if (newCopy.trim()) { store.saveSettings({ copyTitles: [...s.copyTitles, newCopy.trim()] }); setNewCopy(''); } }}>إضافة</button>
          </div>
        </div>
      </div>

      <Eyebrow>البيانات</Eyebrow>
      <div className="card">
        <div className="btn-row">
          <button className="btn ghost small" onClick={() => setBackup('export')}><Icon name="download" />نسخة احتياطية مشفّرة</button>
          <button className="btn ghost small" onClick={() => importRef.current.click()}>استعادة نسخة</button>
        </div>
        <input ref={importRef} type="file" accept=".diwan,application/json" hidden onChange={(e) => { if (e.target.files[0]) setBackup({ file: e.target.files[0] }); e.target.value = ''; }} />
        <div className="btn-row" style={{ marginTop: 8 }}>
          {hasDemo(state)
            ? <button className="btn ghost small" onClick={async () => { await removeDemo(); toast('حُذفت البيانات التجريبية'); }}>حذف البيانات التجريبية</button>
            : <button className="btn ghost small" onClick={async () => { await addDemo(); toast('أُضيفت بيانات تجريبية'); }}>إضافة بيانات تجريبية</button>}
        </div>
        {!state.persistent && <div className="notice small" style={{ marginTop: 10 }}><Icon name="alert" /><span>وضع المعاينة: هذا المتصفح لا يحفظ البيانات.</span></div>}
        <button className="btn danger block" style={{ marginTop: 14 }} onClick={async () => {
          if (!(await confirmDialog({ title: 'مسح كل البيانات', message: 'تُمسح كل المعاملات والخطابات والمكاتب والتنبيهات والمرفقات ورمز القفل من هذا الجهاز نهائياً.', ok: 'مسح كل شيء', danger: true }))) return;
          await store.wipeEverything();
        }}>مسح كل البيانات من الجهاز</button>
      </div>
      <p className="tiny muted" style={{ textAlign: 'center', marginTop: 16 }}>ديوان المعاملات · النسخة {toAr('0.1.0')}</p>

      {pinSheet && <PinSheet onClose={() => setPinSheet(false)} />}
      {backup && <BackupSheet mode={backup} onClose={() => setBackup(null)} />}
    </>
  );
}

function PinSheet({ onClose }) {
  const [a, setA] = useState(''), [b, setB] = useState('');
  const ok = /^\d{6,12}$/.test(a) && a === b;
  return (
    <Sheet open title="تغيير رمز القفل" onClose={onClose}>
      <Field label="الرمز الجديد (٦ أرقام فأكثر)"><input className="input" type="password" inputMode="numeric" value={a} onChange={(e) => setA(e.target.value.replace(/\D/g, ''))} /></Field>
      <Field label="تأكيده"><input className="input" type="password" inputMode="numeric" value={b} onChange={(e) => setB(e.target.value.replace(/\D/g, ''))} /></Field>
      <button className="btn block" disabled={!ok} onClick={async () => { await vault.changePin(store.getDek(), a); toast('تغيّر رمز القفل'); onClose(); }}>حفظ</button>
    </Sheet>
  );
}

function BackupSheet({ mode, onClose }) {
  const [pw, setPw] = useState(''), [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);
  const isExport = mode === 'export';
  const go = async () => {
    setBusy(true);
    try {
      if (isExport) {
        const text = await vault.sealWithPassword(pw, await store.snapshot());
        await exportFile(new Blob([text], { type: 'application/json' }), safeFileName(`ديوان المعاملات نسخة ${toAr(todayIso())}`, 'diwan'), 'النسخة الاحتياطية');
        onClose();
      } else {
        const snap = await vault.openWithPassword(pw, await mode.file.text());
        if (!(await confirmDialog({ title: 'استعادة النسخة', message: 'تحل النسخة محل كل البيانات الحالية على هذا الجهاز.', ok: 'استعادة', danger: true }))) { setBusy(false); return; }
        await store.restore(snap);
        toast('استُعيدت النسخة');
        onClose();
      }
    } catch {
      toast(isExport ? 'تعذّر إنشاء النسخة' : 'كلمة المرور غير صحيحة أو الملف تالف');
    }
    setBusy(false);
  };
  return (
    <Sheet open title={isExport ? 'نسخة احتياطية مشفّرة' : 'استعادة نسخة'} onClose={onClose}>
      <p className="small muted" style={{ marginBottom: 10 }}>{isExport ? 'تُشفَّر النسخة بكلمة مرور تختارها الآن. احفظها في مكان آمن: بدونها لا تُفتح النسخة.' : 'أدخل كلمة مرور النسخة.'}</p>
      <Field label="كلمة مرور النسخة"><input className="input" type="password" value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
      {isExport && <Field label="تأكيدها"><input className="input" type="password" value={pw2} onChange={(e) => setPw2(e.target.value)} /></Field>}
      <button className="btn block" disabled={busy || pw.length < 8 || (isExport && pw !== pw2)} onClick={go}>
        {busy ? 'جارٍ…' : isExport ? 'إنشاء النسخة' : 'فتح النسخة'}
      </button>
      {pw.length > 0 && pw.length < 8 && <div className="hint err small" style={{ marginTop: 6 }}>٨ أحرف على الأقل</div>}
    </Sheet>
  );
}

export { loadStoredFonts };
