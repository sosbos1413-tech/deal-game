// الغرفة — آلة الحالة والسيرفر هو مصدر الحقيقة (الأقسام 5، 48)
import {
  minNextBid,
  placeBid,
  resolveDueAuctions,
  spawnAuctions,
} from './auctions.mjs';
import { SECTOR_BY_KEY, TRAIT_LABELS } from './content.mjs';
import {
  acceptDeal,
  cancelAllPending,
  counterDeal,
  createDeal,
  DEAL_PHASES,
  expireDueDeals,
  rejectDeal,
} from './deals.mjs';
import {
  distributeIntel,
  fireEvent,
  planRound,
  updateHeat,
} from './director.mjs';
import {
  assetIncome,
  createAssetInstances,
  createSectorStates,
  instantSellPrice,
  netWorth,
  publicWealth,
  updateAssetValues,
  settleSectors,
  valueRange,
} from './economy.mjs';
import { cleanName, round50, token, uid } from './util.mjs';

export const PULSE_MS = 10000; // نبض السوق 8–12 ثانية
export const SETTLE_MS = 6000; // إغلاق وتسوية 5–8 ثوانٍ
// جلسة التفاوض بين الجولات — الكلام هو اللعبة. قابلة للضبط لتقصير جلسات التجربة.
export const TALK_MS = Number(process.env.TALK_MS) || 60000;
export const FINAL_MS = 30000; // التصفية الأخيرة
export const STARTING_CASH = 10000;
export const MAX_PLAYERS = 16;
export const MIN_PLAYERS = 3;

/** مدة السوق المفتوح حسب عدد اللاعبين (القسم 5) */
export function openDuration(playerCount) {
  if (playerCount <= 6) return 60000;
  if (playerCount <= 12) return 75000;
  return 90000;
}

export function heatLabel(heat) {
  if (heat <= 25) return 'هادئ';
  if (heat <= 50) return 'نشط';
  if (heat <= 75) return 'متوتر';
  if (heat <= 90) return 'ساخن';
  return 'فوضى';
}

export class Room {
  constructor(code) {
    this.code = code;
    this.createdAt = Date.now();
    this.phase = 'lobby';
    this.round = 0;
    this.totalRounds = 8;
    this.phaseEndsAt = 0;
    this.openStartedAt = 0;
    this.openEndsAt = 0;

    this.players = new Map();
    this.order = [];
    this.hostId = null;

    this.assets = createAssetInstances();
    this.assetById = Object.fromEntries(this.assets.map((a) => [a.id, a]));
    this.sectors = createSectorStates();
    this.roundBias = {};
    this.heat = 10;

    this.auctions = [];
    this.deals = new Map();
    this.assetLocks = new Map();

    this.activeEvents = [];
    this.eventCooldown = {};
    this.lastEventSectors = [];
    this.scheduledEventAt = 0;
    this.eventFired = false;
    this.scheduledIntel = [];

    this.feed = [];
    this.roundStats = { bids: 0, deals: 0, offers: 0, sells: 0 };
    this.lastRound = null;
    this.results = null;

    this.dirty = true;
    this.lastActivityAt = Date.now();
  }

  // ————————————————————— اللاعبون —————————————————————

  playerList() {
    return this.order.map((id) => this.players.get(id)).filter(Boolean);
  }

  dealList() {
    return [...this.deals.values()];
  }

  addPlayer(rawName) {
    if (this.players.size >= MAX_PLAYERS) return { error: 'الغرفة ممتلئة (16 لاعبًا)' };
    if (this.phase !== 'lobby') return { error: 'المباراة بدأت بالفعل' };

    const player = {
      id: uid('p'),
      token: token(),
      name: cleanName(rawName),
      isHost: this.players.size === 0,
      connected: true,
      lastSeen: Date.now(),
      ready: false,
      cash: STARTING_CASH,
      reserved: 0,
      debt: 0,
      influence: 0,
      assets: [],
      intel: [],
      intelLog: [],
      pinnedIntelId: null,
      partners: new Set(),
      activity: 0,
      intelValue: 0,
      intelThisRound: 0,
      netWorth: STARTING_CASH,
      rank: 1,
      toasts: [],
      stats: {
        bids: 0,
        auctionsWon: 0,
        deals: 0,
        offersSent: 0,
        sells: 0,
        spent: 0,
        income: 0,
        biggestDeal: 0,
      },
    };

    this.players.set(player.id, player);
    this.order.push(player.id);
    if (player.isHost) this.hostId = player.id;
    this.pushFeed(`${player.name} دخل الغرفة`);
    this.touch();
    return { player };
  }

