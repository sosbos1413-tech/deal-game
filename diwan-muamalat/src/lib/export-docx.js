// تصدير docx (قالب «لمخاطبة الإدارات»).
// قاعدة الأرقام في docx: تُخزَّن بالترتيب الرسمي يوم/شهر/سنة ورقم/إدارة/سنة،
// كل جزء وكل شرطة في مقطع (run) مستقل باتجاه RTL: ١٧٩٧ | / | ٨٨ | / | ٤٨
// وللاحتياط يحمل مقطع الشرطة علامة RLM على جانبيه، فيظهر الترتيب صحيحاً أيضاً في
// البرامج التي تتجاهل اتجاه المقطع (LibreOffice وغيره)، ولا يتغير شيء في Word.
import {
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, WidthType, AlignmentType, BorderStyle, TableLayoutType,
} from 'docx';
import { stripMarks, toAr } from './digits.js';

const NUM_RE = /(?<![٠-٩/])[٠-٩]+(?:\/[٠-٩]+)+(?![٠-٩/])/g;
const SLASH = '\u200F/\u200F';
const FONT = 'AL-Mohanad';
const FONT_BOLD = 'AL-Mohanad Bold';

/** تقسيم النص إلى مقاطع: الأرقام المركّبة تُفكّك أجزاءً وشرطات بالترتيب الرسمي. */
export function segments(text) {
  const t = toAr(stripMarks(text));
  const out = [];
  let last = 0;
  for (const m of t.matchAll(NUM_RE)) {
    if (m.index > last) out.push(t.slice(last, m.index));
    m[0].split('/').forEach((p, i) => { if (i) out.push(SLASH); out.push(p); });
    last = m.index + m[0].length;
  }
  if (last < t.length) out.push(t.slice(last));
  return out.filter((s) => s !== '');
}

function runs(text, { bold = false, size = 16 } = {}) {
  const name = bold ? FONT_BOLD : FONT;
  return segments(text).map((s) => new TextRun({
    text: s,
    rightToLeft: true,
    font: { ascii: name, hAnsi: name, cs: name, eastAsia: name },
    size: size * 2,
    sizeComplexScript: size * 2,
  }));
}

// محاذاة فعلية على الصفحة: مكتبة docx تعكس left/right تلقائياً في الفقرات ثنائية الاتجاه
// لأن Word يفسّرها منطقياً هناك. RIGHT هنا = يمين الصفحة (بداية السطر العربي).
const AL = { start: AlignmentType.RIGHT, end: AlignmentType.LEFT, center: AlignmentType.CENTER, justify: AlignmentType.BOTH };

function p(children, { align = 'start', after = 120, before = 0, line = 360, firstLine = 0, keepNext = false } = {}) {
  return new Paragraph({
    bidirectional: true,
    alignment: AL[align],
    spacing: { after, before, line },
    indent: firstLine ? { firstLine } : undefined,
    keepNext,
    children,
  });
}

const NONE = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
const noBorders = { top: NONE, bottom: NONE, left: NONE, right: NONE, insideHorizontal: NONE, insideVertical: NONE };

function table(cells, widths) {
  return new Table({
    visuallyRightToLeft: true,
    layout: TableLayoutType.FIXED,
    width: { size: widths.reduce((a, b) => a + b, 0), type: WidthType.DXA },
    columnWidths: widths,
    borders: noBorders,
    rows: [new TableRow({
      children: cells.map((paras, i) => new TableCell({
        width: { size: widths[i], type: WidthType.DXA },
        borders: { top: NONE, bottom: NONE, left: NONE, right: NONE },
        children: paras.length ? paras : [p([])],
      })),
    })],
  });
}

export function buildDocx(m) {
  const W = 11906, MARGIN = 1418, textW = W - 2 * MARGIN;
  const half = Math.round(textW * 0.55);
  const children = [
    table([
      m.org.map((l) => p(runs(l, { bold: true, size: 14 }), { align: 'center', after: 40, line: 300 })),
      m.meta.map((x) => p([...runs(`${x.label}: `, { bold: true, size: 14 }), ...runs(x.value, { size: 14 })], { after: 40, line: 300 })),
    ], [half, textW - half]),
    p([], { after: 120 }),
  ];
  if (m.title) children.push(p(runs(m.title, { bold: true, size: 20 }), { align: 'center', after: 160 }));
  children.push(p([...runs('الموضوع: ', { bold: true }), ...runs(m.subject, { bold: true })], { after: 200 }));
  const a = Math.round(textW * 0.75);
  children.push(table([
    [p(runs(m.addressee, { bold: true, size: 17 }), { after: 0 })],
    [p(runs(m.honorific, { bold: true, size: 17 }), { align: 'end', after: 0 })],
  ], [a, textW - a]));
  children.push(p(runs(m.opening), { before: 120 }));
  for (const para of m.paragraphs) children.push(p(runs(para), { align: 'justify', firstLine: 567 }));
  if (m.request) children.push(p(runs(m.request), { align: 'justify', firstLine: 567 }));
  children.push(p(runs(m.closing), { align: 'center', before: 120, after: 360, keepNext: true }));
  const s = Math.round(textW * 0.5);
  children.push(table([
    [p([])],
    [
      p(runs(m.signer.title, { bold: true }), { align: 'center', after: 480 }),
      p(runs(m.signer.name, { bold: true }), { align: 'center' }),
    ],
  ], [s, textW - s]));
  if (m.copies.length) {
    children.push(p([], { after: 240 }));
    for (const c of m.copies) children.push(p(runs(c, { size: 13 }), { after: 40, line: 280 }));
  }

  return new Document({
    creator: 'ديوان المعاملات',
    title: m.subject,
    styles: { default: { document: { run: { font: FONT, size: 32, rightToLeft: true } } } },
    sections: [{
      properties: {
        page: { size: { width: W, height: 16838 }, margin: { top: MARGIN, bottom: MARGIN, left: MARGIN, right: MARGIN } },
        // اتجاه القسم من اليمين
        bidi: true,
      },
      children,
    }],
  });
}

export async function docxBlob(m) {
  return Packer.toBlob(buildDocx(m));
}

export async function docxBuffer(m) {
  return Packer.toBuffer(buildDocx(m));
}
