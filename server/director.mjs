// Game Director V0.1 (الأقسام 28، 34، 37، 46)
// «Game Director يصنع الظروف، ولا يصنع الفائز.»
import {
  ASSET_INTEL_TEMPLATES,
  EVENT_DECK,
  INTEL_SOURCES,
  INTEL_TEMPLATES,
  INTEL_TYPES,
  SECTOR_BY_KEY,
  SECTOR_LINKS,
} from './content.mjs';
import { chance, clamp, pick, rand, uid, weightedPick } from './util.mjs';

const EVENT_COOLDOWN_ROUNDS = 3;
const NO_NEW_EVENT_TAIL_MS = 10000; // آخر 10 ثوانٍ: لا أحداث جديدة (القسم 36)

/** القطاعات التي لها أصول فعلية في المباراة */
export function sectorsInPlay(room) {
  const keys = new Set();
  for (const asset of room.assets) {
    if (asset.status !== 'pool' || asset.timesListed > 0) keys.add(asset.sector);
  }
  if (!keys.size) for (const asset of room.assets) keys.add(asset.sector);
  return [...keys];
}

/**
 * تخطيط الجولة: انحياز مخفي لقطاع أو اثنين + جدولة الحدث والمعلومات.
 * هذا الانحياز هو «الحقيقة» التي تشير إليها المعلومات الصادقة.
 */
export function planRound(room) {
  room.roundBias = {};
  for (const key of Object.keys(room.sectors)) room.roundBias[key] = 0;

  const inPlay = sectorsInPlay(room);
  const count = room.round >= 4 ? 2 : 1;
  const magnitude = 0.03 + (room.heat / 100) * 0.035;

  const chosen = [];
  for (let i = 0; i < count && i < inPlay.length; i++) {
    const key = pick(inPlay.filter((k) => !chosen.includes(k)));
    if (!key) break;
    chosen.push(key);
    const direction = chance(0.5) ? 1 : -1;
    room.roundBias[key] = direction * rand(magnitude * 0.7, magnitude * 1.4);
  }

  const window = room.openEndsAt - room.openStartedAt;
  const safeEnd = room.openEndsAt - NO_NEW_EVENT_TAIL_MS;

  // حدث واحد لكل جولة (متطلب Prototype V0.1)
  room.scheduledEventAt = clamp(
    room.openStartedAt + window * rand(0.3, 0.6),
    room.openStartedAt + 5000,
    safeEnd,
  );
  room.eventFired = false;

  // 2–3 بطاقات معلومات موزعة على فترات مختلفة
  const intelCount = room.round === 1 ? 2 : 3;
  room.scheduledIntel = [];
  for (let i = 0; i < intelCount; i++) {
    room.scheduledIntel.push({
      at: Math.round(room.openStartedAt + window * rand(0.08, 0.62)),
      done: false,
    });
  }
  room.scheduledIntel.sort((a, b) => a.at - b.at);
}

/** Heat 0–100 (القسم 27) — اللاعبون أنفسهم يصنعونه */
export function updateHeat(room) {
  const s = room.roundStats;
  const activity = clamp(s.bids * 1.0 + s.deals * 2.5 + s.sells * 1.5 + s.offers * 0.5, 0, 28);
  const progression = 12 + (room.round - 1) * 7;
  const target = clamp(progression + activity, 0, 100);
  room.heat = Math.round(clamp(room.heat * 0.55 + target * 0.45, 0, 100));
  if (room.round >= room.totalRounds) room.heat = Math.max(room.heat, 70);
}