  removePlayer(playerId) {
    const player = this.players.get(playerId);
    if (!player) return;
    // أثناء المباراة لا يخرج اللاعب — تُحفظ حالته فقط (القسم 48)
    if (this.phase !== 'lobby') {
      player.connected = false;
      this.touch();
      return;
    }
    this.players.delete(playerId);
    this.order = this.order.filter((id) => id !== playerId);
    if (this.hostId === playerId) {
      this.hostId = this.order[0] || null;
      const next = this.players.get(this.hostId);
      if (next) next.isHost = true;
    }
    this.touch();
  }

  ensureHost() {
    const host = this.players.get(this.hostId);
    if (host && host.connected) return;
    const candidate = this.playerList().find((p) => p.connected);
    if (candidate && candidate.id !== this.hostId) {
      if (host) host.isHost = false;
      candidate.isHost = true;
      this.hostId = candidate.id;
      this.touch();
    }
  }

  pushFeed(text) {
    this.feed.push({ id: uid('f'), text, at: Date.now(), round: this.round });
    if (this.feed.length > 40) this.feed.shift();
    this.touch();
  }

  notify(playerId, msg) {
    const player = this.players.get(playerId);
    if (!player) return;
    player.toasts.push({ id: uid('t'), ...msg });
    if (player.toasts.length > 6) player.toasts.shift();
    this.touch();
  }

  broadcastToast(msg) {
    for (const player of this.players.values()) this.notify(player.id, msg);
  }

  touch() {
    this.dirty = true;
    this.lastActivityAt = Date.now();
  }

  // ————————————————————— دورة المباراة —————————————————————

  start(playerId, options = {}) {
    if (playerId !== this.hostId) return { error: 'المضيف فقط يبدأ المباراة' };
    if (this.phase !== 'lobby') return { error: 'المباراة بدأت' };
    if (this.players.size < MIN_PLAYERS) return { error: `تحتاج ${MIN_PLAYERS} لاعبين على الأقل` };

    const rounds = Number(options.rounds);
    this.totalRounds = [4, 6, 8].includes(rounds) ? rounds : 8;
    this.round = 0;
    this.beginPulse();
    return { ok: true };
  }

  beginPulse() {
    const now = Date.now();
    this.round += 1;
    this.phase = 'pulse';
    this.phaseEndsAt = now + PULSE_MS;

    this.roundStats = { bids: 0, deals: 0, offers: 0, sells: 0 };
    this.auctions = [];
    this.activeEvents = [];
    cancelAllPending(this); // عروض جلسة التفاوض لا تعبر إلى الجولة الجديدة

    for (const player of this.players.values()) {
      player.ready = false;
      player.intelThisRound = 0;
      player.intel = player.intel.filter((card) => card.expiresRound >= this.round);
    }

    // نافذة السوق تُحسب مسبقًا حتى تُجدول الأحداث والمعلومات بدقة
    this.openStartedAt = this.phaseEndsAt;
    this.openEndsAt = this.openStartedAt + openDuration(this.players.size);

    this.auctions = spawnAuctions(this);
    planRound(this);

    this.pushFeed(`— الجولة ${this.round} —`);
    this.touch();
  }

  beginOpen() {
    this.phase = 'open';
    this.phaseEndsAt = this.openEndsAt;
    this.broadcastToast({ kind: 'phase', text: 'السوق مفتوح — تصرّف' });
    this.touch();
  }

