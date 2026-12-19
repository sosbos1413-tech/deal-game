// قائمة التدقيق قبل التوقيع. تقترح ولا تعدّل: كل تصحيح يطبَّق بموافقة المستخدم.
import { stripMarks, bidiFix, toAr, toLatin, normRef, normalizeAr, editDistance, fmtNum, parseAmount, PLACEHOLDER } from './digits.js';
import { hijriToIso, todayIso } from './hijri.js';
import { composeLetter, templateOf, OPENING, CLOSING, DEPUTY_REQUEST, defaultAddressee } from './letters.js';
import { chainConflicts } from './conflicts.js';
import { fmtHijri } from './hijri.js';

export const CATS = {
  spell: 'الإملاء والهمزات',
  numbers: 'الأرقام والتواريخ والمبالغ',
  refs: 'الإحالات: أرقام الخطابات وتواريخها ووارداتها',
  attach: 'المرفقات',
  entity: 'الجهة والمسمى والموقّع',
  brief: 'الإيجاز',
  dots: 'نقاط متبقية (....)',
};

const L = '[\\p{L}\\p{M}]';
const word = (p) => new RegExp(`(?<!${L})(${p})(?!${L})`, 'gu');
const PFX = '[وف]?(?:لل|[بكل]?ال|[بكل])?';

// ——— الإملاء ———

// مصادر الخماسي والسداسي: همزة وصل (ا) لا قطع (إ/أ)
const WASL = ['جتماع', 'عتماد', 'قتراح', 'نتهاء', 'حتياج', 'تفاق', 'ختيار', 'ختبار', 'شتراك', 'لتزام', 'رتفاع', 'نتقال',
  'كتمال', 'حتفال', 'نتخاب', 'عتذار', 'قتصاد', 'متحان', 'تصال', 'حترام', 'عتبار', 'ختصاص', 'حتساب', 'بتعاث', 'نعقاد',
  'نطلاق', 'نتظار', 'نضمام', 'نسحاب', 'بتداء', 'عتراض', 'قتباس', 'لتحاق', 'رتباط', 'طلاع', 'تخاذ', 'نتداب', 'متثال',
  'قتضاء', 'حتواء', 'نشغال', 'عتراف', 'ختتام', 'فتتاح', 'حتفاظ', 'نتشار', 'بتكار', 'جتهاد', 'ستلام', 'ستكمال', 'ستفسار',
  'ستعداد', 'ستمرار', 'ستثناء', 'ستخدام', 'ستقبال', 'ستمارة', 'ستئجار', 'ستيراد', 'ستشارة', 'ستحقاق', 'ستقالة', 'ستضافة',
  'ستعجال', 'ستلزام', 'ستعراض', 'ستيفاء', 'ستخراج', 'ستبدال', 'ستحداث', 'ستئناف', 'ستفادة', 'ستقدام', 'ستيضاح', 'ستعانة',
  'ستكشاف', 'ستيعاب', 'ستقرار', 'ستحضار', 'ستئذان', 'ستيفاء'];

