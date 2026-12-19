// جولة آلية في التطبيق: إعداد القفل، بيانات تجريبية، الشاشات، التدقيق، الاعتماد، التصدير.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');

const URL = process.argv[2] || 'http://localhost:4173/';
const OUT = process.argv[3] || '/tmp/shots';
const SCALE = Number(process.env.SCALE || 1);
const errors = [];
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SCALE, locale: 'ar-SA', acceptDownloads: true, timezoneId: 'Asia/Riyadh' });
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
// اللقطة الكاملة: تُخفى العناصر الثابتة حتى لا تظهر وسط الصفحة
const FULL_CSS = '.tabs,.fab,.toast{display:none!important}';
const shot = async (name, full = false) => {
  await page.waitForTimeout(350);
  const st = full ? await page.addStyleTag({ content: FULL_CSS }) : null;
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: full });
  if (st) await st.evaluate((el) => el.remove());
  console.log('shot', name);
};
const pin = async (p) => { for (const d of p) await page.getByRole('button', { name: '٠١٢٣٤٥٦٧٨٩'[d], exact: true }).click(); };

await page.goto(URL);
await page.getByRole('button', { name: 'إنشاء رمز القفل' }).click();
await shot('01-setup');
await pin('135790');
await page.getByRole('button', { name: 'التالي' }).click();
await pin('135790');
await page.getByRole('button', { name: 'تأكيد' }).click();
await page.getByText('ابدأ ديوانك').waitFor();
await shot('02-today-empty');
await page.getByRole('button', { name: 'جرّب ببيانات تجريبية' }).click();
await page.getByText('ما يعود من الوكيل').waitFor();
await shot('03-today', true);

await page.getByRole('button', { name: 'المعاملات' }).click();
await shot('04-tx-list', true);
await page.getByText('تجديد عقد إيجار مقر مكتب مصر (تجريبي)').first().click();
await page.getByText('سلسلة السوابق').waitFor();
await shot('05-tx-detail', true);

await page.getByRole('button', { name: 'الخطابات' }).click();
await page.getByText('تجديد عقد إيجار مقر مكتب مصر').first().click();
await page.getByText('الجهة والقالب').waitFor();
await shot('06-letter-top');
await page.getByRole('button', { name: 'تشغيل التدقيق' }).click();
await page.waitForTimeout(300);
await shot('07-letter-audit', true);
// تطبيق المحدد ثم الإقرار والاعتماد
await page.getByRole('button', { name: /تطبيق المحدد/ }).click();
await page.waitForTimeout(300);
await shot('08-letter-after-fix', true);
const ack = page.getByText('اطلعت على الملاحظات المتبقية');
if (await ack.count()) await ack.click();
await page.getByRole('button', { name: 'اعتماد' }).click();
await page.getByText('التصدير').first().waitFor();
await shot('09-letter-approved', true);
await page.getByRole('button', { name: /تصدير Word/ }).click();
const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'حفظ على الجهاز' }).click()]);
await dl.saveAs(`${OUT}/${dl.suggestedFilename()}`);
console.log('download', dl.suggestedFilename());

await page.getByRole('button', { name: 'المكاتب' }).click();
await shot('10-offices');
await page.getByText('مكتب مصر').first().click();
await shot('11-office', true);
await page.getByRole('button', { name: 'المجلة' }).click();
await shot('12-journal', true);
await page.getByRole('button', { name: 'التنبيهات' }).click();
await shot('13-alerts', true);
await page.getByRole('button', { name: 'الإعدادات' }).click();
await page.getByRole('button', { name: 'ليلي' }).click();
await shot('14-settings-dark', true);
await page.getByRole('button', { name: 'اليوم' }).click();
await shot('15-today-dark');
await page.getByRole('button', { name: 'المعاملات' }).click();
await page.getByText('تجديد عقد إيجار مقر مكتب مصر (تجريبي)').first().click();
await shot('16-tx-dark');
// القفل وإعادة الفتح
await page.getByRole('button', { name: 'قفل', exact: true }).click();
await shot('17-lock');
await pin('135790');
await page.getByRole('button', { name: 'فتح' }).click();
await page.getByText('سلسلة السوابق').waitFor();
console.log('reopened ok');
console.log('ERRORS', JSON.stringify(errors, null, 1));
await browser.close();