  beginSettle() {
    this.phase = 'settle';
    this.phaseEndsAt = Date.now() + SETTLE_MS;

    resolveDueAuctions(this, Date.now(), true);
    cancelAllPending(this);

    updateHeat(this);

    const before = new Map();
    for (const player of this.players.values()) before.set(player.id, player.netWorth);

    settleSectors(this);
    updateAssetValues(this);

    // العوائد الدورية (القسم 17)
    for (const player of this.players.values()) {
      let income = 0;
      for (const assetId of player.assets) {
        const asset = this.assetById[assetId];
        if (asset) income += assetIncome(asset);
      }
      if (income > 0) {
        player.cash += income;
        player.stats.income += income;
        this.notify(player.id, { kind: 'income', text: `عوائد أصولك +${income.toLocaleString('en-US')}` });
      }
    }

    this.recomputeWealth();

    this.lastRound = {
      round: this.round,
      sectors: Object.values(this.sectors)
        .map((s) => ({
          key: s.key,
          name: SECTOR_BY_KEY[s.key].short,
          changePct: Math.round(s.lastChange * 1000) / 10,
        }))
        .sort((a, b) => Math.abs(b.changePct) - Math.abs(a.changePct))
        .slice(0, 4),
      deltas: this.playerList().map((p) => ({
        id: p.id,
        name: p.name,
        delta: p.netWorth - (before.get(p.id) ?? p.netWorth),
      })),
    };

    this.touch();
  }

  /**
   * جلسة التفاوض بين الجولات (دقيقة): لا مزادات ولا عداد ضاغط —
   * وقت مخصص لرفع الرأس من الجوال والمساومة وجهًا لوجه.
   * تنتهي مبكرًا إذا ضغط كل المتصلين «جاهز».
   */
  beginTalk() {
    this.phase = 'talk';
    this.phaseEndsAt = Date.now() + TALK_MS;
    for (const player of this.players.values()) player.ready = false;
    this.pushFeed('جلسة التفاوض — تكلموا وتساوموا');
    this.broadcastToast({ kind: 'talk', text: 'جلسة التفاوض — تكلموا وتساوموا' });
    this.touch();
  }

  /** عدد الجاهزين مقابل عدد المتصلين (لتخطي جلسة التفاوض مبكرًا) */
  readyTally() {
    const live = this.playerList().filter((p) => p.connected);
    return { ready: live.filter((p) => p.ready).length, total: live.length };
  }

  beginFinal() {
    this.phase = 'final';
    this.phaseEndsAt = Date.now() + FINAL_MS;
    this.auctions = [];
    this.pushFeed('التصفية الأخيرة — آخر فرصة للبيع والصفقات');
    this.broadcastToast({ kind: 'phase', text: 'التصفية الأخيرة' });
    this.touch();
  }

  recomputeWealth() {
    const list = this.playerList();
    for (const player of list) player.netWorth = netWorth(player, this);
    const sorted = [...list].sort((a, b) => b.netWorth - a.netWorth);
    sorted.forEach((player, i) => {
      player.rank = i + 1;
    });
  }

  finish() {
    cancelAllPending(this);
    this.recomputeWealth();
    this.phase = 'results';
    this.phaseEndsAt = 0;
    this.results = this.buildResults();
    this.touch();
  }

