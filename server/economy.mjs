// الاقتصاد — التسعير والتسوية (الأقسام 12، 14، 15، 16، 17)
import { ASSETS, SECTORS, SECTOR_BY_KEY } from './content.mjs';
import { clamp, rand, round50, round100 } from './util.mjs';

/** حالة القطاعات في بداية المباراة */
export function createSectorStates() {
  const out = {};
  for (const s of SECTORS) {
    out[s.key] = { key: s.key, index: 1, momentum: 0, demand: 0, lastChange: 0 };
  }
  return out;
}

/** نسخ الأصول إلى نسخ حيّة خاصة بالغرفة */
export function createAssetInstances() {
  return ASSETS.map((tpl) => {
    let mult = 1;
    if (tpl.hiddenTraits.includes('Undervalued')) mult = 0.85;
    if (tpl.hiddenTraits.includes('Overvalued')) mult = 1.15;
    return {
      ...tpl,
      traits: tpl.traits.slice(),
      hiddenTraits: tpl.hiddenTraits.slice(),
      mult,
      currentValue: round50(tpl.baseValue * mult),
      lastChange: 0,
      ownerId: null,
      status: 'pool', // pool | listed | owned
      lastPrice: null, // آخر سعر دفعه لاعب فعليًا
      timesListed: 0,
      startingBid: round50(tpl.baseValue * mult * 0.55),
      revealed: false, // هل انكشفت سماته المخفية للمالك
    };
  });
}

/**
 * حركة القطاعات عند إغلاق السوق.
 * drift = انحياز الجولة (المخفي + الأحداث) + العرض والطلب + الزخم + عشوائية محدودة + ارتداد للمتوسط
 */
export function settleSectors(room) {
  for (const key of Object.keys(room.sectors)) {
    const s = room.sectors[key];
    const def = SECTOR_BY_KEY[key];
    const bias = room.roundBias[key] || 0;

    // العرض والطلب: قرارات اللاعبين تحرك السوق لكن بسقف (القسم 15)
    const demandPressure = clamp(s.demand * 0.0035, -0.03, 0.03);
    const noise = rand(-def.volatility, def.volatility);
    const meanReversion = -(s.index - 1) * 0.18; // يمنع النمو اللانهائي

    let drift = bias + demandPressure + s.momentum * 0.35 + noise + meanReversion;
    drift = clamp(drift, -0.25, 0.25);

    s.lastChange = drift;
    s.index = clamp(s.index * (1 + drift), 0.5, 2.0);
    s.momentum = clamp(s.momentum * 0.5 + drift * 0.5, -0.12, 0.12);
    s.demand = 0;
  }
}

/** تحديث قيمة كل أصل بعد حركة القطاعات */
export function updateAssetValues(room) {
  for (const asset of room.assets) {
    const sector = room.sectors[asset.sector];
    let d = rand(-asset.volatility, asset.volatility) * 0.5;

    if (asset.hiddenTraits.includes('Troubled')) d -= 0.022;
    if (asset.hiddenTraits.includes('Overvalued')) d -= 0.018;
    if (asset.hiddenTraits.includes('Undervalued')) d += 0.022;
    if (asset.traits.includes('Government Backed')) d *= 0.6; // أقل تقلبًا
    if (asset.traits.includes('Viral')) d *= 1.25;

    asset.mult = clamp(asset.mult * (1 + d), 0.55, 1.7);
    const prev = asset.currentValue;
    asset.currentValue = round50(asset.baseValue * sector.index * asset.mult);
    asset.lastChange = prev ? (asset.currentValue - prev) / prev : 0;
  }
}

/**
 * النطاق التقريبي المعروض للاعب — لا تظهر القيمة الحقيقية أبدًا (القسم 12).
 * كلما زادت المخاطرة اتسع النطاق.
 */
export function valueRange(asset) {
  const band = 0.07 + asset.risk * 0.02;
  return {
    low: round50(asset.currentValue * (1 - band)),
    high: round50(asset.currentValue * (1 + band)),
  };
}

/** سعر البيع الفوري للسوق — أقل من القيمة حسب السيولة (القسم 16) */
const LIQUIDITY_FACTOR = { 0: 0.70, 1: 0.733, 2: 0.80, 3: 0.867, 4: 0.91, 5: 0.95 };
export function instantSellPrice(asset) {
  const factor = LIQUIDITY_FACTOR[asset.liquidity] ?? 0.8;
  return round50(asset.currentValue * factor);
}

/** الدخل الدوري لأصول الدخل فقط (القسم 17) */
export function assetIncome(asset) {
  if (!asset.income) return 0;
  return round50(asset.currentValue * asset.income * 0.01);
}

/** Cash + قيمة الأصول - الدين (القسم 17) — القرض لا يرفع Net Worth */
export function netWorth(player, room) {
  let total = player.cash - player.debt;
  for (const assetId of player.assets) {
    const asset = room.assetById[assetId];
    if (asset) total += asset.currentValue;
  }
  return Math.round(total);
}

/** قيمة تقريبية تُعرض للاعبين الآخرين (لا نكشف الأرقام الدقيقة) */
export const publicWealth = (v) => round100(v);
