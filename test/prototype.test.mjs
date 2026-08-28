// اختبارات القسم 51 من وثيقة التصميم
import test from 'node:test';
import assert from 'node:assert/strict';

import { Room } from '../server/room.mjs';
import { minNextBid, placeBid, resolveDueAuctions, spawnAuctions } from '../server/auctions.mjs';
import {
  acceptDeal,
  cancelAllPending,
  counterDeal,
  createDeal,
  expireDueDeals,
} from '../server/deals.mjs';
import { netWorth, settleSectors, updateAssetValues } from '../server/economy.mjs';

function makeRoom(count = 3) {
  const room = new Room('TEST');
  const players = [];
  for (let i = 0; i < count; i++) players.push(room.addPlayer(`لاعب${i + 1}`).player);
  room.start(players[0].id, { rounds: 4 });
  room.beginOpen();
  return { room, players };
}

/** يمنح لاعبًا أصلًا مباشرة (لاختبارات الصفقات) */
function grant(room, player, assetId, price = 2000) {
  const asset = room.assetById[assetId];
  asset.ownerId = player.id;
  asset.status = 'owned';
  asset.lastPrice = price;
  player.assets.push(assetId);
  return asset;
}

function freeAsset(room, exclude = []) {
  return room.assets.find((a) => a.status === 'pool' && !exclude.includes(a.id));
}

// ————————————————————————— المزاد —————————————————————————

test('مزاد: لاعبان يزايدان في نفس اللحظة — واحد فقط يتصدر والحجز ينتقل', () => {
  const { room, players } = makeRoom(3);
  const auction = room.auctions[0];

  const first = placeBid(room, players[0], auction.id, auction.startingBid);
  const second = placeBid(room, players[1], auction.id, minNextBid(auction));

  assert.ok(first.ok, 'المزايدة الأولى تنجح');
  assert.ok(second.ok, 'المزايدة الثانية تنجح');
  assert.equal(auction.highestBidderId, players[1].id);
  assert.equal(players[0].reserved, 0, 'حجز المزايد المتجاوَز يُحرَّر');
  assert.equal(players[1].reserved, auction.currentBid);
});

test('مزاد: المتصدر لا يزايد على نفسه، والمزايدة الأقل تُرفض', () => {
  const { room, players } = makeRoom(3);
  const auction = room.auctions[0];

  placeBid(room, players[0], auction.id, auction.startingBid);
  assert.match(placeBid(room, players[0], auction.id, 99999).error, /المتصدر/);
  assert.ok(placeBid(room, players[1], auction.id, auction.currentBid).error, 'نفس السعر يُرفض');
});

test('مزاد: لا يمكن إنفاق المال المحجوز مرتين', () => {
  const { room, players } = makeRoom(3);
  const [a1, a2] = room.auctions;
  a1.startingBid = 9000;
  a2.startingBid = 2000;

  assert.ok(placeBid(room, players[0], a1.id, 9000).ok);
  assert.equal(players[0].reserved, 9000);

  const blocked = placeBid(room, players[0], a2.id, 2000);
  assert.match(blocked.error, /سيولتك/, 'المال المحجوز غير قابل للصرف مرة أخرى');
  assert.equal(players[0].reserved, 9000, 'الحجز لم يتضاعف');
});

test('مزاد: Anti-Sniping يمدد الوقت ولا يتجاوز إغلاق السوق', () => {
  const { room, players } = makeRoom(3);
  const auction = room.auctions[0];

  room.openEndsAt = Date.now() + 60000;
  auction.endAt = Date.now() + 2000;
  const before = auction.endAt;

  assert.ok(placeBid(room, players[0], auction.id, auction.startingBid).ok);
  assert.ok(auction.endAt > before, 'أُضيف وقت');
  assert.equal(auction.extensions, 1);

  // التمديد لا يتجاوز إغلاق السوق أبدًا
  const hardClose = Date.now() + 800;
  room.openEndsAt = hardClose;
  auction.endAt = Date.now() + 500;
  placeBid(room, players[1], auction.id, minNextBid(auction));
  assert.ok(auction.endAt <= hardClose, 'لا تمديد بعد إغلاق السوق');
});