  buildResults() {
    const list = this.playerList();
    const byWealth = [...list].sort((a, b) => b.netWorth - a.netWorth);

    const bestInvestment = { name: null, asset: null, gain: -Infinity };
    const worstInvestment = { name: null, asset: null, gain: Infinity };
    for (const player of list) {
      for (const assetId of player.assets) {
        const asset = this.assetById[assetId];
        if (!asset || asset.lastPrice == null) continue;
        const gain = asset.currentValue - asset.lastPrice;
        if (gain > bestInvestment.gain) Object.assign(bestInvestment, { name: player.name, asset: asset.name, gain });
        if (gain < worstInvestment.gain) Object.assign(worstInvestment, { name: player.name, asset: asset.name, gain });
      }
    }

    const num = (v) => Math.round(v).toLocaleString('en-US');

    /**
     * الميداليات تُوزَّع لا تُكدَّس: إذا كان المتصدر أخذ ميداليتين وخلفه مرشح
     * يستحق فعلًا، تذهب الميدالية للثاني. كل لاعب يخرج ومعه شيء.
     */
    const given = new Map();
    const awards = [];
    const medal = (icon, title, metric, describe, { min = 1 } = {}) => {
      const ranked = [...list]
        .map((p) => ({ p, v: metric(p) }))
        .filter((e) => Number.isFinite(e.v) && e.v >= min)
        .sort((a, b) => b.v - a.v);
      if (!ranked.length) return;
      const leader = ranked[0];
      const spread = ranked.find((e) => (given.get(e.p.id) || 0) < 2) || leader;
      const winner = (given.get(leader.p.id) || 0) >= 2 ? spread : leader;
      given.set(winner.p.id, (given.get(winner.p.id) || 0) + 1);
      awards.push({ icon, title, name: winner.p.name, detail: describe(winner.v, winner.p) });
    };

    medal('💰', 'أغنى لاعب', (p) => p.netWorth, (v) => num(v), { min: -Infinity });
    medal('🤝', 'ملك الصفقات', (p) => p.stats.deals, (v) => `${v} صفقة`);
    medal('🔨', 'صائد المزادات', (p) => p.stats.auctionsWon, (v) => `${v} مزاد`);
    medal('🎯', 'أضخم صفقة', (p) => p.stats.biggestDeal, (v) => num(v));
    medal('🏛️', 'أكبر إمبراطورية', (p) => p.assets.length, (v) => `${v} أصل`);
    medal('🗣️', 'المفاوض العنيد', (p) => p.stats.offersSent, (v) => `${v} عرضًا مُرسلًا`);
    medal('⚡', 'التاجر السريع', (p) => p.stats.sells, (v) => `${v} بيعة فورية`);
    medal('🔥', 'الأكثر نشاطًا', (p) => p.stats.bids, (v) => `${v} مزايدة`);
    medal('🕵️', 'سيد المعلومات', (p) => p.intelLog.length, (v) => `${v} سر وصله`);
    medal('🌾', 'صاحب الدخل الثابت', (p) => p.stats.income, (v) => `عوائد ${num(v)}`);
    medal('💸', 'الأكثر إنفاقًا', (p) => p.stats.spent, (v) => num(v));
    medal('🏦', 'صاحب الخزنة', (p) => p.cash, (v) => `سيولة ${num(v)}`, { min: 1 });

    if (bestInvestment.name && bestInvestment.gain > 0) {
      awards.push({
        icon: '📈',
        title: 'أفضل استثمار',
        name: bestInvestment.name,
        detail: `${bestInvestment.asset} +${num(bestInvestment.gain)}`,
      });
    }
    if (worstInvestment.name && worstInvestment.gain < 0) {
      awards.push({
        icon: '📉',
        title: 'أوجع خسارة',
        name: worstInvestment.name,
        detail: `${worstInvestment.asset} ${num(worstInvestment.gain)}`,
      });
    }

    // من خرج بلا ميدالية يأخذ لقبًا يليق به — لا أحد يخرج صفر اليدين
    const CONSOLATION = [
      { icon: '🪑', title: 'الصامت المخيف', detail: 'راقب أكثر مما تكلم' },
      { icon: '🧊', title: 'أعصاب باردة', detail: 'لم يتورط في فقاعة' },
      { icon: '🎭', title: 'الوجه الغامض', detail: 'لا أحد فهم خطته' },
      { icon: '🧭', title: 'اللاعب النظيف', detail: 'لعب بلا مبالغة' },
    ];
    let spare = 0;
    for (const player of byWealth) {
      if (given.has(player.id)) continue;
      const c = CONSOLATION[spare++ % CONSOLATION.length];
      awards.push({ icon: c.icon, title: c.title, name: player.name, detail: c.detail });
    }

    // كشف بعض الأسرار (القسم 42)
    const secrets = list
      .map((player) => {
        const strongest = [...player.intelLog].sort((a, b) => b.strength - a.strength)[0];
        if (!strongest) return null;
        return {
          name: player.name,
          text: strongest.text,
          typeLabel: strongest.typeLabel,
          wasTrue: !!strongest.truthful,
        };
      })
      .filter(Boolean)
      .slice(0, 6);

    return {
      awards,
      secrets,
      standings: byWealth.map((player) => ({
        id: player.id,
        name: player.name,
        score: player.netWorth,
        netWorth: player.netWorth,
        deals: player.stats.deals,
        auctionsWon: player.stats.auctionsWon,
        biggestDeal: player.stats.biggestDeal,
        assets: player.assets.length,
      })),
      king: byWealth[0] ? { name: byWealth[0].name, score: byWealth[0].netWorth } : null,
    };
  }

