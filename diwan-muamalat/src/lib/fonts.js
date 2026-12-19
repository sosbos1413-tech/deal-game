// خط المهند: من ملفات محلية فقط (مجلد fonts بجانب التطبيق، أو ملفات يحمّلها المستخدم من الإعدادات).
import * as db from './db.js';

export async function loadStoredFonts() {
  for (const w of [400, 700]) {
    try {
      const buf = await db.get('plain', `font:${w}`);
      if (buf) {
        const face = new FontFace('AL-Mohanad', buf, { weight: String(w) });
        await face.load();
        document.fonts.add(face);
      }
    } catch { /* يُستعمل البديل */ }
  }
}

export function fontStatus() {
  if (!document.fonts?.check) return { regular: false, bold: false };
  const loaded = [...document.fonts].filter((f) => f.family.replace(/['"]/g, '') === 'AL-Mohanad' && f.status === 'loaded');
  return {
    regular: loaded.some((f) => String(f.weight) === '400' || f.weight === 'normal'),
    bold: loaded.some((f) => String(f.weight) === '700' || f.weight === 'bold'),
  };
}
