// قاعدة اتجاه الأرقام في الملفات المصدَّرة:
// doc: بالترتيب البصري (السنة أولاً) في مقطع واحد.  docx: بالترتيب الرسمي في مقاطع RTL منفصلة.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { toVisualOrder, buildRtf } from '../src/lib/export-doc.js';
import { segments, docxBuffer } from '../src/lib/export-docx.js';
import { composeLetter, newLetter } from '../src/lib/letters.js';
import { DEFAULT_SETTINGS } from '../src/lib/store.js';
import { show } from '../src/lib/digits.js';

const body = show('إشارة إلى محضر لجنة المكاتب رقم 1797/88/48 وتاريخ 26/6/1448هـ، الوارد برقم 308/455/48 وتاريخ 28/6/1448هـ.');
const letter = (recipient) => newLetter({ recipient, number: '308/455/48', date: '2026-12-18', attachCount: 2, subject: 'تجديد عقد', body });

/** يفك ترميز \uN? في RTF إلى نص. */
const rtfText = (rtf) => rtf.replace(/\\u(-?\d+)\?/g, (_, n) => String.fromCharCode(n < 0 ? 65536 + Number(n) : Number(n)));

test('doc: الترتيب البصري للأرقام المركّبة', () => {
  assert.equal(toVisualOrder('١٧٩٧/٨٨/٤٨'), '٤٨/٨٨/١٧٩٧');
  assert.equal(toVisualOrder('٣٠٨\u200F/\u200F٤٥٥\u200F/\u200F٤٨'), '٤٨/٤٥٥/٣٠٨');
  assert.equal(toVisualOrder('٢٨/٦/١٤٤٨هـ'), '١٤٤٨/٦/٢٨هـ');
  assert.equal(toVisualOrder('عدد (٢) و١٢٬٥٠٠ ريال'), 'عدد (٢) و١٢٬٥٠٠ ريال'); // الأرقام المفردة لا تتغير
});

test('doc: الملف لا يحوي علامات اتجاه خفية والأرقام فيه بالترتيب البصري', () => {
  const rtf = buildRtf(composeLetter(letter('deputy'), { settings: DEFAULT_SETTINGS }));
  assert.ok(rtf.startsWith('{\\rtf1'));
  assert.ok(rtf.includes('\\rtldoc'));
  const text = rtfText(rtf);
  assert.ok(!/[\u200E\u200F]/.test(text), 'لا RLM/LRM في doc');
  assert.ok(text.includes('رقم ٤٨/٨٨/١٧٩٧ وتاريخ ١٤٤٨/٦/٢٦هـ'));
  assert.ok(text.includes('الوارد برقم ٤٨/٤٥٥/٣٠٨ وتاريخ ١٤٤٨/٦/٢٨هـ'));
  assert.ok(text.includes('٤٨/٤٥٥/٣٠٨')); // رقم الخطاب في الترويسة
  assert.ok(text.includes('١٤٤٨/٧/٩هـ')); // تاريخ الخطاب
  assert.ok(!text.includes('١٧٩٧/٨٨/٤٨'), 'لا يبقى أي رقم بالترتيب الرسمي في doc');
  assert.ok(text.includes('آمل التكرم بالاطلاع والتوجيه بما ترونه مناسباً.'));
  assert.ok(text.includes('عبد المجيد بن متعب الغفيري'));
});

test('docx: كل جزء وكل شرطة في مقطع مستقل بالترتيب الرسمي', () => {
  const seg = segments('رقم ١٧٩٧‏/‏٨٨‏/‏٤٨ وتاريخ ٢٦/٦/١٤٤٨هـ');
  assert.deepEqual(seg, ['رقم ', '١٧٩٧', '\u200F/\u200F', '٨٨', '\u200F/\u200F', '٤٨', ' وتاريخ ', '٢٦', '\u200F/\u200F', '٦', '\u200F/\u200F', '١٤٤٨', 'هـ']);
});

test('docx: المستند يحفظ الأرقام بالترتيب الرسمي في مقاطع RTL', async () => {
  const buf = await docxBuffer(composeLetter(letter('dept'), { settings: DEFAULT_SETTINGS }));
  const dir = mkdtempSync(join(tmpdir(), 'diwan-'));
  try {
    const f = join(dir, 'a.docx');
    writeFileSync(f, buf);
    const xml = execFileSync('unzip', ['-p', f, 'word/document.xml']).toString('utf8');
    const runs = [...xml.matchAll(/<w:r>(.*?)<\/w:r>/gs)].map((m) => ({ rtl: m[1].includes('<w:rtl/>'), t: (m[1].match(/<w:t[^>]*>([^<]*)<\/w:t>/) || [])[1] ?? '' }));
    const texts = runs.map((r) => r.t);
    const i = texts.indexOf('١٧٩٧');
    assert.ok(i > 0, 'الجزء الأول من الرقم في مقطع مستقل');
    assert.deepEqual(texts.slice(i, i + 5), ['١٧٩٧', '\u200F/\u200F', '٨٨', '\u200F/\u200F', '٤٨']);
    const j = texts.indexOf('٢٨');
    assert.deepEqual(texts.slice(j, j + 6), ['٢٨', '\u200F/\u200F', '٦', '\u200F/\u200F', '١٤٤٨', 'هـ.']);
    assert.ok(runs.filter((r) => r.t).every((r) => r.rtl), 'كل المقاطع RTL');
    assert.ok(xml.includes('<w:bidi/>'), 'الفقرات ثنائية الاتجاه');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
