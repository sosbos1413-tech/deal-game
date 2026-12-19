// يرسم أيقونات التطبيق (ختم الديوان) بمتصفح Chromium المحلي.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { readFileSync } from 'node:fs';

const font = readFileSync('src/assets/fonts/noto-naskh-arabic-arabic-700-normal.woff2').toString('base64');
const svg = (pad) => `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <rect width="512" height="512" fill="#5e1a2b"/>
  <g opacity="0.07" fill="none" stroke="#fff" stroke-width="3">
    ${[0, 1, 2, 3].flatMap((i) => [0, 1, 2, 3].map((j) => `<g transform="translate(${i * 128 + 64} ${j * 128 + 64})"><rect x="-30" y="-30" width="60" height="60"/><rect x="-30" y="-30" width="60" height="60" transform="rotate(45)"/></g>`)).join('')}
  </g>
  <g transform="translate(256 256) scale(${1 - pad}) rotate(-10)">
    <circle r="190" fill="#f6efe2"/>
    <circle r="172" fill="none" stroke="#b8895a" stroke-width="10"/>
    <circle r="140" fill="none" stroke="#5e1a2b" stroke-width="4"/>
    <g fill="#b8895a">${Array.from({ length: 24 }, (_, k) => `<circle cx="${156 * Math.cos((k * Math.PI) / 12)}" cy="${156 * Math.sin((k * Math.PI) / 12)}" r="4.5"/>`).join('')}</g>
    <text x="0" y="62" text-anchor="middle" font-family="DiwanIcon" font-weight="700" font-size="210" fill="#5e1a2b">د</text>
  </g>
</svg>`;

const browser = await chromium.launch();
const page = await browser.newPage();
const shots = [
  ['public/icons/icon-512.png', 512, 0.04],
  ['public/icons/icon-192.png', 192, 0.04],
  ['public/icons/apple-touch-icon.png', 180, 0.08],
  ['public/icons/icon-maskable-512.png', 512, 0.2],
];
for (const [file, size, pad] of shots) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<html><head><style>@font-face{font-family:DiwanIcon;src:url(data:font/woff2;base64,${font}) format('woff2');font-weight:700}
    html,body{margin:0}svg{width:${size}px;height:${size}px;display:block}</style></head><body>${svg(pad)}</body></html>`);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: file, omitBackground: false });
  console.log('icon', file);
}
await browser.close();
