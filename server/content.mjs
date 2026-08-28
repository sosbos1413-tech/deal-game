// مكتبة المحتوى — «صفقة» Prototype V0.1
// القطاعات (11) — الأصول (44) — Event Decks (34) — بطاقات المعلومات (45)

// ————————————————————————————————————————————
// القطاعات الثمانية (القسم 11)
// volatility = نطاق الحركة الطبيعية للجولة (القسم 14)
// ————————————————————————————————————————————
export const SECTORS = [
  { key: 'realEstate', name: 'العقارات', short: 'عقار', volatility: 0.022 },
  { key: 'tech', name: 'التقنية', short: 'تقنية', volatility: 0.05 },
  { key: 'tourism', name: 'السياحة', short: 'سياحة', volatility: 0.035 },
  { key: 'sports', name: 'الرياضة', short: 'رياضة', volatility: 0.035 },
  { key: 'industry', name: 'الصناعة', short: 'صناعة', volatility: 0.03 },
  { key: 'consumer', name: 'الاستهلاك', short: 'استهلاك', volatility: 0.03 },
  { key: 'media', name: 'الإعلام والترفيه', short: 'إعلام', volatility: 0.04 },
  { key: 'energy', name: 'الطاقة والموارد', short: 'طاقة', volatility: 0.045 },
];

export const SECTOR_BY_KEY = Object.fromEntries(SECTORS.map((s) => [s.key, s]));

/** علاقات محدودة بين القطاعات (القسم 11) — أثر جانبي مخفف */
export const SECTOR_LINKS = {
  tourism: [['energy', 0.3]],
  sports: [['media', 0.4]],
  media: [['consumer', 0.3]],
  industry: [['energy', 0.4]],
  tech: [['media', 0.3]],
  energy: [['industry', 0.3]],
  consumer: [['media', 0.25]],
  realEstate: [],
};