// [خطأ، صواب، شدة، سبب]
const WORDS = [
  ['الى', 'إلى'], ['إلي', 'إلى'], ['الي', 'إلى'], ['اذا', 'إذا'], ['او', 'أو'], ['الا', 'إلا'],
  ['اكثر', 'أكثر'], ['اقل', 'أقل'], ['اول', 'أول'], ['الاول', 'الأول'], ['اولى', 'أولى'], ['الاولى', 'الأولى'],
  ['اخرى', 'أخرى'], ['الاخرى', 'الأخرى'], ['اسماء', 'أسماء'], ['اعضاء', 'أعضاء'], ['انشاء', 'إنشاء'],
  ['ارسال', 'إرسال'], ['افادة', 'إفادة'], ['الافادة', 'الإفادة'], ['احالة', 'إحالة'], ['اجراء', 'إجراء'],
  ['اجراءات', 'إجراءات'], ['الاجراءات', 'الإجراءات'], ['الاجراء', 'الإجراء'], ['اصدار', 'إصدار'], ['اعادة', 'إعادة'],
  ['اضافة', 'إضافة'], ['امكانية', 'إمكانية'], ['ادارة', 'إدارة'], ['الادارة', 'الإدارة'], ['الادارات', 'الإدارات'],
  ['الاسلامي', 'الإسلامي'], ['الاسلامية', 'الإسلامية'], ['الامين', 'الأمين'], ['الامانة', 'الأمانة'], ['احاطة', 'إحاطة'],
  ['الاحاطة', 'الإحاطة'], ['تاشيرة', 'تأشيرة'], ['التاشيرة', 'التأشيرة'], ['تاشيرات', 'تأشيرات'], ['هيئه', 'هيئة'],
  ['لاكن', 'لكن'], ['هاذا', 'هذا'], ['هاذه', 'هذه'], ['ذالك', 'ذلك'], ['هاكذا', 'هكذا'], ['حتي', 'حتى'], ['مدي', 'مدى'],
  ['مستوي', 'مستوى'], ['اخري', 'أخرى'], ['الاولي', 'الأولى'], ['الكبري', 'الكبرى'], ['سوي', 'سوى'], ['متي', 'متى'],
  ['معامله', 'معاملة'], ['المعامله', 'المعاملة'], ['رابطه', 'رابطة'], ['الرابطه', 'الرابطة'], ['لجنه', 'لجنة'],
  ['اللجنه', 'اللجنة'], ['ميزانيه', 'ميزانية'], ['الميزانيه', 'الميزانية'], ['اداره', 'إدارة'], ['إداره', 'إدارة'],
  ['الإداره', 'الإدارة'], ['مذكره', 'مذكرة'], ['المذكره', 'المذكرة'], ['اتفاقيه', 'اتفاقية'], ['الاتفاقيه', 'الاتفاقية'],
  ['الماليه', 'المالية'], ['العامه', 'العامة'], ['الخارجيه', 'الخارجية'], ['الاسلاميه', 'الإسلامية'], ['الإسلاميه', 'الإسلامية'],
  ['وكاله', 'وكالة'], ['الوكاله', 'الوكالة'], ['سعاده', 'سعادة'], ['الرسميه', 'الرسمية'], ['التاليه', 'التالية'],
  ['اللازمه', 'اللازمة'], ['المختصه', 'المختصة'], ['الخاصه', 'الخاصة'],
  ['مسئول', 'مسؤول', 'info'], ['مسئولية', 'مسؤولية', 'info'], ['المسئول', 'المسؤول', 'info'], ['شئون', 'شؤون', 'info'],
];
const PHRASES = [
  ['إنشاء الله', 'إن شاء الله'], ['ان شاء الله', 'إن شاء الله'], ['انشاء الله', 'إن شاء الله'],
  ['إنشاءالله', 'إن شاء الله'], ['انشالله', 'إن شاء الله'], ['بناء على', 'بناءً على', 'info'],
  ['جزاكم الله خير', 'جزاكم الله خيراً', 'info'],
];
// التنوين على الألف: أسلوب الخطابات الرسمية
const TANWEEN = ['شكرا', 'علما', 'ايضا', 'أيضا', 'مناسبا', 'جدا', 'سابقا', 'حاليا', 'مرفقا', 'تقريبا', 'عاجلا', 'مشفوعا',
  'لاحقا', 'فورا', 'رسميا', 'نظرا', 'وفقا', 'طبقا', 'استنادا', 'إلحاقا', 'الحاقا', 'تعقيبا', 'عطفا', 'تمهيدا'];

