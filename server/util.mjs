// أدوات مساعدة عامة — «صفقة» Prototype V0.1

export const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

/** الأرقام تُقرّب إلى 50 حسب متطلبات UX (القسم 47) */
export const round50 = (v) => Math.round(v / 50) * 50;
export const round100 = (v) => Math.round(v / 100) * 100;

export const rand = (min, max) => min + Math.random() * (max - min);
export const randInt = (min, max) => Math.floor(rand(min, max + 1));
export const chance = (p) => Math.random() < p;
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

export function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * اختيار موزون (Weighted Contextual Random) — القسم 34.
 * items: [{ ..., weight }]
 */
export function weightedPick(items) {
  const usable = items.filter((i) => i.weight > 0);
  if (!usable.length) return null;
  const total = usable.reduce((s, i) => s + i.weight, 0);
  let roll = Math.random() * total;
  for (const item of usable) {
    roll -= item.weight;
    if (roll <= 0) return item;
  }
  return usable[usable.length - 1];
}

let counter = 0;
export function uid(prefix = 'id') {
  counter += 1;
  return `${prefix}_${Date.now().toString(36)}${counter.toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
}

/** حروف بلا التباس (بدون I/O/0/1) لكود الغرفة */
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function makeRoomCode(len = 4) {
  let out = '';
  for (let i = 0; i < len; i++) out += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  return out;
}

export function token() {
  return uid('tk') + Math.random().toString(36).slice(2, 10);
}

/** تنظيف اسم اللاعب */
export function cleanName(raw) {
  const name = String(raw ?? '').replace(/\s+/g, ' ').trim().slice(0, 14);
  return name || 'لاعب';
}
