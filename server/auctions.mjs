// المزادات (القسم 8) — متزامنة، حجز أموال، Anti-Sniping
import { clamp, round50, shuffle, uid } from './util.mjs';

/** عدد الأصول المعروضة حسب عدد اللاعبين (القسم 8) */
export function auctionCount(playerCount) {
  if (playerCount <= 5) return 3;
  if (playerCount <= 8) return 4;
  if (playerCount <= 12) return 5;
  return 6;
}

const ANTI_SNIPE_WINDOW_MS = 3000;
const ANTI_SNIPE_ADD_MS = 3000;
const MAX_EXTENSIONS = 4;

export function bidIncrement(current) {
  return Math.max(100, round50(current * 0.05));
}

export function minNextBid(auction) {
  if (!auction.currentBid) return auction.startingBid;
  return auction.currentBid + bidIncrement(auction.currentBid);
}

/**
 * اختيار أصول الجولة (Asset Spawn Director — القسم 40)
 * كل جولة: فرصة رخيصة + فرصة متوسطة + أصل أكبر، مع تنويع القطاعات.
 */
export function spawnAuctions(room) {
  const count = auctionCount(room.playerList().length);
  const pool = room.assets.filter((a) => a.status === 'pool');
  if (!pool.length) return [];

  const tierOf = (a) => (a.currentValue < 2600 ? 'cheap' : a.currentValue <= 3900 ? 'mid' : 'big');
  const byTier = { cheap: [], mid: [], big: [] };
  for (const a of shuffle(pool)) byTier[tierOf(a)].push(a);

  const chosen = [];
  const usedSectors = new Set();

  const take = (candidates) => {
    // فضّل قطاعًا لم يظهر بعد في هذه الجولة
    const fresh = candidates.find((a) => !usedSectors.has(a.sector) && !chosen.includes(a));
    const fallback = candidates.find((a) => !chosen.includes(a));
    const asset = fresh || fallback;
    if (asset) {
      chosen.push(asset);
      usedSectors.add(asset.sector);
    }
    return asset;
  };

  take(byTier.cheap);
  take(byTier.mid);
  take(byTier.big);

  const rest = shuffle([...byTier.cheap, ...byTier.mid, ...byTier.big]);
  while (chosen.length < count) {
    if (!take(rest)) break;
  }

  const window = room.openEndsAt - room.openStartedAt;
  const auctions = chosen.map((asset, i) => {
    asset.status = 'listed';
    asset.timesListed += 1;
    // إغلاقات متدرجة: لا تنتهي كل المزادات في نفس اللحظة
    const ratio = chosen.length === 1 ? 0.95 : 0.55 + 0.4 * (i / (chosen.length - 1));
    return {
      id: uid('auc'),
      assetId: asset.id,
      type: 'open', // Open Auction: الجميع يرى أعلى سعر دون هوية صاحبه
      startingBid: asset.startingBid,
      currentBid: 0,
      highestBidderId: null,
      reservedAmount: 0,
      bidders: new Set(),
      bidCount: 0,
      endAt: Math.round(room.openStartedAt + window * ratio),
      extensions: 0,
      status: 'live',
      round: room.round,
    };
  });

  return auctions;
}

/**
 * مزايدة — كل التحققات على السيرفر (القسم 48).
 * يمنع Double Spend عبر حجز الأموال.
 */