function spellIssues(text, field) {
  const out = [];
  const add = (index, from, to, reason, severity = 'warn') =>
    out.push({ cat: 'spell', severity, field, index, from, to, reason });

  const waslRe = new RegExp(`(?<!${L})(${PFX})([إأ])(${WASL.join('|')})(${L}*)`, 'gu');
  for (const m of text.matchAll(waslRe)) {
    add(m.index, m[0], m[1] + 'ا' + m[3] + m[4], 'همزة وصل: مصدر فعل خماسي أو سداسي يُكتب بألف دون همزة');
  }
  for (const [bad, good, sev] of WORDS) {
    const re = new RegExp(`(?<!${L})([وف]?)(${bad})(?!${L})`, 'gu');
    for (const m of text.matchAll(re)) add(m.index, m[0], m[1] + good, sev === 'info' ? 'الأشيع في المكاتبات الرسمية' : 'خطأ إملائي شائع', sev || 'warn');
  }
  for (const [bad, good, sev] of PHRASES) {
    let i = text.indexOf(bad);
    while (i >= 0) {
      if (!(bad === 'بناء على' && text.slice(i - 1, i) === 'ً')) add(i, bad, good, 'صيغة صحيحة', sev || 'warn');
      i = text.indexOf(bad, i + bad.length);
    }
  }
  const tanRe = new RegExp(`(?<!${L})([وف]?)(${TANWEEN.join('|')})(?![\\p{L}\\p{M}])`, 'gu');
  for (const m of text.matchAll(tanRe)) {
    let good = m[2].replace(/^ايضا$/, 'أيضا').replace(/^الحاقا$/, 'إلحاقا');
    add(m.index, m[0], m[1] + good + 'ً', 'تنوين النصب على الألف', 'info');
  }

  // علامات الترقيم والمسافات
  for (const m of text.matchAll(/(?<![0-9٠-٩]),|,(?![0-9٠-٩])/g)) add(m.index, ',', '،', 'الفاصلة العربية «،»');
  for (const m of text.matchAll(/([0-9٠-٩]),(?=[0-9٠-٩])/g)) add(m.index, m[0], m[1] + '٬', 'فاصل الآلاف «٬»');
  for (const m of text.matchAll(/;/g)) add(m.index, ';', '؛', 'الفاصلة المنقوطة العربية «؛»');
  for (const m of text.matchAll(/\?/g)) add(m.index, '?', '؟', 'علامة الاستفهام العربية «؟»');
  for (const m of text.matchAll(/ +([،؛؟:!])/g)) add(m.index, m[0], m[1], 'لا مسافة قبل علامة الترقيم', 'info');
  for (const m of text.matchAll(/([،؛])(?=\p{L})/gu)) add(m.index, m[0], m[1] + ' ', 'مسافة بعد علامة الترقيم', 'info');
  for (const m of text.matchAll(/ {2,}/g)) add(m.index, m[0], ' ', 'مسافة مكررة', 'info');
  for (const m of text.matchAll(new RegExp(`(?<!${L})(${L}{2,})\\s+\\1(?!${L})`, 'gu'))) add(m.index, m[0], m[1], 'كلمة مكررة');
  for (const m of text.matchAll(/[0-9]+/g)) add(m.index, m[0], toAr(m[0]), 'الأرقام هندية دائماً');
  return out;
}

// ——— الأرقام والتواريخ والمبالغ والإحالات ———

const DATE_RE = /(?<![٠-٩\/])([٠-٩]{1,2})\/([٠-٩]{1,2})\/([٠-٩]{4})(?![٠-٩\/])( ?(?:هـ|ه|م)(?!\p{L}))?/gu;
const REF_RE = /(?<![٠-٩\/])[٠-٩]+(?:\/[٠-٩]+)+/g;
const CUR = '(ريال|ريالاً|ريالات|ر\\.س|دولار|دولاراً|دولارات|يورو|جنيه|جنيهاً|جنيهات)';
const AMOUNT_RE = new RegExp(`([٠-٩][٠-٩٬]*(?:٫[٠-٩]+)?)\\s*${CUR}`, 'gu');

function parseDateTok(m) {
  const d = Number(toLatin(m[1])), mo = Number(toLatin(m[2])), y = Number(toLatin(m[3]));
  return { d, m: mo, y, suffix: (m[4] || '').trim() };
}

function knownRefs(tx) {
  if (!tx) return [];
  const list = [];
  for (const n of tx.chain || []) {
    if (n.number) list.push({ ref: n.number, date: n.date, label: n.title || (n.base ? 'أساس المعاملة' : 'سابقة') });
    if (n.inNumber) list.push({ ref: n.inNumber, date: n.inDate, label: 'وارد ' + (n.title || 'سابقة') });
  }
  if (tx.inNumber) list.push({ ref: tx.inNumber, date: tx.inDate, label: 'وارد المعاملة', incoming: true });
  if (tx.number) list.push({ ref: tx.number, date: null, label: 'رقم المعاملة' });
  return list;
}