test('مزاد: الفائز الصحيح يأخذ الأصل والمال يُخصم مرة واحدة فقط', () => {
  const { room, players } = makeRoom(3);
  const auction = room.auctions[0];
  const assetId = auction.assetId;

  placeBid(room, players[0], auction.id, auction.startingBid);
  placeBid(room, players[1], auction.id, minNextBid(auction));
  const finalPrice = auction.currentBid;

  auction.endAt = Date.now() - 1;
  resolveDueAuctions(room, Date.now());

  assert.equal(room.assetById[assetId].ownerId, players[1].id);
  assert.ok(players[1].assets.includes(assetId));
  assert.equal(players[1].cash, 10000 - finalPrice);
  assert.equal(players[1].reserved, 0, 'الحجز أُفرج عنه بعد الدفع');
  assert.equal(players[0].cash, 10000, 'الخاسر لم يدفع شيئًا');

  // إعادة الحسم لا تخصم مرة ثانية
  resolveDueAuctions(room, Date.now(), true);
  assert.equal(players[1].cash, 10000 - finalPrice);
});

test('مزاد: الأصل غير المُشترى يعود للسوق بسعر أقل', () => {
  const { room } = makeRoom(3);
  const auction = room.auctions[0];
  const asset = room.assetById[auction.assetId];
  const before = asset.startingBid;

  auction.endAt = Date.now() - 1;
  resolveDueAuctions(room, Date.now());

  assert.equal(asset.status, 'pool');
  assert.ok(asset.startingBid < before, 'انخفض سعر البداية');
});

// ————————————————————————— الصفقات —————————————————————————

test('صفقة: المال والأصل يُحجزان عند الإرسال', () => {
  const { room, players } = makeRoom(3);
  const asset = grant(room, players[0], freeAsset(room).id);

  const result = createDeal(room, players[0], {
    toId: players[1].id,
    giveCash: 3000,
    giveAssets: [asset.id],
    receiveCash: 0,
    receiveAssets: [],
  });

  assert.ok(result.ok);
  assert.equal(players[0].reserved, 3000);
  assert.equal(room.assetLocks.get(asset.id), result.deal.id);
});

test('صفقة: الأصل لا يُعرض لشخصين في نفس الوقت', () => {
  const { room, players } = makeRoom(3);
  const asset = grant(room, players[0], freeAsset(room).id);

  assert.ok(createDeal(room, players[0], { toId: players[1].id, giveAssets: [asset.id], receiveCash: 500 }).ok);
  const second = createDeal(room, players[0], { toId: players[2].id, giveAssets: [asset.id], receiveCash: 500 });
  assert.match(second.error, /عرض آخر/);
});

test('صفقة: القبول ينقل المال والأصول بشكل صحيح', () => {
  const { room, players } = makeRoom(3);
  const [seller, buyer] = players;
  const asset = grant(room, seller, freeAsset(room).id);

  const { deal } = createDeal(room, seller, {
    toId: buyer.id,
    giveAssets: [asset.id],
    receiveCash: 2500,
  });

  const result = acceptDeal(room, buyer, deal.id);
  assert.ok(result.ok);
  assert.equal(asset.ownerId, buyer.id);
  assert.ok(buyer.assets.includes(asset.id));
  assert.ok(!seller.assets.includes(asset.id));
  assert.equal(seller.cash, 12500);
  assert.equal(buyer.cash, 7500);
  assert.equal(seller.reserved, 0);
  assert.equal(room.assetLocks.size, 0);
});

test('صفقة: إذا تغيّرت الملكية تفشل الصفقة بأمان', () => {
  const { room, players } = makeRoom(3);
  const [asker, owner] = players;
  const asset = grant(room, owner, freeAsset(room).id);

  // asker يطلب أصل owner مقابل مال
  const { deal } = createDeal(room, asker, {
    toId: owner.id,
    giveCash: 3000,
    receiveAssets: [asset.id],
  });
  assert.equal(asker.reserved, 3000);

  // owner يبيع الأصل للسوق قبل أن يقبل
  assert.ok(room.sellToMarket(owner, asset.id).ok);

  const result = acceptDeal(room, owner, deal.id);
  assert.match(result.error, /الملكية/);
  assert.equal(deal.status, 'failed');
  assert.equal(asker.reserved, 0, 'أُفرج عن حجز المُرسِل');
  assert.equal(asker.cash, 10000, 'لم يُخصم شيء');
});

