// تصدير بصيغة doc (قوالب الوكيل والوكالات): مستند RTF يفتحه Word مباشرة بامتداد ‎.doc‎.
// قاعدة الأرقام في doc: تُخزَّن بالترتيب البصري كما على الشاشة، السنة أولاً،
// في مقطع (run) واحد: ٤٨/٤٥٥/٣٠٨ و ١٤٤٨/٦/٢٨هـ ← تظهر في Word: ٣٠٨/٤٥٥/٤٨ و ٢٨/٦/١٤٤٨هـ.
import { stripMarks, toAr } from './digits.js';

const NUM_RE = /(?<![٠-٩/])[٠-٩]+(?:\/[٠-٩]+)+(?![٠-٩/])/g;

/** يحوّل الأرقام المركّبة من الترتيب الرسمي إلى الترتيب البصري (عكس الأجزاء). */
export function toVisualOrder(text) {
  return toAr(stripMarks(text)).replace(NUM_RE, (m) => m.split('/').reverse().join('/'));
}

function esc(s) {
  let out = '';
  for (const ch of s) {
    const c = ch.codePointAt(0);
    if (ch === '\\' || ch === '{' || ch === '}') out += '\\' + ch;
    else if (ch === '\n') out += '\\line ';
    else if (ch === '\t') out += '\\tab ';
    else if (c < 128) out += ch;
    else if (c > 0xffff) {
      const hi = Math.floor((c - 0x10000) / 0x400) + 0xd800, lo = ((c - 0x10000) % 0x400) + 0xdc00;
      out += `\\u${hi - 65536}?\\u${lo - 65536}?`;
    } else out += `\\u${c > 32767 ? c - 65536 : c}?`;
  }
  return out;
}

const F_REG = 0, F_BOLD = 1;

/** مقطع نصي باتجاه RTL. */
function run(text, { bold = false, size = 16 } = {}) {
  const f = bold ? F_BOLD : F_REG;
  const hs = size * 2;
  return `{\\ltrch\\fcs0\\f${f}\\fs${hs}\\rtlch\\fcs1\\af${f}\\afs${hs}\\alang1025 ${esc(toVisualOrder(text))}}`;
}

const ALIGN = { start: '\\qr', end: '\\ql', center: '\\qc', justify: '\\qj' };

function para(runs, { align = 'start', after = 120, before = 0, line = 360, indentFirst = 0, keepNext = false } = {}) {
  return `\\pard\\plain\\rtlpar${ALIGN[align]}\\sb${before}\\sa${after}\\sl${line}\\slmult1${indentFirst ? `\\fi${indentFirst}` : ''}${keepNext ? '\\keepn' : ''} ${runs}\\par\n`;
}

/** جدول بلا حدود: الخلايا تُعطى بالترتيب المنطقي (الأولى على اليمين). */
function table(cells, widths) {
  let x = 0;
  const defs = widths.map((w) => { x += w; return `\\clvertalt\\clbrdrt\\brdrnil\\clbrdrl\\brdrnil\\clbrdrb\\brdrnil\\clbrdrr\\brdrnil\\cellx${x}`; }).join('');
  const row = `\\trowd\\rtlrow\\trgaph108\\trleft0\\trkeep${defs}\n`;
  const body = cells.map((paras) =>
    paras.map((p, i) => `\\pard\\plain\\intbl\\rtlpar${ALIGN[p.align || 'start']}\\sa${p.after ?? 40}\\sl300\\slmult1 ${p.runs}${i < paras.length - 1 ? '\\par' : '\\cell'}\n`).join(''),
  ).join('');
  return row + body + '\\row\\pard\n';
}

/** يبني ملف RTF من نموذج الخطاب المركّب. */
export function buildRtf(m) {
  const W = 11906, H = 16838, MARGIN = 1418;
  const textW = W - 2 * MARGIN;
  const out = [];
  out.push('{\\rtf1\\ansi\\ansicpg1256\\deff0\\deflang1025\\adeflang1025\\uc1\n');
  out.push('{\\fonttbl{\\f0\\fnil\\fcharset178 AL-Mohanad{\\*\\falt Traditional Arabic};}{\\f1\\fnil\\fcharset178 AL-Mohanad Bold{\\*\\falt Traditional Arabic};}}\n');
  out.push('{\\colortbl;\\red0\\green0\\blue0;}\n');
  out.push('{\\info{\\title ' + esc(m.title || m.subject || '') + '}}\n');
  out.push(`\\paperw${W}\\paperh${H}\\margl${MARGIN}\\margr${MARGIN}\\margt${MARGIN}\\margb${MARGIN}\\rtldoc\\viewkind1\n`);
  out.push('\\sectd\\rtlsect\n');

  // الرأس: الجهة يميناً، والرقم والتاريخ والمرفقات يساراً
  out.push(table([
    m.org.map((l) => ({ runs: run(l, { bold: true, size: 14 }), align: 'center' })),
    m.meta.map((x) => ({ runs: run(`${x.label}: `, { bold: true, size: 14 }) + run(x.value, { size: 14 }), align: 'start' })),
  ], [Math.round(textW * 0.55), textW - Math.round(textW * 0.55)]));

  out.push(para('', { after: 120 }));
  if (m.title) out.push(para(run(m.title, { bold: true, size: 20 }), { align: 'center', after: 160 }));
  out.push(para(run('الموضوع: ', { bold: true, size: 16 }) + run(m.subject, { bold: true, size: 16 }), { after: 200 }));

  // المخاطَب وعبارة التحية
  out.push(table([
    [{ runs: run(m.addressee, { bold: true, size: 17 }), align: 'start' }],
    [{ runs: run(m.honorific, { bold: true, size: 17 }), align: 'end' }],
  ], [Math.round(textW * 0.75), textW - Math.round(textW * 0.75)]));

  out.push(para(run(m.opening, { size: 16 }), { before: 120, after: 120 }));
  for (const p of m.paragraphs) out.push(para(run(p, { size: 16 }), { align: 'justify', indentFirst: 567 }));
  if (m.request) out.push(para(run(m.request, { size: 16 }), { align: 'justify', indentFirst: 567 }));
  out.push(para(run(m.closing, { size: 16 }), { align: 'center', before: 120, after: 360, keepNext: true }));

  // التوقيع يساراً
  out.push(table([
    [{ runs: '' }],
    [
      { runs: run(m.signer.title, { bold: true, size: 16 }), align: 'center', after: 480 },
      { runs: run(m.signer.name, { bold: true, size: 16 }), align: 'center' },
    ],
  ], [Math.round(textW * 0.5), textW - Math.round(textW * 0.5)]));

  if (m.copies.length) {
    out.push(para('', { after: 240 }));
    for (const c of m.copies) out.push(para(run(c, { size: 13 }), { after: 40, line: 280 }));
  }
  out.push('}');
  return out.join('');
}

export function docBlob(m) {
  // RTF نص ASCII خالص بعد الترميز
  return new Blob([buildRtf(m)], { type: 'application/msword' });
}