// ————————————————————————————————————————————
// الأصول
// core: المجموعة الخمسة عشر المعتمدة في القسم 44
// السمات المرئية: risk / liquidity / growth / income  (0–5)
// ————————————————————————————————————————————
export const ASSETS = [
  // ————— العقار —————
  { id: 'a_land_elite', name: 'أرض النخبة', sector: 'realEstate', core: true, baseValue: 4200, risk: 2, liquidity: 2, growth: 4, income: 0, volatility: 0.05, traits: ['Premium'], hiddenTraits: [] },
  { id: 'a_oasis', name: 'مجمع الواحة', sector: 'realEstate', core: true, baseValue: 3000, risk: 2, liquidity: 3, growth: 2, income: 3, volatility: 0.04, traits: ['Government Backed'], hiddenTraits: [] },
  { id: 'a_city_tower', name: 'برج المدينة', sector: 'realEstate', core: true, baseValue: 5200, risk: 3, liquidity: 2, growth: 3, income: 4, volatility: 0.06, traits: ['Premium'], hiddenTraits: ['Debt Heavy'] },
  { id: 'a_port_towers', name: 'أبراج الميناء', sector: 'realEstate', baseValue: 4800, risk: 3, liquidity: 2, growth: 4, income: 3, volatility: 0.06, traits: ['Premium'], hiddenTraits: [] },
  { id: 'a_sidra', name: 'حي السدرة السكني', sector: 'realEstate', baseValue: 2600, risk: 2, liquidity: 3, growth: 3, income: 3, volatility: 0.04, traits: [], hiddenTraits: ['Undervalued'] },
  { id: 'a_summit_mall', name: 'مركز القمة التجاري', sector: 'realEstate', baseValue: 3900, risk: 3, liquidity: 2, growth: 3, income: 4, volatility: 0.05, traits: ['Premium'], hiddenTraits: [] },

  // ————— التقنية —————
  { id: 'a_nova', name: 'Nova Tech', sector: 'tech', core: true, baseValue: 3600, risk: 4, liquidity: 4, growth: 5, income: 0, volatility: 0.11, traits: ['Innovative'], hiddenTraits: [] },
  { id: 'a_pixel', name: 'Pixel Labs', sector: 'tech', core: true, baseValue: 2200, risk: 5, liquidity: 4, growth: 5, income: 0, volatility: 0.13, traits: ['Viral'], hiddenTraits: ['Overvalued'] },
  { id: 'a_safenet', name: 'SafeNet', sector: 'tech', core: true, baseValue: 3100, risk: 3, liquidity: 3, growth: 3, income: 3, volatility: 0.07, traits: ['Government Backed'], hiddenTraits: [] },
  { id: 'a_datacore', name: 'DataCore', sector: 'tech', baseValue: 4400, risk: 4, liquidity: 3, growth: 4, income: 2, volatility: 0.09, traits: ['Monopoly'], hiddenTraits: [] },
  { id: 'a_orbit_ai', name: 'Orbit AI', sector: 'tech', baseValue: 2800, risk: 5, liquidity: 4, growth: 5, income: 0, volatility: 0.14, traits: ['Innovative', 'Viral'], hiddenTraits: ['Overvalued'] },
  { id: 'a_cloudnest', name: 'CloudNest', sector: 'tech', baseValue: 3300, risk: 3, liquidity: 4, growth: 4, income: 2, volatility: 0.08, traits: [], hiddenTraits: [] },

  // ————— السياحة —————
  { id: 'a_coral_hotel', name: 'فندق المرجان', sector: 'tourism', core: true, baseValue: 2800, risk: 3, liquidity: 3, growth: 3, income: 4, volatility: 0.07, traits: ['Premium', 'Seasonal'], hiddenTraits: ['Troubled'] },
  { id: 'a_coast_resort', name: 'منتجع الساحل', sector: 'tourism', core: true, baseValue: 3400, risk: 3, liquidity: 2, growth: 4, income: 3, volatility: 0.08, traits: ['Seasonal'], hiddenTraits: [] },
  { id: 'a_skyline', name: 'SkyLine Airlines', sector: 'tourism', core: true, baseValue: 4000, risk: 4, liquidity: 3, growth: 3, income: 2, volatility: 0.10, traits: ['Debt Heavy'], hiddenTraits: [] },
  { id: 'a_sand_village', name: 'قرية الرمال', sector: 'tourism', baseValue: 2100, risk: 3, liquidity: 3, growth: 4, income: 2, volatility: 0.08, traits: ['Seasonal'], hiddenTraits: ['Undervalued'] },
  { id: 'a_asala_hotel', name: 'فندق الأصالة', sector: 'tourism', baseValue: 3200, risk: 3, liquidity: 3, growth: 3, income: 4, volatility: 0.07, traits: ['Premium'], hiddenTraits: [] },

  // ————— الرياضة —————
  { id: 'a_capital_club', name: 'نادي العاصمة', sector: 'sports', core: true, baseValue: 4600, risk: 4, liquidity: 2, growth: 4, income: 2, volatility: 0.10, traits: ['Premium', 'Monopoly'], hiddenTraits: [] },
  { id: 'a_stars_academy', name: 'أكاديمية النجوم', sector: 'sports', core: true, baseValue: 1800, risk: 3, liquidity: 3, growth: 4, income: 2, volatility: 0.07, traits: [], hiddenTraits: ['Undervalued'] },
  { id: 'a_sport_media', name: 'Sport Media', sector: 'sports', core: true, baseValue: 2600, risk: 3, liquidity: 4, growth: 4, income: 3, volatility: 0.08, traits: ['Viral'], hiddenTraits: [] },
  { id: 'a_north_club', name: 'نادي الشمال', sector: 'sports', baseValue: 3100, risk: 4, liquidity: 2, growth: 3, income: 2, volatility: 0.09, traits: [], hiddenTraits: ['Troubled'] },
  { id: 'a_champions_hall', name: 'صالة الأبطال', sector: 'sports', baseValue: 2300, risk: 3, liquidity: 3, growth: 3, income: 3, volatility: 0.07, traits: [], hiddenTraits: [] },

  // ————— الصناعة —————
  { id: 'a_east_factory', name: 'مصنع الشرق', sector: 'industry', core: true, baseValue: 3200, risk: 2, liquidity: 2, growth: 2, income: 5, volatility: 0.05, traits: ['Government Backed'], hiddenTraits: [] },
  { id: 'a_logix', name: 'LogiX', sector: 'industry', core: true, baseValue: 2400, risk: 3, liquidity: 4, growth: 4, income: 2, volatility: 0.07, traits: ['Innovative'], hiddenTraits: [] },
  { id: 'a_steelworks', name: 'SteelWorks', sector: 'industry', core: true, baseValue: 3800, risk: 4, liquidity: 2, growth: 2, income: 4, volatility: 0.08, traits: ['Debt Heavy'], hiddenTraits: ['Troubled'] },
  { id: 'a_sand_mills', name: 'مصانع الرمال', sector: 'industry', baseValue: 2900, risk: 3, liquidity: 2, growth: 3, income: 4, volatility: 0.06, traits: [], hiddenTraits: [] },
  { id: 'a_aquapipe', name: 'AquaPipe', sector: 'industry', baseValue: 3500, risk: 3, liquidity: 2, growth: 3, income: 4, volatility: 0.06, traits: ['Government Backed', 'Monopoly'], hiddenTraits: [] },

  // ————— الاستهلاك —————
  { id: 'a_wafra_markets', name: 'أسواق الوفرة', sector: 'consumer', baseValue: 3300, risk: 2, liquidity: 3, growth: 3, income: 4, volatility: 0.04, traits: ['Monopoly'], hiddenTraits: [] },
  { id: 'a_sidewalk_cafes', name: 'مقاهي الرصيف', sector: 'consumer', baseValue: 1900, risk: 3, liquidity: 4, growth: 4, income: 3, volatility: 0.06, traits: ['Viral'], hiddenTraits: [] },
  { id: 'a_dates_house', name: 'بيت التمور', sector: 'consumer', baseValue: 2200, risk: 2, liquidity: 3, growth: 3, income: 4, volatility: 0.05, traits: ['Seasonal'], hiddenTraits: ['Undervalued'] },
  { id: 'a_freshline', name: 'FreshLine', sector: 'consumer', baseValue: 2700, risk: 3, liquidity: 4, growth: 4, income: 2, volatility: 0.06, traits: [], hiddenTraits: [] },

  // ————— الإعلام والترفيه —————
  { id: 'a_ufuq_channel', name: 'قناة الأفق', sector: 'media', baseValue: 3400, risk: 3, liquidity: 3, growth: 3, income: 3, volatility: 0.07, traits: ['Premium'], hiddenTraits: [] },
  { id: 'a_streambox', name: 'StreamBox', sector: 'media', baseValue: 2500, risk: 4, liquidity: 4, growth: 5, income: 0, volatility: 0.12, traits: ['Viral', 'Innovative'], hiddenTraits: ['Overvalued'] },
  { id: 'a_hikaya_studio', name: 'استوديو الحكاية', sector: 'media', baseValue: 2000, risk: 4, liquidity: 3, growth: 4, income: 2, volatility: 0.10, traits: [], hiddenTraits: ['Undervalued'] },
  { id: 'a_layali_fest', name: 'مهرجان الليالي', sector: 'media', baseValue: 1700, risk: 4, liquidity: 3, growth: 4, income: 3, volatility: 0.09, traits: ['Seasonal', 'Viral'], hiddenTraits: [] },

  // ————— الطاقة والموارد —————
  { id: 'a_south_fields', name: 'حقول الجنوب', sector: 'energy', baseValue: 5000, risk: 4, liquidity: 2, growth: 3, income: 4, volatility: 0.11, traits: ['Government Backed'], hiddenTraits: [] },
  { id: 'a_solaredge', name: 'SolarEdge', sector: 'energy', baseValue: 2800, risk: 4, liquidity: 3, growth: 5, income: 1, volatility: 0.12, traits: ['Innovative'], hiddenTraits: [] },
  { id: 'a_iron_mines', name: 'مناجم الحديد', sector: 'energy', baseValue: 3600, risk: 4, liquidity: 2, growth: 3, income: 3, volatility: 0.10, traits: [], hiddenTraits: ['Troubled'] },
  { id: 'a_gridpower', name: 'GridPower', sector: 'energy', baseValue: 4200, risk: 2, liquidity: 2, growth: 2, income: 5, volatility: 0.05, traits: ['Monopoly', 'Government Backed'], hiddenTraits: [] },
];