test('صفقة: العرض ينتهي بانتهاء المهلة ويُفرج عن الحجز', () => {
  const { room, players } = makeRoom(3);
  const { deal } = createDeal(room, players[0], { toId: players[1].id, giveCash: 4000, receiveCash: 0, receiveAssets: [] });
  assert.equal(players[0].reserved, 4000);

  deal.expiresAt = Date.now() - 1;
  expireDueDeals(room, Date.now());

  assert.equal(deal.status, 'expired');
  assert.equal(players[0].reserved, 0);
  assert.match(acceptDeal(room, players[1], deal.id).error, /لم يعد متاحًا/);
});

test('صفقة: العرض المضاد يلغي الأصلي وينشئ عرضًا معكوسًا', () => {
  const { room, players } = makeRoom(3);
  const [from, to] = players;
  const asset = grant(room, to, freeAsset(room).id);

  const { deal } = createDeal(room, from, { toId: to.id, giveCash: 2000, receiveAssets: [asset.id] });
  const counter = counterDeal(room, to, deal.id, { giveAssets: [asset.id], receiveCash: 3500 });

  assert.ok(counter.ok);
  assert.equal(deal.status, 'countered');
  assert.equal(from.reserved, 0, 'حجز العرض الأصلي أُفرج عنه');
  assert.equal(counter.deal.fromId, to.id);
  assert.equal(counter.deal.toId, from.id);
});

test('صفقة: إغلاق السوق يلغي كل العروض غير المنفذة', () => {
  const { room, players } = makeRoom(3);
  createDeal(room, players[0], { toId: players[1].id, giveCash: 1500, receiveCash: 0 });
  createDeal(room, players[1], { toId: players[2].id, giveCash: 900, receiveCash: 0 });

  cancelAllPending(room);

  assert.equal(room.dealList().filter((d) => d.status === 'pending').length, 0);
  assert.equal(players[0].reserved, 0);
  assert.equal(players[1].reserved, 0);
});

// ————————————————————————— الاقتصاد —————————————————————————

test('اقتصاد: صافي الثروة = سيولة + أصول - دين', () => {
  const { room, players } = makeRoom(3);
  const player = players[0];
  const asset = grant(room, player, freeAsset(room).id);
  player.debt = 1500;

  assert.equal(netWorth(player, room), 10000 + asset.currentValue - 1500);
});

test('اقتصاد: القرض لا يرفع صافي الثروة', () => {
  const { room, players } = makeRoom(3);
  const player = players[0];
  const before = netWorth(player, room);

  player.cash += 5000; // قرض
  player.debt += 5000;

  assert.equal(netWorth(player, room), before, 'السيولة ارتفعت لكن الثروة لم تتغير');
});

test('اقتصاد: البيع الوهمي بين لاعبين لا يحدد قيمة السوق', () => {
  const { room, players } = makeRoom(3);
  const [seller, buyer] = players;
  const asset = grant(room, seller, freeAsset(room).id);
  const valueBefore = asset.currentValue;

  const { deal } = createDeal(room, seller, { toId: buyer.id, giveAssets: [asset.id], receiveCash: 9500 });
  assert.ok(acceptDeal(room, buyer, deal.id).ok);

  assert.equal(asset.currentValue, valueBefore, 'قيمة الأصل لم تتغير بسبب صفقة بين لاعبين');
});

test('اقتصاد: لا يوجد نمو لا نهائي حتى مع انحياز إيجابي مستمر', () => {
  const { room } = makeRoom(3);
  for (let i = 0; i < 300; i++) {
    for (const key of Object.keys(room.sectors)) room.roundBias[key] = 0.08;
    settleSectors(room);
    updateAssetValues(room);
  }
  for (const sector of Object.values(room.sectors)) {
    assert.ok(sector.index <= 2.0, `مؤشر ${sector.key} داخل الحد الأعلى`);
  }
  for (const asset of room.assets) {
    assert.ok(asset.currentValue < asset.baseValue * 4, 'قيمة الأصل لم تنفلت');
  }
});

