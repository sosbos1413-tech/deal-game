// يولّد مذكرة تجريبية بصيغة doc لفحص الأرقام بصرياً بعد تحويلها إلى PDF.
import { writeFileSync } from 'node:fs';
import { composeLetter, newLetter } from '../src/lib/letters.js';
import { DEFAULT_SETTINGS } from '../src/lib/store.js';
import { buildRtf } from '../src/lib/export-doc.js';
import { bidiFix } from '../src/lib/digits.js';

const out = process.argv[2] || 'sample.doc';
const letter = newLetter({
  recipient: 'deputy',
  number: bidiFix('٣٠٨/٤٥٥/٤٨'),
  date: '2026-12-17',
  attachCount: 2,
  subject: 'تجديد عقد إيجار مقر مكتب مصر',
  body: bidiFix('إشارة إلى محضر اللجنة رقم ١٧٩٧/٨٨/٤٨ وتاريخ ٢٦/٦/١٤٤٨هـ، الوارد برقم ٣٠٨/٤٥٥/٤٨ وتاريخ ٢٨/٦/١٤٤٨هـ، بشأن تجديد عقد إيجار مقر المكتب بمبلغ ١٢٬٥٠٠ ريال.\nوقد أوصت اللجنة بالتجديد لمدة سنة، ومرفق لسعادتكم نسخة من المحضر والعقد (عدد ٢ مرفقات).'),
  copies: ['مدير مكتب مصر'],
});
const m = composeLetter(letter, { settings: DEFAULT_SETTINGS, offices: {} });
writeFileSync(out, buildRtf(m));
console.log('written', out);