export const TRAIT_LABELS = {
  Premium: 'فاخر',
  Viral: 'رائج',
  'Debt Heavy': 'مثقل بالديون',
  'Government Backed': 'مدعوم حكوميًا',
  Seasonal: 'موسمي',
  Undervalued: 'أقل من قيمته',
  Overvalued: 'أعلى من قيمته',
  Troubled: 'متعثر',
  Monopoly: 'احتكاري',
  Innovative: 'مبتكر',
};

// ————————————————————————————————————————————
// Event Decks (القسم 34)
// strength: mild | strong | turning
// effects: [[sectorKey, delta]] — delta تُضاف إلى انحياز القطاع لهذه الجولة
// ————————————————————————————————————————————
export const EVENT_DECK = [
  // — Market Deck —
  { id: 'e_correction', deck: 'market', title: 'تصحيح السوق', text: 'موجة بيع واسعة تضغط على معظم القطاعات.', strength: 'mild', weight: 10, minRound: 2, effects: [['__all', -0.035]] },
  { id: 'e_liquidity_wave', deck: 'market', title: 'موجة سيولة', text: 'أموال جديدة تدخل السوق وترفع الشهية للشراء.', strength: 'mild', weight: 10, minRound: 2, effects: [['__all', 0.03]] },
  { id: 'e_profit_tax', deck: 'market', title: 'ضريبة أرباح', text: 'ضريبة جديدة على الأرباح تقلّص التقييمات.', strength: 'mild', weight: 8, minRound: 3, effects: [['__all', -0.03]] },
  { id: 'e_rate_cut', deck: 'market', title: 'خفض الفائدة', text: 'خفض مفاجئ للفائدة يشعل الأصول الثقيلة.', strength: 'strong', weight: 7, minRound: 3, effects: [['realEstate', 0.08], ['industry', 0.05]] },

  // — Sector Deck —
  { id: 'e_realestate_boom', deck: 'sector', title: 'طفرة عقارية', text: 'طلب غير متوقع يرفع أسعار العقار.', strength: 'strong', weight: 10, minRound: 1, effects: [['realEstate', 0.09]] },
  { id: 'e_tech_surge', deck: 'sector', title: 'طفرة تقنية', text: 'إطلاق منتج ضخم يشعل قطاع التقنية.', strength: 'strong', weight: 10, minRound: 1, effects: [['tech', 0.10], ['media', 0.04]] },
  { id: 'e_tourism_season', deck: 'sector', title: 'موسم سياحي', text: 'موسم قياسي يرفع إشغال الفنادق والمنتجعات.', strength: 'strong', weight: 10, minRound: 1, effects: [['tourism', 0.09]] },
  { id: 'e_big_tournament', deck: 'sector', title: 'بطولة كبرى', text: 'بطولة ضخمة ترفع قيمة الأندية وحقوق البث.', strength: 'strong', weight: 9, minRound: 2, effects: [['sports', 0.10], ['media', 0.05]] },
  { id: 'e_supply_shortage', deck: 'sector', title: 'نقص المعروض', text: 'نقص في المواد الخام يرفع أسعار المنتجين.', strength: 'mild', weight: 9, minRound: 2, effects: [['industry', 0.05], ['energy', 0.05]] },
  { id: 'e_gov_support', deck: 'sector', title: 'دعم حكومي', text: 'حزمة دعم رسمية تستهدف الصناعة والعقار.', strength: 'mild', weight: 9, minRound: 1, effects: [['industry', 0.05], ['realEstate', 0.04]] },
  { id: 'e_streaming_wave', deck: 'sector', title: 'موجة بث', text: 'أرقام مشاهدة قياسية ترفع أسهم الإعلام.', strength: 'mild', weight: 8, minRound: 1, effects: [['media', 0.07], ['consumer', 0.03]] },
  { id: 'e_consumer_spend', deck: 'sector', title: 'إنفاق استهلاكي', text: 'ارتفاع الإنفاق يرفع أرباح التجزئة.', strength: 'mild', weight: 8, minRound: 1, effects: [['consumer', 0.06]] },

  // — Crisis Deck —
  { id: 'e_fuel_crisis', deck: 'crisis', title: 'أزمة وقود', text: 'ارتفاع حاد في تكلفة الوقود يضرب التشغيل.', strength: 'strong', weight: 8, minRound: 3, effects: [['industry', -0.07], ['tourism', -0.06], ['energy', 0.06]] },
  { id: 'e_cyber_attack', deck: 'crisis', title: 'هجوم إلكتروني', text: 'اختراق واسع يهزّ الثقة في التقنية.', strength: 'strong', weight: 8, minRound: 3, effects: [['tech', -0.10]] },
  { id: 'e_boycott', deck: 'crisis', title: 'حملة مقاطعة', text: 'حملة مقاطعة واسعة تضرب العلامات الاستهلاكية.', strength: 'strong', weight: 7, minRound: 3, effects: [['consumer', -0.08], ['media', -0.04]] },
  { id: 'e_audit', deck: 'crisis', title: 'تدقيق مالي', text: 'تدقيق مفاجئ يكشف تجاوزات في التقييمات.', strength: 'mild', weight: 7, minRound: 3, effects: [['realEstate', -0.05], ['industry', -0.04]] },
  { id: 'e_sports_scandal', deck: 'crisis', title: 'فضيحة رياضية', text: 'قضية تأديبية تهزّ سمعة الأندية.', strength: 'mild', weight: 7, minRound: 3, effects: [['sports', -0.08]] },
  { id: 'e_travel_ban', deck: 'crisis', title: 'قيود سفر', text: 'قيود مفاجئة تضرب حركة السفر.', strength: 'strong', weight: 6, minRound: 4, effects: [['tourism', -0.10]] },

  // — Turning Point / Finale Deck —
  { id: 'e_market_crash', deck: 'rare', title: 'انهيار السوق', text: 'ذعر واسع… الجميع يبيع في نفس اللحظة.', strength: 'turning', weight: 6, minRound: 4, effects: [['__all', -0.10]] },
  { id: 'e_golden_age', deck: 'rare', title: 'العصر الذهبي', text: 'تفاؤل استثنائي يرفع السوق بالكامل.', strength: 'turning', weight: 6, minRound: 4, effects: [['__all', 0.09]] },
  { id: 'e_big_leak', deck: 'rare', title: 'التسريب الكبير', text: 'وثائق مسربة تقلب موازين قطاعين دفعة واحدة.', strength: 'turning', weight: 5, minRound: 4, effects: [['tech', -0.09], ['media', 0.08]] },
  { id: 'e_hostile_takeover', deck: 'rare', title: 'الاستحواذ العدائي', text: 'صندوق ضخم يبتلع شركات التقنية بأسعار مرتفعة.', strength: 'turning', weight: 5, minRound: 5, effects: [['tech', 0.12]] },
  { id: 'e_mega_project', deck: 'rare', title: 'المشروع العملاق', text: 'إعلان مشروع ضخم يعيد تسعير العقار والصناعة.', strength: 'turning', weight: 5, minRound: 4, effects: [['realEstate', 0.11], ['industry', 0.07]] },
  { id: 'e_last_chance', deck: 'finale', title: 'الفرصة الأخيرة', text: 'اندفاع أخير قبل الإغلاق… كل شيء يتحرك.', strength: 'turning', weight: 8, minRound: 7, effects: [['__all', 0.06], ['tech', 0.05]] },
];