function numberIssues(text, field, ctx) {
  const out = [];
  const add = (o) => out.push({ field, ...o });
  const today = todayIso();
  const dateSpans = [];

  for (const m of text.matchAll(DATE_RE)) {
    dateSpans.push([m.index, m.index + m[0].length]);
    const t = parseDateTok(m);
    const hijri = t.y >= 1300 && t.y <= 1600;
    if (t.m < 1 || t.m > 12 || t.d < 1 || t.d > (hijri ? 30 : 31)) {
      add({ cat: 'numbers', severity: 'error', index: m.index, from: m[0], reason: 'تاريخ غير صحيح (اليوم أو الشهر خارج المدى)' });
      continue;
    }
    if (hijri) {
      if (!t.suffix) add({ cat: 'numbers', severity: 'warn', index: m.index, from: m[0], to: m[0] + 'هـ', reason: 'التاريخ الهجري يُتبع بـ«هـ»' });
      else if (t.suffix === 'ه') add({ cat: 'numbers', severity: 'info', index: m.index, from: m[0], to: m[0].replace(/ ?ه$/, 'هـ'), reason: 'يُكتب «هـ»' });
      const iso = hijriToIso(t.d, t.m, t.y);
      if (!iso) add({ cat: 'numbers', severity: 'warn', index: m.index, from: m[0], reason: 'اليوم غير موجود في تقويم أم القرى لهذا الشهر — تحقق' });
      else if (iso > (ctx.letter?.date || today)) add({ cat: 'numbers', severity: 'warn', index: m.index, from: m[0], reason: 'تاريخ لاحق لتاريخ الخطاب — تحقق' });
    } else if (t.y >= 1900 && t.y <= 2100 && !t.suffix) {
      add({ cat: 'numbers', severity: 'info', index: m.index, from: m[0], to: m[0] + 'م', reason: 'التاريخ الميلادي يُتبع بـ«م»' });
    }
  }

  // الإحالات: أرقام الخطابات وتواريخها ووارداتها
  const known = knownRefs(ctx.tx);
  for (const m of text.matchAll(REF_RE)) {
    const inDate = dateSpans.some(([a, b]) => m.index >= a && m.index < b);
    if (inDate) continue;
    const ref = m[0];
    const after = text.slice(m.index + ref.length, m.index + ref.length + 40);
    const before = text.slice(Math.max(0, m.index - 25), m.index);
    const dm = after.match(/^\s*(?:و?بتاريخ|وتاريخ|في)\s*(([٠-٩]{1,2})\/([٠-٩]{1,2})\/([٠-٩]{4}))/);
    const hit = known.find((k) => normRef(k.ref) === normRef(ref));
    const incomingCtx = /الوارد\s*(?:برقم|رقم)?\s*$/.test(before) || /وارد\s*(?:برقم|رقم)\s*$/.test(before);

    if (ctx.tx) {
      if (incomingCtx && ctx.tx.inNumber && normRef(ctx.tx.inNumber) !== normRef(ref)) {
        add({ cat: 'refs', severity: 'error', index: m.index, from: ref, to: toAr(stripMarks(ctx.tx.inNumber)),
          reason: `رقم الوارد في المعاملة ${bidiFix(toAr(ctx.tx.inNumber))}` });
      } else if (!hit) {
        const near = known.find((k) => editDistance(normRef(k.ref), normRef(ref)) <= 1);
        if (near) {
          add({ cat: 'refs', severity: 'error', index: m.index, from: ref, to: toAr(stripMarks(near.ref)),
            reason: `قريب من ${bidiFix(toAr(near.ref))} (${near.label}) — هل هو المقصود؟` });
        } else {
          add({ cat: 'refs', severity: 'warn', index: m.index, from: ref, reason: 'رقم غير موجود في سوابق المعاملة — أضفه إلى السلسلة أو تحقق منه' });
        }
      } else if (dm && hit.date) {
        const t = { d: Number(toLatin(dm[2])), m: Number(toLatin(dm[3])), y: Number(toLatin(dm[4])) };
        const iso = hijriToIso(t.d, t.m, t.y);
        if (iso !== hit.date) {
          const right = stripMarks(fmtHijri(hit.date, { withMarks: false, suffix: false }));
          const idx = m.index + ref.length + after.indexOf(dm[1]);
          add({ cat: 'refs', severity: 'error', index: idx, from: dm[1], to: right,
            reason: `تاريخ ${bidiFix(toAr(ref))} في السجل ${fmtHijri(hit.date)} (${hit.label})` });
        }
      } else if (hit && !dm && !incomingCtx && hit.date) {
        add({ cat: 'refs', severity: 'info', index: m.index, from: ref, reason: `يُستحسن ذكر تاريخه: ${fmtHijri(hit.date)}` });
      }
    }

    // بادئة أرقام خطابات المكتب: فقط حين يُنسب الرقم إلى المكتب مباشرة
    // («خطاب مكتب مصر رقم …»، أو «خطابكم رقم …» في خطاب موجّه إلى المكتب)، لا أرقام الوارد.
    const near = text.slice(Math.max(0, m.index - 45), m.index);
    if (!/وارد\s*(?:برقم|رقم)?\s*$/.test(near)) {
      for (const o of Object.values(ctx.offices || {})) {
        if (!o.prefix) continue;
        const named = officeNames(o).some((n) => new RegExp(`(?:خطاب|كتاب)\\s+${n}\\s*(?:رقم|برقم)\\s*$`).test(near));
        const toOffice = ctx.letter?.recipient === 'office' && ctx.letter?.officeId === o.id && /(?:خطابكم|كتابكم)\s*(?:رقم|برقم)\s*$/.test(near);
        if ((named || toOffice) && !toLatin(ref.split('/')[0]).startsWith(toLatin(o.prefix))) {
          add({ cat: 'refs', severity: 'warn', index: m.index, from: ref, reason: `أرقام خطابات ${o.name} تبدأ بـ${toAr(o.prefix)} — تحقق` });
        }
      }
    }
  }

  // المبالغ: فاصل الآلاف، والمجموع، والمطابقة مع السوابق
  const amounts = [];
  for (const m of text.matchAll(AMOUNT_RE)) {
    const raw = m[1];
    const val = parseAmount(raw);
    amounts.push({ index: m.index, raw, val });
    const intPart = raw.split('٫')[0];
    if (intPart.includes('٬')) {
      if (!/^[٠-٩]{1,3}(٬[٠-٩]{3})+$/.test(intPart)) add({ cat: 'numbers', severity: 'error', index: m.index, from: raw, to: fmtNum(val), reason: 'فواصل الآلاف في غير موضعها' });
    } else if (val !== null && val >= 1000) {
      add({ cat: 'numbers', severity: 'warn', index: m.index, from: raw, to: fmtNum(val), reason: 'فاصل الآلاف «٬»' });
    }
  }
  return { issues: out, amounts };
}

