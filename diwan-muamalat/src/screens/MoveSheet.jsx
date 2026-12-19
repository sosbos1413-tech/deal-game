import { useState } from 'react';
import * as store from '../lib/store.js';
import { STAGES } from '../lib/model.js';
import { uid } from '../lib/digits.js';
import { todayIso } from '../lib/hijri.js';
import { Sheet, Field, TextInput, TextArea, HijriField, toast } from '../components/ui.jsx';

/** تسجيل حركة على المعاملة (تغيير المرحلة أو ملاحظة). */
export default function MoveSheet({ tx, preset, stage: initialStage, onClose }) {
  const ret = preset === 'return';
  const [stage, setStage] = useState(initialStage || (ret ? 'preparing' : tx.stage));
  const [from, setFrom] = useState(tx.awaitingFrom || '');
  const [date, setDate] = useState(todayIso());
  const [text, setText] = useState(ret ? 'عادت من الوكيل بتوجيه: ' : '');

  const save = async () => {
    const st = STAGES.find((s) => s.id === stage);
    const note = text.trim() || (stage !== tx.stage ? `انتقلت إلى «${stage === 'awaiting' ? `ننتظر رداً من ${from || '(....)'}` : st.label}»` : '');
    if (!note) { onClose(); return; }
    const movements = [...(tx.movements || []), { id: uid(), date: date || todayIso(), text: note, stage }];
    await store.save('tx', { ...tx, stage, awaitingFrom: stage === 'awaiting' ? from : tx.awaitingFrom, movements });
    toast('سُجّلت الحركة');
    onClose();
  };

  return (
    <Sheet open title={ret ? 'عادت من الوكيل' : 'حركة جديدة'} onClose={onClose}>
      <Field label="المرحلة">
        <div className="chips" style={{ flexWrap: 'wrap', paddingTop: 0 }}>
          {STAGES.map((s) => (
            <button key={s.id} className="chip" aria-pressed={stage === s.id} onClick={() => setStage(s.id)}>{s.id === 'awaiting' ? 'ننتظر رداً' : s.label}</button>
          ))}
        </div>
      </Field>
      {stage === 'awaiting' && (
        <Field label="ننتظر رداً من">
          <TextInput value={from} onChange={setFrom} placeholder="الجهة" />
        </Field>
      )}
      <Field label={ret ? 'التوجيه أو الملاحظة' : 'نص الحركة'}>
        <TextArea value={text} onChange={setText} rows={3} placeholder="مثال: أُحيلت إلى الإدارة المالية" />
      </Field>
      <Field label="التاريخ"><HijriField value={date} onChange={setDate} /></Field>
      <button className="btn block" onClick={save}>حفظ الحركة</button>
    </Sheet>
  );
}
