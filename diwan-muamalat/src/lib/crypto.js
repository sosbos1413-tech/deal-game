// الخزنة: مفتاح بيانات عشوائي (AES-GCM 256) يُغلَّف برمز القفل (PBKDF2)
// وبالبصمة إن توفرت (WebAuthn PRF). لا يغادر أي مفتاح الجهاز.
import * as db from './db.js';

const enc = new TextEncoder();
const dec = new TextDecoder();
const ITER = 600000;

export const b64 = {
  from(buf) {
    const bytes = new Uint8Array(buf);
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(s);
  },
  to(str) {
    const s = atob(str);
    const out = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
  },
};

const rand = (n) => crypto.getRandomValues(new Uint8Array(n));

async function pinKey(pin, salt, iter = ITER) {
  const base = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter },
    base, { name: 'AES-GCM', length: 256 }, false, ['wrapKey', 'unwrapKey'],
  );
}

async function prfKey(prfOutput, salt) {
  const base = await crypto.subtle.importKey('raw', prfOutput, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt, info: enc.encode('diwan-prf-v1') },
    base, { name: 'AES-GCM', length: 256 }, false, ['wrapKey', 'unwrapKey'],
  );
}

async function wrap(dek, kek) {
  const iv = rand(12);
  const ct = await crypto.subtle.wrapKey('raw', dek, kek, { name: 'AES-GCM', iv });
  return { iv, ct: new Uint8Array(ct) };
}

async function unwrap(w, kek) {
  return crypto.subtle.unwrapKey('raw', w.ct, kek, { name: 'AES-GCM', iv: w.iv },
    { name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
}

export async function getMeta() {
  return db.get('vault', 'meta');
}

export async function hasVault() {
  return Boolean(await getMeta());
}

/** إنشاء خزنة جديدة برمز القفل. يعيد مفتاح البيانات. */
export async function createVault(pin) {
  const dek = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
  const salt = rand(16);
  const kek = await pinKey(pin, salt);
  const meta = { v: 1, salt, iter: ITER, pin: await wrap(dek, kek), prf: null, createdAt: Date.now(), fails: 0 };
  await db.set('vault', 'meta', meta);
  return dek;
}

export async function unlockWithPin(pin) {
  const meta = await getMeta();
  if (!meta) throw new Error('no-vault');
  const kek = await pinKey(pin, meta.salt, meta.iter);
  try {
    const dek = await unwrap(meta.pin, kek);
    if (meta.fails) await db.set('vault', 'meta', { ...meta, fails: 0 });
    return dek;
  } catch {
    await db.set('vault', 'meta', { ...meta, fails: (meta.fails || 0) + 1, lastFail: Date.now() });
    throw new Error('bad-pin');
  }
}

export async function changePin(dek, newPin) {
  const meta = await getMeta();
  const salt = rand(16);
  const kek = await pinKey(newPin, salt);
  await db.set('vault', 'meta', { ...meta, salt, iter: ITER, pin: await wrap(dek, kek) });
}

// ——— البصمة (WebAuthn PRF) ———

export async function biometricSupported() {
  try {
    if (!window.PublicKeyCredential || !window.isSecureContext) return false;
    return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

async function prfEval(credId, salt) {
  const cred = await navigator.credentials.get({
    publicKey: {
      challenge: rand(32),
      allowCredentials: [{ type: 'public-key', id: credId }],
      userVerification: 'required',
      timeout: 60000,
      extensions: { prf: { eval: { first: salt } } },
    },
  });
  const out = cred?.getClientExtensionResults?.()?.prf?.results?.first;
  if (!out) throw new Error('prf-unsupported');
  return new Uint8Array(out);
}

/** تفعيل الفتح بالبصمة: يتطلب مفتاح البيانات المفتوح حالياً. */
export async function enableBiometric(dek) {
  const salt = rand(32);
  const cred = await navigator.credentials.create({
    publicKey: {
      challenge: rand(32),
      rp: { name: 'ديوان المعاملات' },
      user: { id: rand(16), name: 'diwan', displayName: 'ديوان المعاملات' },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'preferred' },
      timeout: 60000,
      extensions: { prf: { eval: { first: salt } } },
    },
  });
  const ext = cred.getClientExtensionResults?.()?.prf;
  if (!ext || ext.enabled === false) throw new Error('prf-unsupported');
  const credId = new Uint8Array(cred.rawId);
  let out = ext.results?.first ? new Uint8Array(ext.results.first) : await prfEval(credId, salt);
  const kek = await prfKey(out, salt);
  const meta = await getMeta();
  await db.set('vault', 'meta', { ...meta, prf: { credId, salt, w: await wrap(dek, kek) } });
}

export async function disableBiometric() {
  const meta = await getMeta();
  await db.set('vault', 'meta', { ...meta, prf: null });
}

export async function unlockWithBiometric() {
  const meta = await getMeta();
  if (!meta?.prf) throw new Error('no-biometric');
  const out = await prfEval(meta.prf.credId, meta.prf.salt);
  const kek = await prfKey(out, meta.prf.salt);
  return unwrap(meta.prf.w, kek);
}

// ——— تشفير السجلات ———

export async function encryptBytes(dek, bytes) {
  const iv = rand(12);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, dek, bytes);
  return { iv, ct: new Uint8Array(ct) };
}

export async function decryptBytes(dek, box) {
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: box.iv }, dek, box.ct));
}

export async function encryptJSON(dek, obj) {
  return encryptBytes(dek, enc.encode(JSON.stringify(obj)));
}

export async function decryptJSON(dek, box) {
  return JSON.parse(dec.decode(await decryptBytes(dek, box)));
}

// ——— النسخة الاحتياطية: تُشفَّر بكلمة مرور تُطلب عند التصدير ———

export async function sealWithPassword(password, obj) {
  const salt = rand(16);
  const base = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ITER },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
  const iv = rand(12);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify(obj)));
  return JSON.stringify({ app: 'diwan-muamalat', v: 1, iter: ITER, salt: b64.from(salt), iv: b64.from(iv), ct: b64.from(ct) });
}

export async function openWithPassword(password, text) {
  const box = JSON.parse(text);
  if (box.app !== 'diwan-muamalat') throw new Error('not-backup');
  const base = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: b64.to(box.salt), iterations: box.iter },
    base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64.to(box.iv) }, key, b64.to(box.ct));
  return JSON.parse(dec.decode(pt));
}