function officeCountry(o) {
  return (o.country || (o.name || '').replace(/^مكتب\s+(الرابطة\s+في\s+)?/, '')).trim();
}

function officeNames(o) {
  const country = officeCountry(o);
  return [...new Set([o.name, country ? `مكتب ${country}` : null, country].filter(Boolean))];
}

function totalsIssues(paragraphs, field) {
  const out = [];
  paragraphs.forEach(({ text, offset }) => {
    const amts = [...text.matchAll(AMOUNT_RE)].map((m) => ({ index: m.index, val: parseAmount(m[1]), raw: m[1] }));
    if (amts.length < 3) return;
    const kw = text.search(/(?:ب?الإجمالي|بإجمالي|إجمالي|المجموع|بمجموع|مجموعها|إجماليها)/u);
    if (kw < 0) return;
    const totalIdx = amts.findIndex((a) => a.index > kw);
    if (totalIdx < 0) return;
    const total = amts[totalIdx];
    const items = amts.filter((_, i) => i !== totalIdx);
    const sum = items.reduce((s, a) => s + (a.val || 0), 0);
    if (Math.abs(sum - total.val) > 0.005) {
      out.push({ cat: 'numbers', severity: 'error', field, index: offset + total.index, from: total.raw, to: fmtNum(sum),
        reason: `مجموع المبالغ المذكورة ${fmtNum(sum)} لا يساوي الإجمالي ${fmtNum(total.val)}` });
    }
  });
  return out;
}

