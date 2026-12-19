import { useEffect, useMemo, useRef, useState } from 'react';
import * as store from '../lib/store.js';
import { back, go } from '../lib/router.js';
import {
  composeLetter, templateOf, recipientOf, defaultAddressee, referenceParagraph, letterHash, exportName,
  OPENING, CLOSING,
} from '../lib/letters.js';
import { auditLetter, applyFix, applyFixes, CATS } from '../lib/audit.js';
import { chainConflicts } from '../lib/conflicts.js';
import { show, toAr, safeFileName, uid, stripMarks } from '../lib/digits.js';
import { fmtHijri, todayIso } from '../lib/hijri.js';
import { docBlob } from '../lib/export-doc.js';
import {
  Field, TextInput, TextArea, HijriField, NumberInput, Select, Sheet, Eyebrow, Stamp, toast, confirmDialog, exportFile,
} from '../components/ui.jsx';
import Paper from '../components/Paper.jsx';
import Icon from '../components/Icon.jsx';
import { RecipientPicker } from './Letters.jsx';

const SEV = { error: 'خطأ', warn: 'تنبيه', info: 'اقتراح' };

export default function LetterEditor({ id }) {
  const state = store.useApp();
  const stored = state.letter[id];
  const [l, setL] = useState(() => (stored ? structuredClone(stored) : null));
  const [snap, setSnap] = useState(null); // { hash, result }
  const [ack, setAck] = useState(false);
  const [picked, setPicked] = useState(new Set());
  const [pickRecipient, setPickRecipient] = useState(false);
  const [full, setFull] = useState(false);
  const [custom, setCustom] = useState('');
  const timer = useRef(null);
  const auditRef = useRef(null);
  const dirty = useRef(false);

  // حفظ تلقائي هادئ لما يكتبه المستخدم
  useEffect(() => {
    if (!l || !stored || !dirty.current) return;
    dirty.current = false;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => store.save('letter', l), 500);
    return () => clearTimeout(timer.current);
  }, [l]); // eslint-disable-line

  const ctx = { settings: state.settings, offices: state.office, txs: state.tx };
  const model = useMemo(() => (l ? composeLetter(l, ctx) : null), [l, state.settings, state.office]); // eslint-disable-line
  const hash = useMemo(() => (l ? letterHash(l, state.settings) : ''), [l, state.settings]);
  if (!l) return <div className="empty">الخطاب غير موجود</div>;

  const t = templateOf(l);
  const signer = state.settings.signers[t.signer];
  const approved = l.status === 'approved';
  const tx = l.txId ? state.tx[l.txId] : null;
  const office = l.officeId ? state.office[l.officeId] : null;
  const set = (patch) => { if (!approved) { dirty.current = true; setL((x) => ({ ...x, ...patch })); } };
  const fresh = snap && snap.hash === hash;
  const result = fresh ? snap.result : null;

  const runAudit = (letter = l) => {
    const r = auditLetter(letter, ctx);
    setSnap({ hash: letterHash(letter, state.settings), result: r });
    setAck(false);
    setPicked(new Set(r.issues.filter((x) => x.to !== undefined && x.field && x.severity !== 'info').map((x) => x.id)));
    setTimeout(() => auditRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  };
  const fixOne = (issue) => { const next = applyFix(l, issue); dirty.current = true; setL(next); runAudit(next); toast('طُبّق التصحيح'); };
  const fixPicked = () => {
    const list = result.issues.filter((x) => picked.has(x.id));
    if (!list.length) return;
    const next = applyFixes(l, list);
    dirty.current = true; setL(next); runAudit(next); toast(`طُبّق ${toAr(list.length)} تصحيح`);
  };

  const approve = async () => {
    const rec = {
      ...l, status: 'approved', approvedAt: Date.now(),
      audit: { hash, errors: result.errors, warns: result.warns, infos: result.infos, ready: result.ready, acknowledged: !result.ready, at: result.checkedAt },
    };
    setL(rec);
    await store.save('letter', rec);
    if (tx) {
      await store.save('tx', { ...tx, movements: [...(tx.movements || []), { id: uid(), date: todayIso(), text: `اعتُمد ${t.kindLabel} إلى ${recipientOf(l.recipient).label}${l.subject ? `: ${stripMarks(l.subject)}` : ''}`, stage: tx.stage }] });
    }
    toast('اعتُمد الخطاب');
  };
  const unapprove = async () => {
    if (!(await confirmDialog({ title: 'إلغاء الاعتماد', message: 'يعود الخطاب مسودة، ويلزم التدقيق من جديد قبل اعتماده.', ok: 'إلغاء الاعتماد' }))) return;
    const rec = { ...l, status: 'draft', approvedAt: null, audit: null };
    setL(rec); setSnap(null);
    await store.save('letter', rec);
  };
  const doExport = async () => {
    const name = safeFileName(exportName(l, tx), t.format);
    const blob = t.format === 'docx'
      ? await (await import('../lib/export-docx.js')).docxBlob(model)
      : docBlob(model);
    await exportFile(blob, name, t.kindLabel);
  };
  const del = async () => {
    if (!(await confirmDialog({ title: 'حذف الخطاب', message: 'يُحذف الخطاب من الجهاز نهائياً.', ok: 'حذف', danger: true }))) return;
    clearTimeout(timer.current);
    await store.remove('letter', l.id);
    back('/letters');
  };

  const changeRecipient = (rid) => {
    setPickRecipient(false);
    set({ recipient: rid, officeId: rid === 'office' ? (l.officeId || tx?.officeId || null) : null, addressee: defaultAddressee(rid, rid === 'office' ? state.office[l.officeId || tx?.officeId] : null) });
  };

  const copyOptions = [...new Set([
    ...state.settings.copyTitles,
    ...Object.values(state.office).map((o) => o.directorTitle).filter(Boolean),
    ...(l.copies || []),
  ])];
  const txs = Object.values(state.tx).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  const conflicts = tx ? chainConflicts(tx).filter((c) => !c.soft) : [];
  const byCat = result ? Object.keys(CATS).map((k) => ({ k, list: result.issues.filter((x) => x.cat === k) })) : [];

  return (
    <>
      {approved && (
        <div className="verdict ok" style={{ marginTop: 0, marginBottom: 12 }}>
          <Stamp text="معتمد" size={64} />
          <div className="grow">
            <h3>معتمد</h3>
            <div className="small">{l.approvedAt ? fmtHijri(todayIso(new Date(l.approvedAt))) : ''}{l.audit?.acknowledged ? ' · بإقرارك بالملاحظات المتبقية' : ' · اجتاز قائمة التدقيق'}</div>
          </div>
        </div>
      )}

      <fieldset disabled={approved} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
        <Eyebrow>الجهة والقالب</Eyebrow>
        <div className="card ribbon">
          <div className="spread">
            <div>
              <div className="bold" style={{ fontSize: 17 }}>{recipientOf(l.recipient).label}</div>
              <div className="small muted">{recipientOf(l.recipient).hint}</div>
            </div>
            <button className="btn ghost small" onClick={() => setPickRecipient(true)}>تغيير</button>
          </div>
          <div className="list small" style={{ gap: 2, marginTop: 10 }}>
            <div>القالب: <b>«{t.name}»</b></div>
            <div>الموقّع: <b>{signer.title} {signer.name}</b></div>
            <div>التصدير: <b>Word ‎.{t.format}</b>{t.request ? ' · ينتهي بعبارة «آمل التكرم بالاطلاع والتوجيه بما ترونه مناسباً»' : ''}</div>
          </div>
          {l.recipient === 'office' && (
            <Field label="المكتب">
              <Select value={l.officeId} placeholder="— اختر المكتب —" onChange={(v) => set({ officeId: v, addressee: defaultAddressee('office', state.office[v]) })}
                options={Object.values(state.office).map((o) => ({ value: o.id, label: o.name }))} />
            </Field>
          )}
          <Field label="المخاطَب" hint={office?.directorTitle ? `المسمى الصحيح: ${office.directorTitle}` : null}>
            <TextInput value={l.addressee} onChange={(v) => set({ addressee: v })} />
          </Field>
        </div>

        <Eyebrow>المعاملة</Eyebrow>
        <div className="card">
          <Select value={l.txId} placeholder="— بلا معاملة —" onChange={(v) => set({ txId: v })}
            options={txs.map((x) => ({ value: x.id, label: `${stripMarks(x.number || '')} ${stripMarks(x.subject || '')}`.trim() }))} />
          {tx && (
            <div className="btn-row" style={{ marginTop: 10 }}>
              <button className="btn ghost small" onClick={() => {
                const ref = referenceParagraph(tx);
                set({ body: l.body?.trim() ? `${ref}\n${l.body}` : ref });
                toast('أُدرجت فقرة الإشارة: ما لا يُعرف بقي (....)');
              }}>إدراج فقرة الإشارة</button>
              <button className="btn ghost small" onClick={() => go(`/tx/${tx.id}`)}>فتح المعاملة</button>
            </div>
          )}
          {conflicts.length > 0 && (
            <div className="notice brick small" style={{ marginTop: 10 }}><Icon name="alert" /><span>في سلسلة السوابق {toAr(conflicts.length)} تعارض: {conflicts[0].title}</span></div>
          )}
        </div>

        <Eyebrow>الرأس</Eyebrow>
        <div className="card">
          <div className="grid2">
            <Field label="رقم الخطاب"><TextInput value={l.number} onChange={(v) => set({ number: v })} placeholder="يُترك إن لم يُعرف" /></Field>
            <Field label="المرفقات">
              <div className="row">
                <div className="grow"><NumberInput value={l.attachCount} allowDecimal={false} onChange={(v) => set({ attachCount: v })} placeholder="(....)" /></div>
              </div>
            </Field>
          </div>
          <div className="row" style={{ marginTop: -6, marginBottom: 8, gap: 6 }}>
            <button className="chip" aria-pressed={l.attachCount === 0} onClick={() => set({ attachCount: 0 })}>لا يوجد</button>
            <button className="chip" aria-pressed={l.attachCount === null} onClick={() => set({ attachCount: null })}>غير محدد</button>
          </div>
          <Field label="التاريخ"><HijriField value={l.date} onChange={(v) => set({ date: v })} /></Field>
          <Field label="الموضوع"><TextArea value={l.subject} onChange={(v) => set({ subject: v })} rows={2} /></Field>
        </div>

        <Eyebrow>النص</Eyebrow>
        <div className="card">
          <div className="small muted" style={{ marginBottom: 6 }}>{OPENING}</div>
          <TextArea value={l.body} onChange={(v) => set({ body: v })} rows={9}
            placeholder="اكتب المختصر المفيد. ما لا تعرفه اكتبه (....) ولا تخمّنه." />
          {t.request && <div className="small muted" style={{ marginTop: 6 }}>{t.request}</div>}
          <div className="small muted">{CLOSING}</div>
        </div>

        <Eyebrow>الصور</Eyebrow>
        <div className="card">
          <p className="tiny muted" style={{ marginBottom: 4 }}>«صورة لسعادة … سلمه الله،» للجهات المطلوبة فقط.</p>
          {copyOptions.map((c) => (
            <label key={c} className="check">
              <input type="checkbox" checked={(l.copies || []).includes(c)}
                onChange={(e) => set({ copies: e.target.checked ? [...(l.copies || []), c] : l.copies.filter((x) => x !== c) })} />
              <span>{c}</span>
            </label>
          ))}
          <div className="row" style={{ marginTop: 6 }}>
            <div className="grow"><TextInput value={custom} onChange={setCustom} placeholder="جهة أخرى (المسمى)" /></div>
            <button className="btn ghost small" onClick={() => { if (custom.trim()) { set({ copies: [...(l.copies || []), custom.trim()] }); setCustom(''); } }}>إضافة</button>
          </div>
        </div>
      </fieldset>

      <Eyebrow action={<button className="link-btn" onClick={() => setFull(true)}><Icon name="eye" size={16} /> ملء الشاشة</button>}>المعاينة</Eyebrow>
      <div className="paper-wrap"><Paper model={model} /></div>

      {!approved && (
        <div ref={auditRef}>
          <Eyebrow>قائمة التدقيق قبل التوقيع</Eyebrow>
          {!result ? (
            <div className="card">
              {snap && <div className="notice small" style={{ marginBottom: 10 }}><Icon name="alert" /><span>تغيّر الخطاب بعد آخر تدقيق — أعد التدقيق.</span></div>}
              <p className="small muted" style={{ marginBottom: 10 }}>
                يفحص: الإملاء والهمزات، الأرقام والتواريخ والمبالغ ومجاميعها، أرقام الخطابات المحال إليها وتواريخها ووارداتها، المرفقات، الجهة والمسمى والموقّع، والإيجاز. لا يعدّل شيئاً إلا بموافقتك.
              </p>
              <button className="btn block" onClick={() => runAudit()}><Icon name="check" />{snap ? 'إعادة التدقيق' : 'تشغيل التدقيق'}</button>
            </div>
          ) : (
            <div className="card">
              <div className="cats">
                {byCat.map(({ k, list }) => {
                  const e = list.filter((x) => x.severity === 'error').length;
                  const w = list.filter((x) => x.severity === 'warn').length;
                  return (
                    <div key={k} className="cat-row">
                      <span className={`dot ${e ? 'error' : w ? 'warn' : 'ok'}`} />
                      <span>{CATS[k]}</span>
                      <span className="n">{e || w ? `${toAr(e + w)} ملاحظة` : 'سليم'}{list.length - e - w ? ` · ${toAr(list.length - e - w)} اقتراح` : ''}</span>
                    </div>
                  );
                })}
              </div>

              {result.issues.length > 0 && (
                <>
                  <div className="spread" style={{ marginBottom: 4 }}>
                    <b className="small">جدول التصحيحات</b>
                    <button className="btn small" disabled={!picked.size} onClick={fixPicked}>تطبيق المحدد ({toAr(picked.size)})</button>
                  </div>
                  <div style={{ overflowX: 'auto' }}>
                    <table className="fix-table">
                      <thead><tr><th /><th>الموضع</th><th>الحالي ← المقترح</th><th /></tr></thead>
                      <tbody>
                        {result.issues.map((x) => (
                          <tr key={x.id}>
                            <td>
                              {x.to !== undefined && x.field
                                ? <input type="checkbox" aria-label="تحديد" checked={picked.has(x.id)} onChange={(e) => { const s = new Set(picked); e.target.checked ? s.add(x.id) : s.delete(x.id); setPicked(s); }} style={{ accentColor: 'var(--burgundy)' }} />
                                : <span className={`dot ${x.severity}`} title={SEV[x.severity]} />}
                            </td>
                            <td className="tiny" style={{ whiteSpace: 'nowrap' }}><span className={`dot ${x.severity}`} /> {x.where}</td>
                            <td>
                              {x.from && <span className="from">{show(x.from)}</span>}
                              {x.to !== undefined && <> ← <span className="to">{x.to === '' ? '(حذف)' : show(x.to)}</span></>}
                              <div className="why">{x.reason}</div>
                            </td>
                            <td>{x.to !== undefined && x.field && <button className="btn ghost small" onClick={() => fixOne(x)}>تطبيق</button>}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}

              <div className={`verdict ${result.ready ? 'ok' : 'no'}`}>
                <Stamp text={result.ready ? 'جاهز' : 'يُعدَّل'} size={60} />
                <div className="grow">
                  <h3>{result.ready ? 'جاهز للتوقيع' : 'يحتاج تعديل'}</h3>
                  <div className="small">{toAr(result.errors)} خطأ · {toAr(result.warns)} تنبيه · {toAr(result.infos)} اقتراح</div>
                </div>
              </div>

              {!result.ready && (
                <label className="check" style={{ marginTop: 10 }}>
                  <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} />
                  <span className="small">اطلعت على الملاحظات المتبقية وأقرّ بها{result.issues.some((x) => x.cat === 'dots') ? '، ومنها مواضع (....) لم تُعبّأ' : ''}.</span>
                </label>
              )}
              {(result.ready || ack) && (
                <button className="btn olive block" style={{ marginTop: 10 }} onClick={approve}><Icon name="check" />اعتماد</button>
              )}
            </div>
          )}
        </div>
      )}

      {approved && (
        <>
          <Eyebrow>التصدير</Eyebrow>
          <div className="card">
            <button className="btn block" onClick={doExport}><Icon name="download" />تصدير Word ‎(.{t.format})</button>
            <p className="tiny muted" style={{ marginTop: 8 }}>
              {t.format === 'doc'
                ? 'الأرقام في ملف doc مخزّنة بالترتيب البصري (السنة أولاً) لتظهر في Word بترتيبها الرسمي.'
                : 'الأرقام في ملف docx مخزّنة بالترتيب الرسمي في مقاطع منفصلة من اليمين إلى اليسار.'}
            </p>
            {tx && l.recipient === 'deputy' && tx.stage !== 'deputy' && (
              <button className="btn ghost block" style={{ marginTop: 8 }} onClick={async () => {
                await store.save('tx', { ...tx, stage: 'deputy', movements: [...(tx.movements || []), { id: uid(), date: todayIso(), text: 'رُفعت المذكرة للوكيل', stage: 'deputy' }] });
                toast('المعاملة الآن «عند الوكيل»');
              }}>نقل المعاملة إلى «عند الوكيل»</button>
            )}
            <button className="btn ghost block" style={{ marginTop: 8 }} onClick={unapprove}>إلغاء الاعتماد للتعديل</button>
          </div>
        </>
      )}

      <button className="btn danger block" style={{ marginTop: 24 }} onClick={del}><Icon name="trash" />حذف الخطاب</button>

      <Sheet open={pickRecipient} onClose={() => setPickRecipient(false)} title="إلى أي جهة؟">
        <RecipientPicker onPick={changeRecipient} />
      </Sheet>
      {full && (
        <Sheet open title="المعاينة" onClose={() => setFull(false)}>
          <Paper model={model} full />
        </Sheet>
      )}
    </>
  );
}