/** Weighted Contextual Random — وليس randomEvent() (القسم 34) */
export function chooseEvent(room) {
  const isTurningRound = room.round === 4;
  const isFinalRound = room.round === room.totalRounds;
  const lastSectors = new Set(room.lastEventSectors || []);

  const candidates = EVENT_DECK.filter((e) => {
    if (e.minRound > room.round) return false;
    if ((room.eventCooldown[e.id] || 0) > room.round) return false;
    if (e.deck === 'finale' && !isFinalRound) return false;
    return true;
  }).map((e) => {
    let weight = e.weight;

    if (e.strength === 'turning') {
      if (isTurningRound) weight *= 6; // نقطة التحول مضمونة في الجولة 4 (القسم 46)
      else if (isFinalRound) weight *= 2.5;
      else if (room.round < 4) weight = 0;
      else weight *= 0.35;
    }
    if (room.round === 1) weight = e.strength === 'mild' ? weight * 3 : weight * 0.15;
    if (isFinalRound && e.deck === 'finale') weight *= 4;

    // Heat عالي يفتح الباب لأحداث أقوى (القسم 27)
    if (e.strength === 'strong') weight *= room.heat > 55 ? 1.5 : 0.9;
    if (e.strength === 'mild' && room.heat > 70) weight *= 0.7;

    // منع تكرار نفس القطاع مباشرة (القسم 46)
    const touches = e.effects.map(([key]) => key);
    if (touches.some((key) => lastSectors.has(key))) weight *= 0.4;

    return { ...e, weight };
  });

  return weightedPick(candidates) || null;
}

/** تطبيق الحدث على انحياز الجولة + أثر جانبي محدود على القطاعات المرتبطة */
export function fireEvent(room) {
  const event = chooseEvent(room);
  if (!event) return null;

  const touched = [];
  for (const [key, delta] of event.effects) {
    if (key === '__all') {
      for (const sectorKey of Object.keys(room.sectors)) {
        room.roundBias[sectorKey] = (room.roundBias[sectorKey] || 0) + delta;
      }
      touched.push('__all');
      continue;
    }
    room.roundBias[key] = (room.roundBias[key] || 0) + delta;
    touched.push(key);

    // علاقات محدودة بقطاعات أخرى (القسم 11)
    for (const [linkedKey, factor] of SECTOR_LINKS[key] || []) {
      room.roundBias[linkedKey] = (room.roundBias[linkedKey] || 0) + delta * factor * 0.5;
    }
  }

  room.eventCooldown[event.id] = room.round + EVENT_COOLDOWN_ROUNDS;
  room.lastEventSectors = touched;

  const record = {
    id: uid('ev'),
    eventId: event.id,
    title: event.title,
    text: event.text,
    strength: event.strength,
    round: room.round,
    sectors: event.effects
      .filter(([key]) => key !== '__all')
      .map(([key]) => SECTOR_BY_KEY[key]?.name)
      .filter(Boolean),
    at: Date.now(),
  };
  room.activeEvents.push(record);
  room.pushFeed(`حدث: ${event.title}`);
  return record;
}

// ————————————————————————————————————————————
// المعلومات (الأقسام 18، 19، 37)
// ————————————————————————————————————————————

function pickIntelType(room) {
  const entries = Object.entries(INTEL_TYPES).map(([key, def]) => {
    let weight = def.weight;
    // الشك يتصاعد مع الجولات (القسم 6: الجولة 3 = الشك)
    if (key === 'rumor' || key === 'misleading') weight *= room.round >= 3 ? 1.4 : 0.6;
    if (key === 'confirmed') weight *= room.round <= 2 ? 1.5 : 1;
    return { key, def, weight };
  });
  return weightedPick(entries);
}