// ——— الإيجاز ———
const FILLERS = [
  ['نود أن نحيطكم علماً بأن', 'نفيدكم بأن'], ['نود أن نحيطكم علما بأن', 'نفيدكم بأن'], ['نود إحاطتكم علماً بأن', 'نفيدكم بأن'],
  ['ومن الجدير بالذكر أن', 'علماً بأن'], ['حيث أنه', 'إذ إنه'], ['حيث أن', 'إذ إن'], ['بناءً على ما سبق ذكره', 'وعليه'],
  ['وذلك من أجل', 'لـ'], ['قام بإرسال', 'أرسل'], ['قمنا بإرسال', 'أرسلنا'], ['قامت بإرسال', 'أرسلت'],
  ['يرجى التكرم بالتفضل', 'آمل التكرم'], ['نأمل منكم التكرم', 'آمل التكرم'], ['كما نود الإشارة إلى أن', 'كما أن'],
  ['في الوقت الحالي', 'حالياً'], ['في حالة ما إذا', 'إذا'],
];

function briefIssues(body, field) {
  const out = [];
  const plain = stripMarks(body);
  const words = plain.split(/\s+/).filter(Boolean).length;
  if (words > 300) out.push({ cat: 'brief', severity: 'warn', field, reason: `النص ${toAr(words)} كلمة — «المختصر المفيد»: اختصره` });
  else if (words > 180) out.push({ cat: 'brief', severity: 'info', field, reason: `النص ${toAr(words)} كلمة — راجع إمكان الاختصار` });
  let pos = 0;
  for (const s of plain.split(/(?<=[.؟!؛\n])/)) {
    const n = s.split(/\s+/).filter(Boolean).length;
    if (n > 45) out.push({ cat: 'brief', severity: 'warn', field, index: pos, from: s.trim().slice(0, 30) + '…', reason: `جملة من ${toAr(n)} كلمة — قسّمها` });
    pos += s.length;
  }
  for (const [bad, good] of FILLERS) {
    let i = plain.indexOf(bad);
    while (i >= 0) {
      out.push({ cat: 'brief', severity: 'info', field, index: i, from: bad, to: good, reason: 'صيغة أوجز' });
      i = plain.indexOf(bad, i + bad.length);
    }
  }
  const wa = (plain.match(/(?<![\p{L}])وذلك(?![\p{L}])/gu) || []).length;
  if (wa >= 3) out.push({ cat: 'brief', severity: 'info', field, reason: `«وذلك» تكررت ${toAr(wa)} مرات` });
  return out;
}

// ——— التدقيق الكامل ———

