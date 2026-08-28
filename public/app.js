/* «صفقة» — عميل الجوال. كل المنطق الاقتصادي على السيرفر؛ هذا عرض وإدخال فقط. */
(() => {
  'use strict';

  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => [...document.querySelectorAll(sel)];

  const STORE_TOKEN = 'safqa.token';
  const STORE_NAME = 'safqa.name';

  let state = null;
  let token = localStorage.getItem(STORE_TOKEN) || null;
  let clockOffset = 0;
  let activeTab = 'market';
  let source = null;
  let gotMessage = false;
  let draft = null;
  let lastEventId = null;
  let renderKeys = {};
  let linkTimer = null;
  let lastSignalAt = Date.now();
  let pendingRounds = 8;

  const now = () => Date.now() + clockOffset;
  const fmt = (n) => Math.round(n || 0).toLocaleString('en-US');
  const stars = (n) => '★'.repeat(n) + '☆'.repeat(Math.max(0, 5 - n));
  const esc = (s) =>
    String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function clock(ms) {
    const total = Math.max(0, Math.ceil(ms / 1000));
    const m = Math.floor(total / 60);
    const s = total % 60;
    return m > 0 ? `${m}:${String(s).padStart(2, '0')}` : String(s);
  }

  // ————————————————————— الشبكة —————————————————————

  async function api(path, body) {
    const res = await fetch(path, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'حدث خطأ');
    return data;
  }

  async function act(type, payload = {}) {
    if (!token) return;
    try {
      await api('/api/action', { token, type, payload });
    } catch (err) {
      toast(err.message, 'warn');
    }
  }

  function connect() {
    if (source) source.close();
    gotMessage = false;
    source = new EventSource(`/api/stream?token=${encodeURIComponent(token)}`);

    source.onopen = () => setLinkState(true);

    source.onmessage = (ev) => {
      setLinkState(true);
      try {
        const msg = JSON.parse(ev.data);
        if (msg.type === 'ping') return; // نبضة حياة فقط
        gotMessage = true;
        onState(msg);
      } catch (err) {
        console.error('bad state', err);
      }
    };

    source.onerror = () => {
      // رد غير 200 (مثل 401 بعد إعادة تشغيل السيرفر) يُغلق الاتصال ولا يعيد المحاولة
      if (source.readyState === EventSource.CLOSED) return dropSession();
      // CONNECTING = انقطاع مؤقت، المتصفح يعيد المحاولة تلقائيًا
      setLinkState(false);
    };
  }

  function dropSession() {
    if (source) source.close();
    localStorage.removeItem(STORE_TOKEN);
    token = null;
    state = null;
    renderKeys = {};
    setLinkState(true);
    showScreen('screen-home');
    $('#home-error').textContent = gotMessage
      ? 'انتهت جلسة الغرفة — أنشئ غرفة جديدة'
      : 'انتهت الجلسة السابقة';
    gotMessage = false;
  }

  /** مؤشر «إعادة الاتصال…» — يظهر فقط إذا استمر الانقطاع أكثر من ثانيتين */
  function setLinkState(online) {
    const banner = $('#link-lost');
    if (online) {
      lastSignalAt = Date.now();
      clearTimeout(linkTimer);
      linkTimer = null;
      banner.classList.add('hidden');
      return;
    }
    if (linkTimer) return;
    linkTimer = setTimeout(() => banner.classList.remove('hidden'), 2000);
  }

  /**
   * حارس الصمت: الجوال قد يفقد الشبكة دون أن يُطلق المتصفح أي خطأ، فتبقى الشاشة
   * تعرض عدادًا يتحرك بينما اللاعب مقطوع فعليًا. السيرفر ينبض كل 3 ثوانٍ،
   * فانقطاع النبض يعني أن الوصلة ماتت.
   */
  setInterval(() => {
    if (!token || !source) return;
    if (Date.now() - lastSignalAt > 7000) $('#link-lost').classList.remove('hidden');
  }, 1000);

  // ————————————————————— الشاشات —————————————————————

  function showScreen(id) {
    $$('.screen').forEach((el) => el.classList.toggle('active', el.id === id));
  }

  function toast(text, kind = 'info') {
    const el = document.createElement('div');
    el.className = `toast ${kind}`;
    el.textContent = text;
    $('#toasts').appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity .3s';
      setTimeout(() => el.remove(), 320);
    }, 2600);
  }

  const TOAST_KIND = {
    intel: 'info',
    deal: 'warn',
    dealOk: 'good',
    dealNo: 'warn',
    nudge: 'warn',
    event: 'warn',
    income: 'good',
    sold: 'good',
    phase: 'info',
  };

  // ————————————————————— استقبال الحالة —————————————————————

  function onState(next) {
    clockOffset = next.serverNow - Date.now();
    const prevPhase = state?.room?.phase;
    state = next;

    for (const t of next.toasts || []) toast(t.text, TOAST_KIND[t.kind] || 'info');

    if (next.room.phase === 'lobby') {
      showScreen('screen-lobby');
      renderLobby();
      return;
    }
    if (next.room.phase === 'results') {
      showScreen('screen-results');
      renderResults();
      return;
    }

    showScreen('screen-game');
    if (prevPhase !== next.room.phase) renderKeys = {};
    renderHud();
    renderSectors();
    renderEvent();
    renderTab();
    renderBadges();
  }

  // ————————————————————— اللوبي —————————————————————

  function renderLobby() {
    $('#lobby-code').textContent = state.room.code;
    const players = state.players;
    $('#lobby-count').textContent = `${players.length}/16`;
    $('#lobby-list').innerHTML = players
      .map(
        (p) => `<div class="player-chip ${p.ready ? 'ready' : ''}">
          <span class="dot ${p.connected ? 'on' : ''}"></span>
          <span class="pname">${esc(p.name)}${p.isMe ? ' (أنت)' : ''}</span>
          ${p.isHost ? '<span class="tag-host">مضيف</span>' : ''}
        </div>`,
      )
      .join('');

    const me = state.me;
    $('#btn-ready').textContent = me.ready ? 'جاهز ✓' : 'أنا جاهز';
    $('#btn-ready').classList.toggle('primary', me.ready);
    $('#host-controls').classList.toggle('hidden', !me.isHost);
    const startBtn = $('#btn-start');
    startBtn.classList.toggle('hidden', !me.isHost);
    const enough = players.length >= state.room.minPlayers;
    startBtn.disabled = !enough;
    startBtn.textContent = enough ? 'ابدأ المباراة' : `تحتاج ${state.room.minPlayers} لاعبين`;
  }

  // ————————————————————— HUD —————————————————————

  const PHASE_LABEL = {
    pulse: 'نبض السوق',
    open: 'السوق مفتوح — تصرّف',
    settle: 'إغلاق السوق والتسوية',
    final: 'التصفية الأخيرة',
  };

  function renderHud() {
    const { room, me } = state;
    $('#hud-round').textContent = room.round;
    $('#hud-total').textContent = `/${room.totalRounds}`;
    $('#hud-phase').textContent = PHASE_LABEL[room.phase] || '';
    $('#hud-cash').textContent = fmt(me.available);
    $('#hud-networth').textContent = fmt(me.netWorth);
    $('#heat-fill').style.width = `${room.heat}%`;
    $('#heat-label').textContent = room.heatLabel;
  }

  function renderSectors() {
    const key = state.sectors.map((s) => `${s.key}${s.changePct}`).join('|');
    if (renderKeys.sectors === key) return;
    renderKeys.sectors = key;
    $('#sector-strip').innerHTML = state.sectors
      .map((s) => {
        const cls = s.changePct > 0.15 ? 'up' : s.changePct < -0.15 ? 'down' : 'flat';
        const sign = s.changePct > 0 ? '+' : '';
        return `<div class="sector-pill"><span>${esc(s.name)}</span>
          <span class="val ${cls}">${sign}${s.changePct.toFixed(1)}%</span></div>`;
      })
      .join('');
  }

  function renderEvent() {
    const event = state.events?.[state.events.length - 1];
    const banner = $('#event-banner');
    if (!event) {
      banner.classList.add('hidden');
      return;
    }
    if (event.id !== lastEventId) {
      lastEventId = event.id;
      banner.innerHTML = `<div class="et">${esc(event.title)}</div><div class="ex">${esc(event.text)}</div>`;
      banner.classList.remove('hidden');
      if (event.strength === 'turning') toast(`نقطة تحول: ${event.title}`, 'warn');
    }
  }

  function renderBadges() {
    const incoming = state.deals.incoming.length;
    const badge = $('#badge-deal');
    badge.textContent = incoming;
    badge.classList.toggle('hidden', incoming === 0);

    const intelCount = state.me.intel.length;
    const ib = $('#badge-intel');
    ib.textContent = intelCount;
    ib.classList.toggle('hidden', intelCount === 0);
  }

  // ————————————————————— التبويبات —————————————————————

  function renderTab() {
    if (activeTab === 'market') renderMarket();
    else if (activeTab === 'deal') renderDeal();
    else if (activeTab === 'assets') renderAssets();
    else if (activeTab === 'intel') renderIntel();
    else renderMe();
  }

  function paint(key, html) {
    if (renderKeys.tab === key) return;
    renderKeys.tab = key;
    $('#tab-content').innerHTML = html;
  }

  function assetMeta(a) {
    return `<div class="stars">مخاطرة ${stars(a.risk)} · سيولة ${stars(a.liquidity)}</div>
      <div class="stars">نمو ${stars(a.growth)} · دخل ${stars(a.income)}</div>
      <div class="range">القيمة التقريبية <b>${fmt(a.low)}–${fmt(a.high)}</b></div>
      ${a.traits.length ? `<div class="traits">${a.traits.map((t) => `<span class="trait">${esc(t)}</span>`).join('')}</div>` : ''}`;
  }

  function renderMarket() {
    const { room, auctions } = state;

    if (room.phase === 'settle') {
      const last = state.lastRound;
      const mine = last?.deltas.find((d) => d.id === state.me.id);
      const rows = (last?.sectors || [])
        .map((s) => {
          const cls = s.changePct > 0 ? 'up' : s.changePct < 0 ? 'down' : 'flat';
          const sign = s.changePct > 0 ? '+' : '';
          return `<div class="row" style="margin:6px 0"><span>${esc(s.name)}</span>
            <b class="${cls}">${sign}${s.changePct}%</b></div>`;
        })
        .join('');
      return paint(`settle${room.round}`, `
        <div class="card highlight">
          <div class="name">إغلاق الجولة ${room.round}</div>
          <div class="list-title">حركة القطاعات</div>${rows}
          ${mine ? `<div class="row" style="margin-top:12px;border-top:1px solid var(--line);padding-top:10px">
            <span>تغير ثروتك</span>
            <b class="${mine.delta >= 0 ? 'up' : 'down'}">${mine.delta >= 0 ? '+' : ''}${fmt(mine.delta)}</b></div>` : ''}
        </div>`);
    }

    if (room.phase === 'final') {
      return paint('final', `
        <div class="card highlight">
          <div class="name">التصفية الأخيرة</div>
          <div class="range" style="margin-top:6px">آخر فرصة للبيع والصفقات قبل حساب النتائج.</div>
        </div>
        <div class="empty">افتح «أصولي» للبيع، أو «صفقة» للتفاوض.</div>`);
    }

    if (!auctions.length) {
      return paint('noauc', '<div class="empty">لا توجد مزادات الآن</div>');
    }

    const locked = room.phase !== 'open';
    const key = auctions
      .map((a) => `${a.id}:${a.currentBid}:${a.bidCount}:${a.iAmHighest ? 1 : 0}:${a.endAt}`)
      .join('|') + `:${locked}`;

    const html = auctions
      .map((a) => {
        // قفزة = مزايدتين دفعة واحدة (ضغط نفسي على المنافس)
        const step = Math.max(100, Math.round((a.minNext * 0.05) / 50) * 50);
        const jump = a.minNext + step * 2;
        return `<div class="card ${a.iAmHighest ? 'highlight' : ''}">
        <div class="row">
          <div class="name">${esc(a.name)}</div>
          <div class="sector-tag">${esc(a.sectorName)}</div>
        </div>
        ${assetMeta(a)}
        <div class="bid-row">
          <div class="bid-now">${a.currentBid ? 'أعلى سعر' : 'سعر البداية'}<b>${fmt(a.currentBid || a.startingBid)}</b></div>
          <div class="auc-timer" data-end="${a.endAt}">--</div>
        </div>
        ${
          a.iAmHighest
            ? '<div class="leading">أنت المتصدر</div>'
            : locked
              ? '<button class="btn" disabled>ينتظر فتح السوق</button>'
              : `<div class="bid-actions">
                  <button class="btn primary" data-bid="${a.id}" data-amount="${a.minNext}">زايد ${fmt(a.minNext)}</button>
                  <button class="btn jump" data-bid="${a.id}" data-amount="${jump}">+${fmt(jump - a.minNext)}</button>
                </div>`
        }
        <div class="meta-row"><span>${a.bidCount} مزايدة</span><span>${a.bidders} مزايد</span></div>
      </div>`;
      })
      .join('');

    paint(key, html);
  }

  function renderDeal() {
    const { deals, players, room } = state;
    const others = players.filter((p) => !p.isMe);

    const incoming = deals.incoming
      .map(
        (d) => `<div class="card deal-card">
          <div class="row"><div class="name">عرض من ${esc(d.fromName)}</div></div>
          <div class="deal-side"><span class="lbl">تأخذ</span>${describeSide(d.giveCash, d.giveAssets)}</div>
          <div class="deal-side"><span class="lbl">تعطي</span>${describeSide(d.receiveCash, d.receiveAssets)}</div>
          <div class="deal-actions">
            <button class="btn accept" data-accept="${d.id}">قبول</button>
            <button class="btn" data-counter="${d.id}">مضاد</button>
            <button class="btn reject" data-reject="${d.id}">رفض</button>
          </div>
          <div class="deal-expiry" data-end="${d.expiresAt}">--</div>
        </div>`,
      )
      .join('');

    const outgoing = deals.outgoing
      .map(
        (d) => `<div class="card">
          <div class="row"><div class="name">عرضك إلى ${esc(d.toName)}</div>
          <span class="deal-expiry" data-end="${d.expiresAt}">--</span></div>
          <div class="deal-side"><span class="lbl">تعطي</span>${describeSide(d.giveCash, d.giveAssets)}</div>
          <div class="deal-side"><span class="lbl">تأخذ</span>${describeSide(d.receiveCash, d.receiveAssets)}</div>
          <div class="deal-actions"><button class="btn reject" data-reject="${d.id}">إلغاء</button></div>
        </div>`,
      )
      .join('');

    const canDeal = room.phase === 'open' || room.phase === 'final';
    const list = others
      .map(
        (p) => `<div class="pick-row">
          <div class="grow">
            <div><b>${esc(p.name)}</b>${p.connected ? '' : ' <span class="sub">(منقطع)</span>'}</div>
            <div class="sub">${p.assetCount} أصل · المركز ${p.rank}</div>
          </div>
          <button class="btn small" data-nudge="${p.id}">انتباه</button>
          <button class="btn small primary" data-deal="${p.id}" ${canDeal ? '' : 'disabled'}>صفقة</button>
        </div>`,
      )
      .join('');

    const key = `deal:${deals.incoming.map((d) => d.id).join(',')}:${deals.outgoing.map((d) => d.id).join(',')}:${canDeal}:${others.map((p) => p.assetCount).join(',')}`;
    paint(
      key,
      `${incoming ? `<div class="list-title">عروض واردة</div>${incoming}` : ''}
       ${outgoing ? `<div class="list-title">عروضك</div>${outgoing}` : ''}
       <div class="list-title">اللاعبون</div>
       <div class="pick-list">${list || '<div class="empty">لا يوجد لاعبون</div>'}</div>`,
    );
  }

  function describeSide(cash, assets) {
    const parts = [];
    if (cash) parts.push(`<b>${fmt(cash)}</b>`);
    if (assets.length) parts.push(assets.map(esc).join(' + '));
    return parts.join(' + ') || 'لا شيء';
  }

  function renderAssets() {
    const { me, room } = state;
    const canSell = room.phase === 'open' || room.phase === 'final';
    if (!me.assets.length) {
      return paint('noassets', '<div class="empty">لا تملك أصولًا بعد — ابدأ من السوق</div>');
    }
    const key = `assets:${me.assets.map((a) => `${a.id}${a.low}${a.locked}`).join('|')}:${canSell}`;
    const html = me.assets
      .map(
        (a) => `<div class="card">
          <div class="row"><div class="name">${esc(a.name)}</div><div class="sector-tag">${esc(a.sectorName)}</div></div>
          ${assetMeta(a)}
          ${a.paid ? `<div class="meta-row"><span>دفعت ${fmt(a.paid)}</span></div>` : ''}
          <div class="bid-actions" style="margin-top:10px">
            <button class="btn" data-sell="${a.id}" ${canSell && !a.locked ? '' : 'disabled'}>
              ${a.locked ? 'مرتبط بعرض' : `بيع فوري ${fmt(a.sellPrice)}`}
            </button>
          </div>
        </div>`,
      )
      .join('');
    paint(key, html);
  }

  function renderIntel() {
    const { me } = state;
    if (!me.intel.length) {
      return paint('nointel', '<div class="empty">لا توجد معلومات بعد… ستصلك أثناء السوق</div>');
    }
    const key = `intel:${me.intel.map((c) => c.id).join(',')}:${me.pinnedIntelId}`;
    const html = [...me.intel]
      .reverse()
      .map(
        (c) => `<div class="card intel-card ${c.sharedBy ? 'shared' : ''} ${c.id === me.pinnedIntelId ? 'highlight' : ''}">
          <div class="intel-head">
            <span class="intel-type">${esc(c.typeLabel)}</span>
            <span>${esc(c.source)} · ج${c.round}</span>
          </div>
          <div class="intel-text">${esc(c.text)}</div>
          ${c.sharedBy ? `<div class="meta-row"><span>منقولة كما وصلت من ${esc(c.sharedBy)}</span></div>` : ''}
          <div class="intel-actions">
            <button class="btn" data-pin="${c.id}">${c.id === me.pinnedIntelId ? 'إلغاء التثبيت' : 'تثبيت'}</button>
            ${c.canShare ? `<button class="btn" data-share="${c.id}">مشاركة</button>` : '<button class="btn" disabled>سرية</button>'}
          </div>
        </div>`,
      )
      .join('');
    paint(key, html);
  }

  function renderMe() {
    const { me, players } = state;
    const ranking = [...players].sort((a, b) => a.rank - b.rank);
    const key = `me:${me.netWorth}:${me.cash}:${me.reserved}:${ranking.map((p) => p.id + p.rank + p.wealth).join(',')}`;
    paint(
      key,
      `<div class="stat-grid">
        <div class="stat"><div class="k">سيولة متاحة</div><div class="v">${fmt(me.available)}</div></div>
        <div class="stat"><div class="k">محجوز في مزادات</div><div class="v">${fmt(me.reserved)}</div></div>
        <div class="stat"><div class="k">صافي الثروة</div><div class="v">${fmt(me.netWorth)}</div></div>
        <div class="stat"><div class="k">المركز</div><div class="v">${me.rank}</div></div>
        <div class="stat"><div class="k">مزادات ربحتها</div><div class="v">${me.stats.auctionsWon}</div></div>
        <div class="stat"><div class="k">صفقات</div><div class="v">${me.stats.deals}</div></div>
      </div>
      <div class="list-title">الترتيب</div>
      ${ranking
        .map(
          (p) => `<div class="rank-row ${p.isMe ? 'me' : ''}">
            <div class="rank-num">${p.rank}</div>
            <div class="grow"><b>${esc(p.name)}</b></div>
            <div class="w">${fmt(p.wealth)}</div>
          </div>`,
        )
        .join('')}`,
    );
  }

  // ————————————————————— بناء الصفقة —————————————————————

  function openDealBuilder(toId, prefill) {
    const target = state.players.find((p) => p.id === toId);
    if (!target) return;
    draft = {
      toId,
      counterOfId: prefill?.counterOfId || null,
      giveCash: prefill?.giveCash || 0,
      receiveCash: prefill?.receiveCash || 0,
      giveAssets: new Set(prefill?.giveAssets || []),
      receiveAssets: new Set(prefill?.receiveAssets || []),
    };
    drawDealBuilder(target);
    $('#modal').classList.remove('hidden');
  }

  function drawDealBuilder(target) {
    const me = state.me;
    const mine = me.assets.filter((a) => !a.locked);
    const theirs = target.assets || [];

    $('#modal-card').innerHTML = `
      <div class="modal-head">
        <h3>صفقة مع ${esc(target.name)}</h3>
        <button class="x" data-close>×</button>
      </div>

      <div class="list-title">تعطي</div>
      <input class="amount-input" id="give-cash" inputmode="numeric" value="${draft.giveCash || ''}" placeholder="0" />
      <div class="quick-amounts">
        ${[500, 1000, 2000].map((v) => `<button data-quick="give" data-v="${v}">+${fmt(v)}</button>`).join('')}
        <button data-quick="give" data-v="0">صفر</button>
      </div>
      <div class="pick-list" style="margin-top:8px">
        ${mine.length ? mine.map((a) => pickRow(a, draft.giveAssets.has(a.id), 'give')).join('') : '<div class="sub" style="color:var(--muted);font-size:12px">لا تملك أصولًا</div>'}
      </div>

      <div class="list-title">تأخذ</div>
      <input class="amount-input" id="take-cash" inputmode="numeric" value="${draft.receiveCash || ''}" placeholder="0" />
      <div class="quick-amounts">
        ${[500, 1000, 2000].map((v) => `<button data-quick="take" data-v="${v}">+${fmt(v)}</button>`).join('')}
        <button data-quick="take" data-v="0">صفر</button>
      </div>
      <div class="pick-list" style="margin-top:8px">
        ${theirs.length ? theirs.map((a) => pickRow(a, draft.receiveAssets.has(a.id), 'take')).join('') : '<div class="sub" style="color:var(--muted);font-size:12px">لا يملك أصولًا</div>'}
      </div>

      <div style="margin-top:16px"><button class="btn primary big" data-send>إرسال العرض</button></div>
      <div class="deal-expiry">المهلة 20 ثانية بعد الإرسال · سيولتك المتاحة ${fmt(me.available)}</div>`;
  }

  function pickRow(asset, selected, side) {
    return `<div class="pick-row ${selected ? 'sel' : ''}" data-pick="${side}" data-id="${asset.id}">
      <div class="grow"><b>${esc(asset.name)}</b><div class="sub">${esc(asset.sectorName)}</div></div>
      <span>${selected ? '✓' : '+'}</span>
    </div>`;
  }

  function closeModal() {
    $('#modal').classList.add('hidden');
    draft = null;
  }

  async function sendDeal() {
    if (!draft) return;
    const payload = {
      toId: draft.toId,
      giveCash: Number($('#give-cash')?.value || 0),
      receiveCash: Number($('#take-cash')?.value || 0),
      giveAssets: [...draft.giveAssets],
      receiveAssets: [...draft.receiveAssets],
    };
    try {
      if (draft.counterOfId) {
        await api('/api/action', { token, type: 'dealCounter', payload: { ...payload, dealId: draft.counterOfId } });
      } else {
        await api('/api/action', { token, type: 'dealCreate', payload });
      }
      toast('أُرسل العرض', 'good');
      closeModal();
    } catch (err) {
      toast(err.message, 'warn');
    }
  }

  function openShareSheet(intelId) {
    const others = state.players.filter((p) => !p.isMe);
    $('#modal-card').innerHTML = `
      <div class="modal-head"><h3>مشاركة المعلومة</h3><button class="x" data-close>×</button></div>
      <div class="deal-expiry" style="text-align:right;margin-bottom:10px">تُنقل البطاقة كما وصلتك — هذا لا يثبت صحتها.</div>
      <div class="pick-list">
        ${others.map((p) => `<div class="pick-row" data-share-to="${p.id}" data-intel="${intelId}">
          <div class="grow"><b>${esc(p.name)}</b></div><span>مشاركة</span></div>`).join('')}
      </div>`;
    $('#modal').classList.remove('hidden');
  }

  // ————————————————————— النتائج —————————————————————

  function renderResults() {
    const r = state.results;
    if (!r) return;
    if (renderKeys.results) return;
    renderKeys.results = true;

    const wrap = $('#results-wrap');
    wrap.innerHTML = '<div class="list-title">الجوائز</div><div id="awards"></div>';

    let i = 0;
    const showNext = () => {
      if (i < r.awards.length) {
        const a = r.awards[i++];
        const el = document.createElement('div');
        el.className = 'award';
        el.innerHTML = `<div class="at">${esc(a.title)}</div><div class="an">${esc(a.name)}</div><div class="ad">${esc(a.detail)}</div>`;
        $('#awards').appendChild(el);
        wrap.scrollTop = wrap.scrollHeight;
        setTimeout(showNext, 900);
        return;
      }
      revealSecrets();
    };

    const revealSecrets = () => {
      if (r.secrets.length) {
        const box = document.createElement('div');
        box.innerHTML =
          '<div class="list-title">أسرار انكشفت</div>' +
          r.secrets
            .map(
              (s) => `<div class="secret"><span class="sn">${esc(s.name)}</span> استلم ${esc(s.typeLabel)}:<br>
                «${esc(s.text)}»<br>
                <span class="verdict ${s.wasTrue ? 'up' : 'down'}">${s.wasTrue ? 'وكانت صحيحة' : 'ولم تكن صحيحة'}</span></div>`,
            )
            .join('');
        wrap.appendChild(box);
      }
      setTimeout(revealKing, 900);
    };

    const revealKing = () => {
      const king = document.createElement('div');
      king.className = 'king';
      king.innerHTML = `<div class="crown">👑</div><div class="at">ملك السوق</div>
        <div class="kn">${esc(r.king?.name || '—')}</div>
        <div class="ks">${fmt(r.king?.score || 0)}</div>`;
      wrap.appendChild(king);

      const table = document.createElement('div');
      table.innerHTML =
        '<div class="list-title">الترتيب النهائي</div>' +
        r.standings
          .map(
            (s, idx) => `<div class="rank-row ${s.id === state.me.id ? 'me' : ''}">
              <div class="rank-num">${idx + 1}</div>
              <div class="grow"><b>${esc(s.name)}</b>
                <div class="sub" style="font-size:11px;color:var(--muted)">${s.deals} صفقة · ${s.auctionsWon} مزاد · ${s.assets} أصل</div></div>
              <div class="w">${fmt(s.score)}</div>
            </div>`,
          )
          .join('') +
        '<button class="btn big" style="margin-top:16px" data-again>مباراة جديدة</button>';
      wrap.appendChild(table);
      wrap.scrollTop = wrap.scrollHeight;
    };

    showNext();
  }

  // ————————————————————— العدادات —————————————————————

  function tickTimers() {
    const t = now();
    if (state && state.room.phaseEndsAt) {
      const left = state.room.phaseEndsAt - t;
      const el = $('#hud-timer');
      el.textContent = clock(left);
      el.classList.toggle('urgent', state.room.phase === 'open' && left <= 10000);
    }
    for (const el of $$('[data-end]')) {
      const left = Number(el.dataset.end) - t;
      el.textContent = clock(left);
      el.classList.toggle('urgent', left <= 5000);
    }
    requestAnimationFrame(tickTimers);
  }

  // ————————————————————— الأحداث —————————————————————

  async function createRoom() {
    const name = $('#input-name').value.trim();
    if (!name) return ($('#home-error').textContent = 'اكتب اسمك أولًا');
    try {
      localStorage.setItem(STORE_NAME, name);
      const data = await api('/api/create', { name });
      token = data.token;
      localStorage.setItem(STORE_TOKEN, token);
      connect();
    } catch (err) {
      $('#home-error').textContent = err.message;
    }
  }

  async function joinRoom() {
    const name = $('#input-name').value.trim();
    const code = $('#input-code').value.trim().toUpperCase();
    if (!name) return ($('#home-error').textContent = 'اكتب اسمك أولًا');
    if (code.length < 4) return ($('#home-error').textContent = 'اكتب كود الغرفة');
    try {
      localStorage.setItem(STORE_NAME, name);
      const data = await api('/api/join', { code, name });
      token = data.token;
      localStorage.setItem(STORE_TOKEN, token);
      connect();
    } catch (err) {
      $('#home-error').textContent = err.message;
    }
  }

  document.addEventListener('click', (ev) => {
    const el = ev.target.closest('[data-bid],[data-sell],[data-deal],[data-nudge],[data-accept],[data-reject],[data-counter],[data-pin],[data-share],[data-close],[data-send],[data-pick],[data-quick],[data-share-to],[data-again]');
    if (!el) return;
    const d = el.dataset;

    if (d.bid) return void act('bid', { auctionId: d.bid, amount: Number(d.amount) });
    if (d.sell) return void act('sellNow', { assetId: d.sell });
    if (d.nudge) return void act('nudge', { toId: d.nudge });
    if (d.accept) return void act('dealAccept', { dealId: d.accept });
    if (d.reject) return void act('dealReject', { dealId: d.reject });
    if (d.pin) return void act('pinIntel', { intelId: d.pin });
    if (d.share) return void openShareSheet(d.share);

    if (d.shareTo) {
      act('shareIntel', { intelId: d.intel, toId: d.shareTo });
      closeModal();
      return;
    }

    if (d.deal) return void openDealBuilder(d.deal);

    if (d.counter) {
      const deal = state.deals.incoming.find((x) => x.id === d.counter);
      if (deal) {
        openDealBuilder(deal.fromId, {
          counterOfId: deal.id,
          giveCash: deal.receiveCash,
          receiveCash: deal.giveCash,
          giveAssets: deal.receiveAssetIds,
          receiveAssets: deal.giveAssetIds,
        });
      }
      return;
    }

    if (d.close !== undefined) return void closeModal();
    if (d.send !== undefined) return void sendDeal();

    if (d.pick) {
      const set = d.pick === 'give' ? draft.giveAssets : draft.receiveAssets;
      if (set.has(d.id)) set.delete(d.id);
      else set.add(d.id);
      draft.giveCash = Number($('#give-cash').value || 0);
      draft.receiveCash = Number($('#take-cash').value || 0);
      drawDealBuilder(state.players.find((p) => p.id === draft.toId));
      return;
    }

    if (d.quick) {
      const input = d.quick === 'give' ? $('#give-cash') : $('#take-cash');
      const add = Number(d.v);
      input.value = add === 0 ? '' : String(Number(input.value || 0) + add);
      return;
    }

    if (d.again !== undefined) {
      localStorage.removeItem(STORE_TOKEN);
      location.reload();
    }
  });

  $('#btn-create').addEventListener('click', createRoom);
  $('#btn-join').addEventListener('click', joinRoom);
  $('#btn-ready').addEventListener('click', () => act('ready'));
  $('#btn-start').addEventListener('click', () => act('start', { rounds: pendingRounds }));
  $('#btn-share').addEventListener('click', async () => {
    const url = `${location.origin}/?code=${state.room.code}`;
    try {
      if (navigator.share) await navigator.share({ title: 'صفقة', text: `كود الغرفة ${state.room.code}`, url });
      else {
        await navigator.clipboard.writeText(url);
        toast('نُسخ الرابط', 'good');
      }
    } catch { /* المستخدم ألغى */ }
  });

  $$('.seg-btn').forEach((btn) =>
    btn.addEventListener('click', () => {
      $$('.seg-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      pendingRounds = Number(btn.dataset.rounds);
    }),
  );

  $$('.nav-btn').forEach((btn) =>
    btn.addEventListener('click', () => {
      $$('.nav-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      activeTab = btn.dataset.tab;
      renderKeys.tab = null;
      renderTab();
    }),
  );

  $('#modal').addEventListener('click', (ev) => {
    if (ev.target.id === 'modal') closeModal();
  });

  // ————————————————————— الإقلاع —————————————————————

  const savedName = localStorage.getItem(STORE_NAME);
  if (savedName) $('#input-name').value = savedName;
  const urlCode = new URLSearchParams(location.search).get('code');
  if (urlCode) $('#input-code').value = urlCode.toUpperCase();

  if (token) connect();
  requestAnimationFrame(tickTimers);
})();