/** توليد بطاقة معلومة — صادقة أو لا، دون كشف نسبة الدقة أبدًا */
export function makeIntelCard(room) {
  const chosen = pickIntelType(room);
  const type = chosen.key;
  const def = chosen.def;

  // معلومة على مستوى الأصل مرتبطة بسمة مخفية
  if (chance(0.25)) {
    const card = makeAssetIntel(room, type, def);
    if (card) return card;
  }

  const inPlay = sectorsInPlay(room);
  const biased = inPlay.filter((key) => Math.abs(room.roundBias[key] || 0) > 0.015);
  const sectorKey = biased.length && chance(0.65) ? pick(biased) : pick(inPlay);
  const bias = room.roundBias[sectorKey] || 0;

  const truthful = Math.abs(bias) > 0.015 && chance(def.truthLevel);
  let direction;
  if (Math.abs(bias) <= 0.015) direction = chance(0.5) ? 'up' : 'down';
  else if (truthful) direction = bias > 0 ? 'up' : 'down';
  else direction = bias > 0 ? 'down' : 'up';

  const sectorName = SECTOR_BY_KEY[sectorKey].name;
  const text = pick(INTEL_TEMPLATES[type][direction]).replace('{sector}', sectorName);

  return {
    id: uid('intel'),
    type,
    typeLabel: def.label,
    source: pick(INTEL_SOURCES[type]),
    text,
    sectorKey,
    sectorName,
    assetId: null,
    direction,
    truthful, // داخلي فقط — لا يُرسل للعميل
    round: room.round,
    expiresRound: room.round + (type === 'confirmed' ? 1 : 2),
    canShare: def.canShare,
    sharedBy: null,
    strength: type === 'confirmed' || type === 'leak' ? 2 : 1,
  };
}

function makeAssetIntel(room, type, def) {
  const traitKeys = Object.keys(ASSET_INTEL_TEMPLATES);
  const inPlay = room.assets.filter((a) => a.status !== 'pool' || a.timesListed > 0);
  if (!inPlay.length) return null;

  const truthful = chance(def.truthLevel);
  let asset;
  let trait;

  if (truthful) {
    const withHidden = inPlay.filter((a) => a.hiddenTraits.some((t) => traitKeys.includes(t)));
    if (!withHidden.length) return null;
    asset = pick(withHidden);
    trait = pick(asset.hiddenTraits.filter((t) => traitKeys.includes(t)));
  } else {
    const withoutHidden = inPlay.filter((a) => !a.hiddenTraits.length);
    if (!withoutHidden.length) return null;
    asset = pick(withoutHidden);
    trait = pick(traitKeys);
  }

  const text = pick(ASSET_INTEL_TEMPLATES[trait]).replace('{asset}', asset.name);
  const negative = trait === 'Troubled' || trait === 'Overvalued' || trait === 'Debt Heavy';

  return {
    id: uid('intel'),
    type,
    typeLabel: def.label,
    source: pick(INTEL_SOURCES[type]),
    text,
    sectorKey: asset.sector,
    sectorName: SECTOR_BY_KEY[asset.sector].name,
    assetId: asset.id,
    direction: negative ? 'down' : 'up',
    truthful,
    round: room.round,
    expiresRound: room.round + 2,
    canShare: def.canShare,
    sharedBy: null,
    strength: 2,
  };
}

/**
 * Information Director (القسم 37):
 * لا تجعل لاعبًا واحدًا يحصل باستمرار على أقوى المعلومات،
 * ولا توزعها بالتساوي المصطنع.
 */
export function distributeIntel(room) {
  const card = makeIntelCard(room);
  if (!card) return null;

  const players = room.playerList().filter((p) => p.intelThisRound < 2);
  if (!players.length) return null;

  const ranked = players
    .map((p) => ({ p, weight: 1 / (1 + p.intelValue * 0.6) + Math.random() * 0.4 }))
    .sort((a, b) => b.weight - a.weight);

  const targetCount = Math.max(1, Math.min(ranked.length, room.heat > 60 ? 3 : 2));
  const targets = ranked.slice(0, targetCount).map((r) => r.p);

  for (const player of targets) {
    player.intel.push({ ...card, id: uid('intel'), ownerId: player.id });
    player.intelValue += card.strength;
    player.intelThisRound += 1;
    room.notify(player.id, { kind: 'intel', text: 'وصلتك معلومة جديدة' });
  }

  return { card, targets: targets.map((p) => p.id) };
}
