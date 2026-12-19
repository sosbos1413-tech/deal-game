// الحالة في الذاكرة بعد الفتح، وكل سجل يُحفظ مشفّراً في IndexedDB.
import { useSyncExternalStore } from 'react';
import * as db from './db.js';
import * as vault from './crypto.js';
import { uid } from './digits.js';

export const KINDS = ['tx', 'letter', 'office', 'alert', 'journal'];

export const DEFAULT_SETTINGS = {
  id: 'main',
  autoLockMin: 5,
  notify: false,
  bgNotify: false,
  waitDays: 7,
  urgentDays: 3,
  soonDays: 14,
  orgLines: ['رابطة العالم الإسلامي', 'الإدارة العامة للمكاتب والمراكز الخارجية'],
  honorific: 'سلمه الله',
  signers: {
    dg: { title: 'المدير العام المكلف', name: 'عبد المجيد بن متعب الغفيري' },
    deputy: { title: 'وكيل المكاتب والمراكز الخارجية', name: 'حسام بن صديق خوجة' },
  },
  // جهات «صورة لسعادة … سلمه الله،» المقترحة (يضيف المستخدم غيرها)
  copyTitles: ['وكيل المكاتب والمراكز الخارجية', 'نائب الأمين العام', 'مساعد الأمين العام'],
  notified: {},
};

const empty = () => ({ tx: {}, letter: {}, office: {}, alert: {}, journal: {} });

let dek = null;
let state = {
  phase: 'boot', // boot | setup | locked | open
  persistent: true,
  ...empty(),
  settings: DEFAULT_SETTINGS,
  plain: { theme: 'light' },
};
const listeners = new Set();

function emit(patch) {
  state = { ...state, ...patch };
  for (const fn of listeners) fn();
}

export const getState = () => state;
export const subscribe = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
export const useApp = () => useSyncExternalStore(subscribe, getState);

// ——— الإعدادات العامة غير الحساسة (المظهر) تبقى غير مشفرة ليظهر بها شاشة القفل ———
export async function setPlain(patch) {
  const plain = { ...state.plain, ...patch };
  emit({ plain });
  await db.set('plain', 'prefs', plain);
}

export async function boot() {
  const persistent = await db.isPersistent();
  const plain = (await db.get('plain', 'prefs')) || { theme: 'light' };
  const has = await vault.hasVault();
  emit({ persistent, plain, phase: has ? 'locked' : 'setup' });
  if (persistent && navigator.storage?.persist) navigator.storage.persist().catch(() => {});
}

async function loadAll(key) {
  const data = empty();
  let settings = DEFAULT_SETTINGS;
  for (const [k, box] of await db.entries('records')) {
    try {
      const obj = await vault.decryptJSON(key, box);
      const kind = k.split(':')[0];
      if (kind === 'settings') settings = { ...DEFAULT_SETTINGS, ...obj, signers: { ...DEFAULT_SETTINGS.signers, ...(obj.signers || {}) } };
      else if (data[kind]) data[kind][obj.id] = obj;
    } catch (e) {
      console.error('تعذر فك سجل', k, e);
    }
  }
  return { ...data, settings };
}

export async function setupVault(pin) {
  dek = await vault.createVault(pin);
  await persist('settings', DEFAULT_SETTINGS);
  emit({ ...empty(), settings: DEFAULT_SETTINGS, phase: 'open' });
}

export async function unlock(pin) {
  const key = await vault.unlockWithPin(pin);
  dek = key;
  emit({ ...(await loadAll(key)), phase: 'open' });
}

export async function unlockBio() {
  const key = await vault.unlockWithBiometric();
  dek = key;
  emit({ ...(await loadAll(key)), phase: 'open' });
}

export function lock() {
  dek = null;
  emit({ ...empty(), settings: DEFAULT_SETTINGS, phase: 'locked' });
}

export const getDek = () => dek;

async function persist(kind, obj) {
  if (!dek) throw new Error('locked');
  await db.set('records', `${kind}:${obj.id}`, await vault.encryptJSON(dek, obj));
}

/** حفظ سجل (إنشاء أو تعديل). */
export async function save(kind, obj) {
  const now = Date.now();
  const rec = { ...obj, id: obj.id || uid(), createdAt: obj.createdAt || now, updatedAt: now };
  emit({ [kind]: { ...state[kind], [rec.id]: rec } });
  await persist(kind, rec);
  return rec;
}

export async function remove(kind, id) {
  const next = { ...state[kind] };
  const rec = next[id];
  delete next[id];
  emit({ [kind]: next });
  await db.del('records', `${kind}:${id}`);
  // احذف مرفقاته المشفرة معه
  for (const a of collectAttachments(rec)) await db.del('blobs', a.id);
}

function collectAttachments(rec) {
  if (!rec) return [];
  const list = [...(rec.attachments || [])];
  for (const n of rec.chain || []) list.push(...(n.attachments || []));
  return list;
}

export async function saveSettings(patch) {
  const settings = { ...state.settings, ...patch };
  emit({ settings });
  await persist('settings', settings);
}

// ——— المرفقات: تُشفَّر كما هي، والصور الكبيرة تُصغَّر قليلاً ———

async function shrinkImage(file, maxSide = 2400) {
  if (!file.type.startsWith('image/') || file.type === 'image/gif') return file;
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
    if (scale === 1 && file.size < 2.5e6) return file;
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * scale);
    c.height = Math.round(bmp.height * scale);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.88));
    return blob ? new File([blob], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' }) : file;
  } catch {
    return file;
  }
}

export async function addAttachment(file) {
  const f = await shrinkImage(file);
  const bytes = new Uint8Array(await f.arrayBuffer());
  const id = uid();
  await db.set('blobs', id, await vault.encryptBytes(dek, bytes));
  return { id, name: f.name || 'مرفق', type: f.type || 'application/octet-stream', size: bytes.length, addedAt: Date.now() };
}

export async function attachmentBlob(meta) {
  const box = await db.get('blobs', meta.id);
  if (!box) return null;
  return new Blob([await vault.decryptBytes(dek, box)], { type: meta.type });
}

export async function deleteAttachment(id) {
  await db.del('blobs', id);
}

// ——— النسخة الاحتياطية (بطلب صريح) ———

export async function snapshot() {
  const out = { records: [], blobs: [] };
  for (const kind of KINDS) for (const obj of Object.values(state[kind])) out.records.push([kind, obj]);
  out.records.push(['settings', state.settings]);
  for (const [id, box] of await db.entries('blobs')) {
    try {
      out.blobs.push([id, vault.b64.from(await vault.decryptBytes(dek, box))]);
    } catch { /* سجل تالف */ }
  }
  return out;
}

export async function restore(snap) {
  for (const [k] of await db.entries('records')) await db.del('records', k);
  for (const [k] of await db.entries('blobs')) await db.del('blobs', k);
  for (const [kind, obj] of snap.records) await persist(kind, obj);
  for (const [id, data] of snap.blobs) await db.set('blobs', id, await vault.encryptBytes(dek, vault.b64.to(data)));
  emit({ ...(await loadAll(dek)), phase: 'open' });
}

export async function wipeEverything() {
  await db.clearAll();
  dek = null;
  emit({ ...empty(), settings: DEFAULT_SETTINGS, phase: 'setup' });
}

// ——— جدول المواعيد للتنبيه في الخلفية: تواريخ وأعداد فقط، بلا عناوين ———
export async function writeSchedule(dates) {
  const s = state.settings;
  await db.set('plain', 'schedule', s.bgNotify ? { dates, urgentDays: s.urgentDays, at: Date.now() } : null);
}
