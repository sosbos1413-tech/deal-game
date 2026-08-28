// الصفقات لاعب ↔ لاعب (القسم 9) — سرية، بمهلة، مع حجز الأموال والأصول
import { uid } from './util.mjs';

/** المراحل التي يُسمح فيها بالصفقات لاعب ↔ لاعب */
export const DEAL_PHASES = new Set(['open', 'talk', 'final']);

export const DEAL_TTL_MS = 20000; // مهلة 20 ثانية أثناء ضغط السوق
export const TALK_DEAL_TTL_MS = 45000; // في جلسة التفاوض المساومة تحتاج نفَسًا أطول

export const dealTtl = (room) => (room.phase === 'talk' ? TALK_DEAL_TTL_MS : DEAL_TTL_MS);
const MAX_PENDING_OUT = 3;

function assetsOwnedBy(room, ids, playerId) {
  return ids.every((id) => {
    const asset = room.assetById[id];
    return asset && asset.ownerId === playerId;
  });
}

/** تحرير كل ما حجزته الصفقة */
function releaseDeal(room, deal) {
  const from = room.players.get(deal.fromId);
  if (from) from.reserved = Math.max(0, from.reserved - deal.giveCash);
  for (const assetId of deal.giveAssets) {
    if (room.assetLocks.get(assetId) === deal.id) room.assetLocks.delete(assetId);
  }
}

export function createDeal(room, from, payload) {
  if (!DEAL_PHASES.has(room.phase)) return { error: 'وقت الصفقات مغلق الآن' };

  const to = room.players.get(payload.toId);
  if (!to || to.id === from.id) return { error: 'اللاعب غير موجود' };

  const giveCash = Math.max(0, Math.round(Number(payload.giveCash) || 0));
  const receiveCash = Math.max(0, Math.round(Number(payload.receiveCash) || 0));
  const giveAssets = [...new Set((payload.giveAssets || []).map(String))];
  const receiveAssets = [...new Set((payload.receiveAssets || []).map(String))];

  if (!giveCash && !receiveCash && !giveAssets.length && !receiveAssets.length) {
    return { error: 'العرض فارغ' };
  }

  const pendingOut = room.dealList().filter((d) => d.fromId === from.id && d.status === 'pending');
  if (pendingOut.length >= MAX_PENDING_OUT) return { error: 'لديك عروض معلّقة كثيرة' };

  if (giveCash > from.cash - from.reserved) return { error: 'سيولتك المتاحة لا تكفي' };
  if (!assetsOwnedBy(room, giveAssets, from.id)) return { error: 'أصل لم يعد ملكك' };
  if (!assetsOwnedBy(room, receiveAssets, to.id)) return { error: 'أصل لم يعد ملك الطرف الآخر' };

  for (const assetId of giveAssets) {
    if (room.assetLocks.has(assetId)) return { error: 'أصل مرتبط بعرض آخر' };
  }

  const now = Date.now();
  const deal = {
    id: uid('deal'),
    fromId: from.id,
    toId: to.id,
    giveCash,
    receiveCash,
    giveAssets,
    receiveAssets,
    status: 'pending',
    createdAt: now,
    expiresAt: Math.min(now + dealTtl(room), room.phaseEndsAt),
    counterOfId: payload.counterOfId || null,
  };

  // حجز ما يقدّمه المُرسِل حتى لا يُصرف مرتين
  from.reserved += giveCash;
  for (const assetId of giveAssets) room.assetLocks.set(assetId, deal.id);

  room.deals.set(deal.id, deal);
  from.stats.offersSent += 1;
  from.activity += 2;
  room.roundStats.offers += 1;

  return { ok: true, deal };
}