export function auditLetter(letter, ctx) {
  const { settings, offices = {}, txs = {} } = ctx;
  const tx = letter.txId ? txs[letter.txId] : null;
  const model = composeLetter(letter, { settings, offices });
  const t = templateOf(letter);
  const issues = [];
  const c = { letter, tx, offices, settings };

  const amountsInLetter = [];
  for (const field of ['subject', 'addressee', 'body']) {
    const text = stripMarks(toAr(letter[field] || ''));
    if (!text) continue;
    issues.push(...spellIssues(text, field));
    const r = numberIssues(text, field, c);
    issues.push(...r.issues);
    amountsInLetter.push(...r.amounts);
  }

  // المجاميع داخل كل فقرة
  const body = stripMarks(toAr(letter.body || ''));
  let off = 0;
  const paras = body.split('\n').map((p) => { const o = { text: p, offset: off }; off += p.length + 1; return o; });
  issues.push(...totalsIssues(paras, 'body'));

  // مطابقة المبالغ مع السوابق
  if (tx) {
    const chainAmts = new Set((tx.chain || []).filter((n) => n.amount !== null && n.amount !== '' && n.amount !== undefined).map((n) => Number(n.amount)));
    if (chainAmts.size) {
      for (const a of amountsInLetter) {
        if (a.val !== null && !chainAmts.has(a.val)) {
          issues.push({ cat: 'numbers', severity: 'warn', field: 'body', index: a.index, from: a.raw,
            reason: `مبلغ لا يطابق أي مبلغ في سوابق المعاملة (${[...chainAmts].map((v) => fmtNum(v)).join('، ')})` });
        }
      }
    }
    const conf = chainConflicts(tx).filter((x) => !x.soft);
    for (const x of conf) issues.push({ cat: 'numbers', severity: 'warn', where: 'سلسلة السوابق', reason: `تعارض في سلسلة السوابق لم يُحسم: ${x.title} — ${x.detail.replace(/\n/g, '؛ ')}` });
  }

  // المرفقات
  const mention = /(?<![\p{L}])(?:و|ب)?(?:مرفق|المرفق|مرفقاً|مرفقا|مرفقة|المرفقة|مرفقات|المرفقات|المرافق|برفقه|برفقته|طيه|طيّه|مشفوعاً|مشفوع)(?![\p{L}])/u.test(body);
  const cnt = letter.attachCount === null || letter.attachCount === undefined || letter.attachCount === '' ? null : Number(letter.attachCount);
  if (mention && !cnt) {
    issues.push({ cat: 'attach', severity: 'error', field: 'attachCount', reason: cnt === 0 ? 'يذكر النص مرفقات والرأس يقول «لا يوجد»' : 'يذكر النص مرفقات ولم يُحدَّد عددها في الرأس' });
  }
  if (cnt > 0 && !mention) issues.push({ cat: 'attach', severity: 'warn', field: 'body', reason: `في الرأس ${toAr(cnt)} مرفقات ولا يشير إليها النص` });
  const cm = body.match(/عدد\s*\(?([٠-٩]+)\)?\s*(?:مرفق|مرفقات)/u);
  if (cm && cnt !== null && Number(toLatin(cm[1])) !== cnt) {
    issues.push({ cat: 'attach', severity: 'error', field: 'body', index: cm.index, from: cm[0], reason: `النص يذكر ${toAr(cm[1])} مرفقات والرأس ${toAr(cnt)}` });
  }

  // الجهة والمسمى والموقّع
  const signer = settings.signers?.[t.signer];
  if (!signer?.name?.trim() || !signer?.title?.trim()) issues.push({ cat: 'entity', severity: 'error', reason: 'بيانات الموقّع ناقصة في الإعدادات' });
  const addr = stripMarks(letter.addressee || '');
  if (letter.recipient === 'deputy' && !addr.includes('وكيل المكاتب والمراكز الخارجية')) {
    issues.push({ cat: 'entity', severity: 'error', field: 'addressee', index: 0, from: addr, to: defaultAddressee('deputy'), reason: 'المذكرة موجهة إلى وكيل المكاتب والمراكز الخارجية' });
  }
  if (letter.recipient === 'office') {
    const o = offices[letter.officeId];
    if (!o) issues.push({ cat: 'entity', severity: 'error', field: 'officeId', reason: 'لم يُختر المكتب' });
    else if (o.directorTitle && !addr.includes(o.directorTitle)) {
      issues.push({ cat: 'entity', severity: 'error', field: 'addressee', index: 0, from: addr, to: `سعادة ${o.directorTitle}`, reason: `المسمى الصحيح في ملف المكتب: «${o.directorTitle}»` });
    } else if (!o.directorTitle) issues.push({ cat: 'entity', severity: 'warn', reason: `مسمى مدير ${o.name} غير مسجل في ملف المكتب` });
  }
  // مسميات خاطئة لمديري المكاتب داخل النص
  for (const o of Object.values(offices)) {
    if (!o.directorTitle) continue;
    const country = officeCountry(o);
    if (!country) continue;
    const variants = [`مدير مكتب ${country}`, `مدير مكتب الرابطة في ${country}`, `ممثل مكتب ${country}`, `ممثل مكتب الرابطة في ${country}`, `ممثل الرابطة في ${country}`]
      .filter((v) => v !== o.directorTitle && !o.directorTitle.includes(v));
    for (const field of ['body', 'subject']) {
      const text = stripMarks(letter[field] || '');
      for (const v of variants) {
        let i = text.indexOf(v);
        while (i >= 0) {
          // تجنّب المطابقة الجزئية داخل المسمى الصحيح نفسه
          if (text.slice(i, i + o.directorTitle.length) !== o.directorTitle) {
            issues.push({ cat: 'entity', severity: 'warn', field, index: i, from: v, to: o.directorTitle, reason: `المسمى الصحيح: «${o.directorTitle}»` });
          }
          i = text.indexOf(v, i + v.length);
        }
      }
    }
  }
  // الصيغ الثابتة مكررة في النص
  for (const [phrase, what] of [[OPENING, 'الافتتاح'], [CLOSING, 'الختام'], [DEPUTY_REQUEST, 'عبارة الطلب']]) {
    const core = phrase.replace(/[.،]+$/, '').slice(0, 18);
    const i = body.indexOf(core);
    if (i >= 0 && (phrase !== DEPUTY_REQUEST || t.request)) {
      const end = body.indexOf('\n', i);
      const from = body.slice(i, end < 0 ? body.length : end);
      issues.push({ cat: 'entity', severity: 'warn', field: 'body', index: i, from, to: '', reason: `${what}: يضيفه القالب تلقائياً — احذفه من النص` });
    }
  }
  const copies = (letter.copies || []).map((x) => normalizeAr(x));
  if (new Set(copies).size !== copies.length) issues.push({ cat: 'entity', severity: 'warn', field: 'copies', reason: 'جهة مكررة في أسطر الصورة' });
  if (copies.some((x) => x && normalizeAr(addr).includes(x))) issues.push({ cat: 'entity', severity: 'warn', field: 'copies', reason: 'المخاطَب الأصلي مذكور في أسطر الصورة' });

  // الإيجاز
  if (body) issues.push(...briefIssues(letter.body || '', 'body'));

  // نقاط متبقية: في كل ما سيظهر في الخطاب
  const dotsSeen = new Set();
  for (const part of [
    ...model.meta.map((x) => ({ where: x.label, text: x.value })),
    { where: 'الموضوع', text: model.subject },
    { where: 'المخاطَب', text: model.addressee },
    ...model.paragraphs.map((p, i) => ({ where: `الفقرة ${toAr(i + 1)}`, text: p })),
    { where: 'الموقّع', text: `${model.signer.title} ${model.signer.name}` },
  ]) {
    const n = (stripMarks(part.text).match(/\.{3,}|…/g) || []).length;
    if (n && !dotsSeen.has(part.where)) {
      dotsSeen.add(part.where);
      issues.push({ cat: 'dots', severity: 'warn', where: part.where, reason: n > 1 ? `${toAr(n)} مواضع لم تُعبَّأ` : 'موضع لم يُعبَّأ — لا يُخترع، عبّئه أو أقرّ بتركه' });
    }
  }

  // ترتيب وتعريف
  const order = { error: 0, warn: 1, info: 2 };
  issues.sort((a, b) => order[a.severity] - order[b.severity] || Object.keys(CATS).indexOf(a.cat) - Object.keys(CATS).indexOf(b.cat));
  issues.forEach((x, i) => { x.id = `i${i}`; x.where ||= whereLabel(x.field); });
  const errors = issues.filter((x) => x.severity === 'error').length;
  const warns = issues.filter((x) => x.severity === 'warn').length;
  return {
    issues,
    errors,
    warns,
    infos: issues.length - errors - warns,
    ready: errors === 0 && warns === 0,
    checkedAt: Date.now(),
  };
}