// ————————————————————————————————————————————
// المعلومات والإشاعات (الأقسام 18–19، 45)
// truthLevel = احتمال أن يكون الاتجاه صحيحًا فعلًا (لا يُعرض للاعب أبدًا)
// ————————————————————————————————————————————
export const INTEL_TYPES = {
  confirmed: { label: 'خبر مؤكد', truthLevel: 0.92, weight: 4, canShare: true },
  leak: { label: 'تسريب', truthLevel: 0.78, weight: 5, canShare: false },
  analysis: { label: 'تحليل سوق', truthLevel: 0.62, weight: 6, canShare: true },
  rumor: { label: 'إشاعة', truthLevel: 0.45, weight: 7, canShare: true },
  misleading: { label: 'كلام سوق', truthLevel: 0.18, weight: 4, canShare: true },
};

export const INTEL_SOURCES = {
  confirmed: ['جهة تنظيمية', 'إعلان رسمي', 'نشرة السوق'],
  leak: ['موظف داخلي', 'مصرفي', 'مصدر قريب'],
  analysis: ['محلل سوق', 'تقرير بحثي', 'مستشار استثماري'],
  rumor: ['متداولون', 'صحفي', 'حساب مجهول'],
  misleading: ['حساب مجهول', 'كلام سوق', 'متداول مجهول'],
};