// ————————————————————————— الاتصال والحجم —————————————————————————

test('Reconnect: حالة اللاعب محفوظة بعد الانقطاع', () => {
  const { room, players } = makeRoom(3);
  const player = players[0];
  const asset = grant(room, player, freeAsset(room).id);
  player.cash = 6400;

  player.connected = false; // انقطاع
  const snapshot = room.snapshotFor(player.id);

  assert.equal(snapshot.me.cash, 6400);
  assert.equal(snapshot.me.assets.length, 1);
  assert.equal(snapshot.me.assets[0].id, asset.id);
  assert.equal(snapshot.room.code, 'TEST');
});

test('16 لاعبًا: الغرفة تعمل والمزادات تُنشأ ولا يوجد انتظار أدوار', () => {
  const { room, players } = makeRoom(16);
  assert.equal(players.length, 16);
  assert.equal(room.auctions.length, 6, 'ستة مزادات متزامنة');

  // الجميع يستطيع التصرف في نفس اللحظة على مزادات مختلفة
  const results = players.slice(0, 6).map((player, i) => placeBid(room, player, room.auctions[i].id, room.auctions[i].startingBid));
  assert.ok(results.every((r) => r.ok), 'كل اللاعبين زايدوا بالتوازي');

  const snapshot = room.snapshotFor(players[0].id);
  assert.equal(snapshot.players.length, 16);
});

test('الغرفة ترفض البدء بأقل من 3 لاعبين', () => {
  const room = new Room('MINI');
  const host = room.addPlayer('أحد').player;
  room.addPlayer('اثنان');
  assert.match(room.start(host.id, {}).error, /لاعبين/);
});

// ————————————————————————— المعلومات —————————————————————————

test('معلومات: لا تُرسل درجة الصدق للعميل أبدًا', () => {
  const { room, players } = makeRoom(3);
  players[0].intel.push({
    id: 'i1',
    type: 'rumor',
    typeLabel: 'إشاعة',
    source: 'متداولون',
    text: 'اختبار',
    sectorName: 'التقنية',
    direction: 'up',
    round: 1,
    canShare: true,
    sharedBy: null,
    truthful: true,
    truthLevel: 0.45,
    expiresRound: 3,
    strength: 1,
  });

  const card = room.snapshotFor(players[0].id).me.intel[0];
  assert.equal(card.truthful, undefined);
  assert.equal(card.truthLevel, undefined);
  assert.equal(card.text, 'اختبار');
});

test('دورة كاملة: من الجولة الأولى حتى النتائج دون أخطاء', () => {
  const room = new Room('FLOW');
  const players = [1, 2, 3, 4].map((i) => room.addPlayer(`لاعب${i}`).player);
  room.start(players[0].id, { rounds: 4 });

  for (let round = 1; round <= 4; round++) {
    assert.equal(room.phase, 'pulse');
    room.beginOpen();

    // نشاط: مزايدة من لاعبين مختلفين
    room.auctions.forEach((auction, i) => {
      placeBid(room, players[i % players.length], auction.id, auction.startingBid);
    });

    room.beginSettle();
    assert.ok(room.lastRound, 'ملخص الجولة موجود');

    if (round < 4) room.beginPulse();
  }

  room.beginFinal();
  room.finish();

  assert.equal(room.phase, 'results');
  assert.ok(room.results.king, 'يوجد ملك السوق');
  assert.equal(room.results.standings.length, 4);
  assert.ok(room.results.standings[0].score >= room.results.standings[3].score, 'الترتيب صحيح');
});

// ————————————————————————————————————————————
// جلسة التفاوض · السر الواحد · الميداليات
// ————————————————————————————————————————————