export function placeBid(room, player, auctionId, amount) {
  if (room.phase !== 'open') return { error: 'السوق مغلق' };
  const auction = room.auctions.find((a) => a.id === auctionId);
  if (!auction) return { error: 'المزاد غير موجود' };
  if (auction.status !== 'live') return { error: 'انتهى هذا المزاد' };

  const now = Date.now();
  if (now >= auction.endAt) return { error: 'انتهى وقت المزاد' };
  if (auction.highestBidderId === player.id) return { error: 'أنت المتصدر بالفعل' };

  const min = minNextBid(auction);
  const value = Math.round(Number(amount));
  if (!Number.isFinite(value) || value < min) return { error: `أقل مزايدة ${min.toLocaleString('en-US')}` };

  const available = player.cash - player.reserved;
  if (value > available) return { error: 'سيولتك المتاحة لا تكفي' };

  const asset = room.assetById[auction.assetId];

  // تحرير حجز المزايد السابق وإشعاره — أن تُتجاوز دون أن تدري يقتل التوتر
  if (auction.highestBidderId) {
    const previous = room.players.get(auction.highestBidderId);
    if (previous) {
      previous.reserved = Math.max(0, previous.reserved - auction.reservedAmount);
      room.notify(previous.id, { kind: 'outbid', text: `تجاوزك ${player.name} على ${asset.name}` });
    }
  }

  auction.currentBid = value;
  auction.highestBidderId = player.id;
  auction.reservedAmount = value;
  auction.bidCount += 1;
  auction.bidders.add(player.id);
  player.reserved += value;
  player.stats.bids += 1;
  player.activity += 2;

  // Anti-Sniping (القسم 8) — لا يتجاوز إغلاق السوق أبدًا
  const remaining = auction.endAt - now;
  if (remaining <= ANTI_SNIPE_WINDOW_MS && auction.extensions < MAX_EXTENSIONS) {
    const extended = Math.min(now + ANTI_SNIPE_ADD_MS, room.openEndsAt);
    if (extended > auction.endAt) {
      auction.endAt = extended;
      auction.extensions += 1;
    }
  }

  // الطلب يتحرك بقرارات اللاعبين (القسم 15)
  room.sectors[asset.sector].demand += 1;
  room.roundStats.bids += 1;

  return { ok: true, auction };
}

/** حسم المزاد — المال يُخصم مرة واحدة فقط */
export function resolveAuction(room, auction) {
  if (auction.status !== 'live') return null;
  auction.status = 'closed';

  const asset = room.assetById[auction.assetId];
  const winner = auction.highestBidderId ? room.players.get(auction.highestBidderId) : null;

  if (!winner) {
    // لم يُشترَ: يعود للسوق بسعر أقل، وقد يتحول إلى Distressed (القسم 40)
    asset.status = 'pool';
    asset.startingBid = round50(Math.max(300, asset.startingBid * 0.88));
    if (asset.timesListed >= 3) {
      asset.mult = clamp(asset.mult * 0.97, 0.55, 1.7);
      if (!asset.traits.includes('Distressed')) asset.traits.push('Distressed');
    }
    room.pushFeed(`لم يُشترَ ${asset.name} — يعود للسوق بسعر أقل`);
    return { auction, asset, winner: null };
  }

  const price = auction.currentBid;
  winner.reserved = Math.max(0, winner.reserved - auction.reservedAmount);
  winner.cash -= price;
  auction.reservedAmount = 0;

  asset.ownerId = winner.id;
  asset.status = 'owned';
  asset.lastPrice = price;
  asset.startingBid = round50(asset.currentValue * 0.55);
  winner.assets.push(asset.id);
  winner.stats.auctionsWon += 1;
  winner.stats.spent += price;

  // فقاعة: الدفع فوق القيمة يرفع الطلب أكثر (الأقسام 15، 33)
  const overpay = (price - asset.currentValue) / Math.max(1, asset.currentValue);
  room.sectors[asset.sector].demand += clamp(overpay * 12, -2, 4) + 1;

  room.notify(winner.id, { kind: 'won', text: `ربحت ${asset.name} بـ ${price.toLocaleString('en-US')}` });
  for (const bidderId of auction.bidders) {
    if (bidderId !== winner.id) {
      room.notify(bidderId, { kind: 'lost', text: `${winner.name} أخذ ${asset.name}` });
    }
  }

  room.pushFeed(`${winner.name} فاز بـ ${asset.name} مقابل ${price.toLocaleString('en-US')}`);
  return { auction, asset, winner, price };
}

/** إغلاق كل المزادات الحيّة (عند إغلاق السوق) */
export function resolveDueAuctions(room, now = Date.now(), force = false) {
  const results = [];
  for (const auction of room.auctions) {
    if (auction.status === 'live' && (force || now >= auction.endAt)) {
      const result = resolveAuction(room, auction);
      if (result) results.push(result);
    }
  }
  return results;
}