  /** تُستدعى كل 200ms من الخادم */
  tick(now = Date.now()) {
    if (this.phase === 'lobby') {
      // مهلة سماح قبل إخراج المنقطع — انقطاع لحظي لا يعني خروجًا
      for (const player of this.playerList()) {
        if (!player.connected && now - player.lastSeen > 45000) this.removePlayer(player.id);
      }
      this.ensureHost();
      return;
    }
    if (this.phase === 'results') {
      this.ensureHost();
      return;
    }

    if (this.phase === 'talk' || this.phase === 'final') {
      if (expireDueDeals(this, now)) this.touch();
    }

    if (this.phase === 'talk') {
      const tally = this.readyTally();
      if (tally.total > 0 && tally.ready >= tally.total) {
        this.beginPulse();
        return;
      }
    }

    if (this.phase === 'open') {
      if (resolveDueAuctions(this, now).length) this.touch();
      if (expireDueDeals(this, now)) this.touch();

      if (!this.eventFired && now >= this.scheduledEventAt) {
        this.eventFired = true;
        const record = fireEvent(this);
        if (record) {
          this.broadcastToast({ kind: 'event', text: record.title, strength: record.strength });
        }
      }

      for (const slot of this.scheduledIntel) {
        if (!slot.done && now >= slot.at) {
          slot.done = true;
          const result = distributeIntel(this);
          if (result) {
            for (const playerId of result.targets) {
              const player = this.players.get(playerId);
              if (player) player.intelLog.push(result.card);
            }
          }
        }
      }
    }

    if (now < this.phaseEndsAt) return;

    // انتقال المرحلة
    if (this.phase === 'pulse') this.beginOpen();
    else if (this.phase === 'open') this.beginSettle();
    else if (this.phase === 'settle') {
      if (this.round >= this.totalRounds) this.beginFinal();
      else this.beginTalk();
    } else if (this.phase === 'talk') this.beginPulse();
    else if (this.phase === 'final') this.finish();
  }

  // ————————————————————— أفعال اللاعبين —————————————————————

  handleAction(player, type, payload = {}) {
    player.lastSeen = Date.now();
    const result = this.runAction(player, type, payload);
    if (result && !result.error) this.touch();
    return result;
  }

  runAction(player, type, payload) {
    switch (type) {
      case 'ready':
        player.ready = !player.ready;
        return { ok: true };

      case 'rename':
        if (this.phase !== 'lobby') return { error: 'لا يمكن التغيير الآن' };
        player.name = cleanName(payload.name);
        return { ok: true };

      case 'start':
        return this.start(player.id, payload);

      case 'bid': {
        const result = placeBid(this, player, payload.auctionId, payload.amount);
        if (result.error) return result;
        return { ok: true };
      }

      case 'sellNow':
        return this.sellToMarket(player, payload.assetId);

      case 'dealCreate': {
        const result = createDeal(this, player, payload);
        if (result.error) return result;
        this.notify(result.deal.toId, { kind: 'deal', text: `عرض جديد من ${player.name}` });
        return { ok: true, dealId: result.deal.id };
      }

      case 'dealAccept': {
        const result = acceptDeal(this, player, payload.dealId);
        if (result.error) return result;
        this.notify(result.deal.fromId, { kind: 'dealOk', text: `${player.name} قبل عرضك` });
        this.notify(player.id, { kind: 'dealOk', text: 'تمت الصفقة' });
        return { ok: true };
      }

      case 'dealReject': {
        const result = rejectDeal(this, player, payload.dealId);
        if (result.error) return result;
        const other = result.deal.fromId === player.id ? result.deal.toId : result.deal.fromId;
        this.notify(other, { kind: 'dealNo', text: `${player.name} رفض العرض` });
        return { ok: true };
      }

      case 'dealCounter': {
        const result = counterDeal(this, player, payload.dealId, payload);
        if (result.error) return result;
        this.notify(result.deal.toId, { kind: 'deal', text: `عرض مضاد من ${player.name}` });
        return { ok: true };
      }

      case 'nudge': {
        const target = this.players.get(payload.toId);
        if (!target) return { error: 'اللاعب غير موجود' };
        this.notify(target.id, { kind: 'nudge', text: `${player.name} يريد التفاوض معك` });
        return { ok: true };
      }

      case 'shareIntel':
        return this.shareIntel(player, payload.intelId, payload.toId);

      case 'pinIntel':
        player.pinnedIntelId = player.pinnedIntelId === payload.intelId ? null : payload.intelId;
        return { ok: true };

      default:
        return { error: 'أمر غير معروف' };
    }
  }