function whereLabel(field) {
  return { subject: 'الموضوع', addressee: 'المخاطَب', body: 'النص', number: 'رقم الخطاب', attachCount: 'المرفقات', copies: 'أسطر الصورة', officeId: 'الجهة' }[field] || 'عام';
}

/** تطبيق تصحيح واحد على الخطاب (بموافقة المستخدم). */
export function applyFix(letter, issue) {
  if (!issue.field || issue.to === undefined || !issue.from) return letter;
  if (issue.field === 'addressee' && issue.index === 0 && issue.from === stripMarks(letter.addressee || '')) {
    return { ...letter, addressee: issue.to };
  }
  const text = stripMarks(toAr(letter[issue.field] || ''));
  let i = issue.index ?? -1;
  if (text.slice(i, i + issue.from.length) !== issue.from) i = text.indexOf(issue.from);
  if (i < 0) return letter;
  let next = text.slice(0, i) + issue.to + text.slice(i + issue.from.length);
  if (issue.to === '') next = next.replace(/\n{3,}/g, '\n\n').replace(/^\n+|\n+$/g, '');
  return { ...letter, [issue.field]: bidiFix(next) };
}

/** تطبيق عدة تصحيحات: من آخر النص إلى أوله حتى لا تتزحزح المواضع. */
export function applyFixes(letter, list) {
  const sorted = [...list].filter((x) => x.to !== undefined && x.field).sort((a, b) =>
    a.field === b.field ? (b.index ?? 0) - (a.index ?? 0) : a.field.localeCompare(b.field));
  return sorted.reduce((l, x) => applyFix(l, x), letter);
}

export { PLACEHOLDER };