test('جلسة التفاوض: تأتي بين الجولات وتسمح بالصفقات دون مزادات', () => {
  const { room, players } = makeRoom(3);
  room.beginSettle();
  room.phaseEndsAt = Date.now() - 1;
  room.tick();

  assert.equal(room.phase, 'talk', 'بعد التسوية تأتي جلسة التفاوض لا الجولة مباشرة');
  assert.ok(room.phaseEndsAt - Date.now() > 50000, 'الجلسة قرابة دقيقة');
  assert.equal(room.auctions.filter((a) => a.status === 'live').length, 0, 'لا مزادات أثناء النقاش');

  // الصفقات مفتوحة، والبيع للسوق مغلق
  const [a, b] = players;
  const created = createDeal(room, a, { toId: b.id, giveCash: 500, receiveCash: 0, giveAssets: [], receiveAssets: [] });
  assert.ok(created.ok, 'الصفقة مسموحة في جلسة التفاوض');
  assert.ok(created.deal.expiresAt - Date.now() > 40000, 'مهلة أطول للمساومة');
  assert.ok(room.sellToMarket(a, room.assets[0].id).error, 'البيع للسوق يبقى مغلقًا');
});

test('جلسة التفاوض: تنتهي مبكرًا حين يجهز كل المتصلين', () => {
  const { room, players } = makeRoom(3);
  room.beginTalk();
  const roundBefore = room.round;

  for (const player of players.slice(0, 2)) room.handleAction(player, 'ready');
  room.tick();
  assert.equal(room.phase, 'talk', 'لا تنتهي والبعض غير جاهز');

  room.handleAction(players[2], 'ready');
  room.tick();
  assert.equal(room.phase, 'pulse', 'جاهزية الجميع تبدأ الجولة فورًا');
  assert.equal(room.round, roundBefore + 1);
  assert.ok(room.playerList().every((p) => !p.ready), 'الجاهزية تُصفَّر للجولة الجديدة');
});

test('جلسة التفاوض: عروضها لا تعبر إلى الجولة الجديدة', () => {
  const { room, players } = makeRoom(3);
  const [a, b] = players;
  room.beginTalk();
  createDeal(room, a, { toId: b.id, giveCash: 700, receiveCash: 0, giveAssets: [], receiveAssets: [] });
  assert.equal(a.reserved, 700, 'المال محجوز أثناء العرض');

  room.beginPulse();
  assert.equal(room.dealList().filter((d) => d.status === 'pending').length, 0);
  assert.equal(a.reserved, 0, 'الحجز أُفرج عنه مع بداية الجولة');
});

test('معلومات: سر واحد فقط في الجولة', () => {
  const { room } = makeRoom(4);
  assert.equal(room.scheduledIntel.length, 1, 'موعد توزيع واحد لا أكثر');

  room.scheduledIntel[0].at = Date.now() - 1;
  room.tick();
  const holders = room.playerList().filter((p) => p.intel.length);
  assert.ok(holders.length >= 1 && holders.length <= 2, 'السر يصل لواحد أو اثنين لا للجميع');
  assert.ok(holders.every((p) => p.intel.length === 1), 'لا أحد يستلم سرين في جولة واحدة');

  room.tick();
  assert.equal(
    room.playerList().reduce((t, p) => t + p.intel.length, 0),
    holders.length,
    'لا توزيع ثانٍ في نفس الجولة',
  );
});

test('النتائج: ميداليات كثيرة ولا أحد يخرج بلا لقب', () => {
  const room = new Room('AWRD');
  const players = [1, 2, 3, 4, 5].map((i) => room.addPlayer(`لاعب${i}`).player);
  room.start(players[0].id, { rounds: 4 });
  room.beginOpen();

  room.auctions.forEach((auction, i) => {
    placeBid(room, players[i % players.length], auction.id, auction.startingBid);
  });
  room.beginSettle();
  room.finish();

  const { awards } = room.results;
  assert.ok(awards.length >= 8, `عدد الميداليات ${awards.length} — المفروض أكثر من ثمانية`);
  assert.ok(awards.every((a) => a.icon && a.title && a.name && a.detail), 'كل ميدالية لها أيقونة ولقب واسم وتفصيل');

  const winners = new Set(awards.map((a) => a.name));
  for (const player of players) {
    assert.ok(winners.has(player.name), `${player.name} خرج بلا أي لقب`);
  }
});