  /** بيع فوري للسوق بخصم حسب السيولة (القسم 16) */
  sellToMarket(player, assetId) {
    if (this.phase !== 'open' && this.phase !== 'final') return { error: 'السوق مغلق' };
    const asset = this.assetById[assetId];
    if (!asset || asset.ownerId !== player.id) return { error: 'ليس من أصولك' };
    if (this.assetLocks.has(assetId)) return { error: 'الأصل مرتبط بعرض معلّق' };

    const price = instantSellPrice(asset);
    player.cash += price;
    player.assets = player.assets.filter((id) => id !== assetId);
    player.stats.sells += 1;
    player.activity += 1;

    asset.ownerId = null;
    asset.status = 'pool';
    asset.startingBid = round50(asset.currentValue * 0.55);

    // ضغط بيع على القطاع (القسم 15)
    this.sectors[asset.sector].demand -= 1.5;
    this.roundStats.sells += 1;

    this.pushFeed(`${player.name} باع ${asset.name} للسوق`);
    this.notify(player.id, { kind: 'sold', text: `بعت ${asset.name} بـ ${price.toLocaleString('en-US')}` });
    return { ok: true };
  }

  /** مشاركة البطاقة الأصلية كما وصلت (القسم 20) */
  shareIntel(player, intelId, toId) {
    const card = player.intel.find((c) => c.id === intelId);
    if (!card) return { error: 'المعلومة غير موجودة' };
    if (!card.canShare) return { error: 'هذه المعلومة سرية — قلها شفهيًا' };
    const target = this.players.get(toId);
    if (!target || target.id === player.id) return { error: 'اللاعب غير موجود' };
    if (target.intel.some((c) => c.text === card.text && c.sharedBy === player.name)) {
      return { error: 'شاركتها معه بالفعل' };
    }

    target.intel.push({ ...card, id: uid('intel'), sharedBy: player.name, ownerId: target.id });
    this.notify(target.id, { kind: 'intel', text: `${player.name} شارك معك معلومة` });
    return { ok: true };
  }

  // ————————————————————— اللقطة الشخصية —————————————————————

  publicIntel(card) {
    return {
      id: card.id,
      typeLabel: card.typeLabel,
      source: card.source,
      text: card.text,
      sectorName: card.sectorName,
      direction: card.direction,
      round: card.round,
      canShare: card.canShare,
      sharedBy: card.sharedBy,
      // truthLevel/truthful لا تُرسل أبدًا
    };
  }

  assetView(asset, { owned = false } = {}) {
    const range = valueRange(asset);
    return {
      id: asset.id,
      name: asset.name,
      sectorKey: asset.sector,
      sectorName: SECTOR_BY_KEY[asset.sector].name,
      low: range.low,
      high: range.high,
      risk: asset.risk,
      liquidity: asset.liquidity,
      growth: asset.growth,
      income: asset.income,
      traits: asset.traits.map((t) => TRAIT_LABELS[t] || t),
      paid: owned ? asset.lastPrice : null,
      sellPrice: owned ? instantSellPrice(asset) : null,
      locked: owned ? this.assetLocks.has(asset.id) : false,
    };
  }