/** قبول — يُعاد التحقق من كل شيء لحظة التنفيذ (القسم 51) */
export function acceptDeal(room, player, dealId) {
  const deal = room.deals.get(dealId);
  if (!deal) return { error: 'العرض غير موجود' };
  if (deal.toId !== player.id) return { error: 'ليس عرضك' };
  if (deal.status !== 'pending') return { error: 'العرض لم يعد متاحًا' };
  if (Date.now() > deal.expiresAt) {
    expireDeal(room, deal);
    return { error: 'انتهت مهلة العرض' };
  }

  const from = room.players.get(deal.fromId);
  if (!from) return { error: 'اللاعب غير متصل' };

  // فشل آمن إذا تغيّرت الملكية بين الإرسال والقبول
  if (!assetsOwnedBy(room, deal.giveAssets, from.id) || !assetsOwnedBy(room, deal.receiveAssets, player.id)) {
    deal.status = 'failed';
    releaseDeal(room, deal);
    return { error: 'تغيّرت الملكية — أُلغيت الصفقة' };
  }
  if (deal.receiveCash > player.cash - player.reserved) {
    return { error: 'سيولتك المتاحة لا تكفي' };
  }
  for (const assetId of deal.receiveAssets) {
    if (room.assetLocks.has(assetId)) return { error: 'أصل مرتبط بعرض آخر' };
  }

  // التنفيذ الذري
  releaseDeal(room, deal);

  from.cash -= deal.giveCash;
  player.cash += deal.giveCash;
  player.cash -= deal.receiveCash;
  from.cash += deal.receiveCash;

  for (const assetId of deal.giveAssets) transferAsset(room, assetId, from, player);
  for (const assetId of deal.receiveAssets) transferAsset(room, assetId, player, from);

  deal.status = 'accepted';
  deal.closedAt = Date.now();

  const size = deal.giveCash + deal.receiveCash + estimateAssets(room, deal);
  for (const p of [from, player]) {
    p.stats.deals += 1;
    p.stats.biggestDeal = Math.max(p.stats.biggestDeal, size);
    p.activity += 3;
  }
  from.partners.add(player.id);
  player.partners.add(from.id);
  room.roundStats.deals += 1;

  room.pushFeed(`صفقة بين ${from.name} و${player.name}`);
  return { ok: true, deal };
}

function estimateAssets(room, deal) {
  const sum = (ids) => ids.reduce((t, id) => t + (room.assetById[id]?.currentValue || 0), 0);
  return sum(deal.giveAssets) + sum(deal.receiveAssets);
}

function transferAsset(room, assetId, fromPlayer, toPlayer) {
  const asset = room.assetById[assetId];
  if (!asset) return;
  fromPlayer.assets = fromPlayer.assets.filter((id) => id !== assetId);
  toPlayer.assets.push(assetId);
  asset.ownerId = toPlayer.id;
}

export function rejectDeal(room, player, dealId) {
  const deal = room.deals.get(dealId);
  if (!deal) return { error: 'العرض غير موجود' };
  if (deal.toId !== player.id && deal.fromId !== player.id) return { error: 'ليس عرضك' };
  if (deal.status !== 'pending') return { error: 'العرض لم يعد متاحًا' };

  deal.status = deal.fromId === player.id ? 'cancelled' : 'rejected';
  releaseDeal(room, deal);
  return { ok: true, deal };
}

/** عرض مضاد: يرفض الأصلي وينشئ عرضًا معكوسًا */
export function counterDeal(room, player, dealId, payload) {
  const original = room.deals.get(dealId);
  if (!original) return { error: 'العرض غير موجود' };
  if (original.toId !== player.id) return { error: 'ليس عرضك' };
  if (original.status !== 'pending') return { error: 'العرض لم يعد متاحًا' };

  const result = createDeal(room, player, {
    toId: original.fromId,
    giveCash: payload.giveCash,
    receiveCash: payload.receiveCash,
    giveAssets: payload.giveAssets,
    receiveAssets: payload.receiveAssets,
    counterOfId: original.id,
  });
  if (result.error) return result;

  original.status = 'countered';
  releaseDeal(room, original);
  return result;
}

export function expireDeal(room, deal) {
  if (deal.status !== 'pending') return;
  deal.status = 'expired';
  releaseDeal(room, deal);
}

/** تنظيف العروض المنتهية — يُستدعى كل tick */
export function expireDueDeals(room, now = Date.now()) {
  let changed = false;
  for (const deal of room.deals.values()) {
    if (deal.status === 'pending' && now > deal.expiresAt) {
      expireDeal(room, deal);
      changed = true;
    }
  }
  return changed;
}

/** إغلاق السوق يلغي كل العروض غير المنفذة (القسم 51) */
export function cancelAllPending(room) {
  for (const deal of room.deals.values()) {
    if (deal.status === 'pending') {
      deal.status = 'expired';
      releaseDeal(room, deal);
    }
  }
}