/** قوالب النص: [النوع][الاتجاه] */
export const INTEL_TEMPLATES = {
  confirmed: {
    up: [
      'قرار رسمي: حزمة تحفيز جديدة لقطاع {sector} تدخل حيز التنفيذ.',
      'إعلان معتمد: توسعة كبرى في {sector} تبدأ خلال أيام.',
      'نشرة السوق: تدفقات استثمارية مؤكدة نحو {sector}.',
    ],
    down: [
      'قرار رسمي: رسوم جديدة تُفرض على {sector} فورًا.',
      'إعلان معتمد: تعليق تراخيص جديدة في {sector}.',
      'نشرة السوق: خروج مؤكد لرؤوس أموال من {sector}.',
    ],
  },
  leak: {
    up: [
      'تسريب من داخل الاجتماع: مستثمر كبير يجمع حصصًا في {sector} بهدوء.',
      'مصدر قريب يقول إن صفقة ضخمة في {sector} على وشك الإعلان.',
      'ورقة داخلية تشير إلى رفع التقييمات في {sector} هذه الجولة.',
    ],
    down: [
      'تسريب من داخل الاجتماع: مراجعة سلبية قادمة على {sector}.',
      'مصدر قريب يقول إن ملّاكًا كبارًا يجهّزون للخروج من {sector}.',
      'ورقة داخلية تحذّر من مشاكل غير معلنة في {sector}.',
    ],
  },
  analysis: {
    up: [
      'تحليل: مؤشرات {sector} تُظهر ضغط شراء متزايدًا.',
      'تحليل: التسعير الحالي في {sector} أقل من العادل.',
      'تقرير: الزخم في {sector} لم ينتهِ بعد.',
    ],
    down: [
      'تحليل: {sector} يتداول فوق قيمته العادلة.',
      'تحليل: مؤشرات ضعف تتراكم في {sector}.',
      'تقرير: الزخم في {sector} يفقد قوته.',
    ],
  },
  rumor: {
    up: [
      'يتداول البعض أن {sector} على وشك قفزة قوية.',
      'كلام في السوق عن مشترٍ كبير يدخل {sector}.',
      'يقولون إن خبرًا سارًا عن {sector} في الطريق.',
    ],
    down: [
      'يتداول البعض أن {sector} مقبل على تراجع حاد.',
      'كلام في السوق عن بيع كثيف قادم في {sector}.',
      'يقولون إن خبرًا سيئًا عن {sector} في الطريق.',
    ],
  },
  misleading: {
    up: [
      'حساب مجهول يؤكد أن {sector} سيرتفع بقوة اليوم.',
      'رسالة متداولة: «اشتروا {sector} قبل فوات الأوان».',
      'شائع بين المتداولين أن {sector} هو رهان الجولة الرابح.',
    ],
    down: [
      'حساب مجهول يحذّر من انهيار وشيك في {sector}.',
      'رسالة متداولة: «اخرجوا من {sector} الآن».',
      'شائع بين المتداولين أن {sector} فخ هذه الجولة.',
    ],
  },
};

/** معلومات على مستوى الأصل — مرتبطة بالسمات المخفية (القسم 13) */
export const ASSET_INTEL_TEMPLATES = {
  Troubled: ['مصدر قريب: مشاكل مالية غير معلنة داخل {asset}.', 'تسريب: {asset} يؤجل التزامات مستحقة.'],
  Overvalued: ['تحليل: سعر {asset} ابتعد كثيرًا عن أساسياته.', 'تقرير: الحماس حول {asset} أكبر من أرقامه.'],
  Undervalued: ['تحليل: {asset} يتداول تحت قيمته الحقيقية.', 'مصدر قريب: أصول {asset} تساوي أكثر مما يُعرض.'],
  'Debt Heavy': ['تسريب: التزامات {asset} أثقل مما يظهر في الدفاتر.'],
};