  auctionView(asset, auction, playerId) {
    return {
      id: auction.id,
      assetId: asset.id,
      name: asset.name,
      sectorKey: asset.sector,
      sectorName: SECTOR_BY_KEY[asset.sector].name,
      startingBid: auction.startingBid,
      currentBid: auction.currentBid,
      minNext: minNextBid(auction),
      endAt: auction.endAt,
      bidCount: auction.bidCount,
      bidders: auction.bidders.size,
      iAmHighest: auction.highestBidderId === playerId,
      iBid: auction.bidders.has(playerId),
      status: auction.status,
      low: valueRange(asset).low,
      high: valueRange(asset).high,
      risk: asset.risk,
      liquidity: asset.liquidity,
      growth: asset.growth,
      income: asset.income,
      traits: asset.traits.map((t) => TRAIT_LABELS[t] || t),
    };
  }

  dealView(deal) {
    const from = this.players.get(deal.fromId);
    const to = this.players.get(deal.toId);
    const names = (ids) => ids.map((id) => this.assetById[id]?.name).filter(Boolean);
    return {
      id: deal.id,
      fromId: deal.fromId,
      toId: deal.toId,
      fromName: from?.name || '—',
      toName: to?.name || '—',
      giveCash: deal.giveCash,
      receiveCash: deal.receiveCash,
      giveAssets: names(deal.giveAssets),
      receiveAssets: names(deal.receiveAssets),
      giveAssetIds: deal.giveAssets,
      receiveAssetIds: deal.receiveAssets,
      status: deal.status,
      expiresAt: deal.expiresAt,
    };
  }

  snapshotFor(playerId) {
    const player = this.players.get(playerId);
    if (!player) return null;
    const now = Date.now();

    const auctions = this.auctions
      .filter((a) => a.status === 'live')
      .map((auction) => this.auctionView(this.assetById[auction.assetId], auction, playerId))
      .sort((a, b) => a.endAt - b.endAt);

    const pending = this.dealList().filter((d) => d.status === 'pending');

    return {
      type: 'state',
      serverNow: now,
      room: {
        code: this.code,
        phase: this.phase,
        round: this.round,
        totalRounds: this.totalRounds,
        phaseEndsAt: this.phaseEndsAt,
        heat: this.heat,
        heatLabel: heatLabel(this.heat),
        minPlayers: MIN_PLAYERS,
        canDeal: DEAL_PHASES.has(this.phase),
        ready: this.phase === 'talk' ? this.readyTally() : null,
      },
      me: {
        id: player.id,
        name: player.name,
        isHost: player.id === this.hostId,
        ready: player.ready,
        cash: player.cash,
        reserved: player.reserved,
        available: player.cash - player.reserved,
        debt: player.debt,
        influence: player.influence,
        netWorth: player.netWorth,
        rank: player.rank,
        assets: player.assets
          .map((id) => this.assetById[id])
          .filter(Boolean)
          .map((asset) => this.assetView(asset, { owned: true })),
        intel: player.intel.map((card) => this.publicIntel(card)),
        pinnedIntelId: player.pinnedIntelId,
        stats: player.stats,
      },
      players: this.playerList().map((other) => ({
        id: other.id,
        name: other.name,
        isHost: other.id === this.hostId,
        ready: other.ready,
        connected: other.connected,
        isMe: other.id === player.id,
        rank: other.rank,
        wealth: publicWealth(other.netWorth),
        assetCount: other.assets.length,
        // الملكية معلومة عامة (لازمة للتفاوض) — أما السيولة الدقيقة فتبقى سرية
        assets: other.assets
          .map((id) => this.assetById[id])
          .filter(Boolean)
          .map((asset) => ({
            id: asset.id,
            name: asset.name,
            sectorName: SECTOR_BY_KEY[asset.sector].name,
          })),
      })),
      sectors: Object.values(this.sectors)
        .map((s) => ({
          key: s.key,
          name: SECTOR_BY_KEY[s.key].short,
          changePct: Math.round(s.lastChange * 1000) / 10,
        })),
      auctions,
      deals: {
        incoming: pending.filter((d) => d.toId === playerId).map((d) => this.dealView(d)),
        outgoing: pending.filter((d) => d.fromId === playerId).map((d) => this.dealView(d)),
      },
      events: this.activeEvents.slice(-2),
      feed: this.feed.slice(-8),
      lastRound: this.lastRound,
      results: this.results,
      toasts: player.toasts.splice(0),
    };
  }
}
