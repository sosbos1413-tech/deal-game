// يولّد خطاباً تجريبياً لمكتب (قالب الإدارات) بصيغة docx لفحص الأرقام.
import { writeFileSync } from 'node:fs';
import { composeLetter, newLetter } from '../src/lib/letters.js';
import { DEFAULT_SETTINGS } from '../src/lib/store.js';
import { docxBuffer } from '../src/lib/export-docx.js';
import { bidiFix } from '../src/lib/digits.js';

const out = process.argv[2] || 'sample.docx';
const offices = { eg: { id: 'eg', name: 'مكتب مصر', directorTitle: 'مدير مكتب مصر', prefix: '٣٥١' } };
const letter = newLetter({
  recipient: 'office', officeId: 'eg', addressee: 'سعادة مدير مكتب مصر',
  number: bidiFix('١٧٩٧/٨٨/٤٨'), date: '2026-12-15', attachCount: 0,
  subject: 'الرد على خطابكم بشأن تجديد العقد',
  body: bidiFix('إشارة إلى خطابكم رقم ٣٥١/٢٢٠/٤٨ وتاريخ ٢٦/٦/١٤٤٨هـ بشأن تجديد عقد الإيجار بمبلغ ١٢٬٥٠٠ ريال.\nنفيدكم بالموافقة على التجديد.'),
  copies: ['وكيل المكاتب والمراكز الخارجية'],
});
const m = composeLetter(letter, { settings: DEFAULT_SETTINGS, offices });
writeFileSync(out, await docxBuffer(m));
console.log('written', out);
