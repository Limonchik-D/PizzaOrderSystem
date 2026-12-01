    // -------------------------------------------------------------------------
    // 1. Spring Motion Engine (window.Motion, by DesignBookmark)
    // -------------------------------------------------------------------------
    window.Motion = (() => {
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const S = (x, k = 400, c = 30) => {
        const obj = { x, v: 0, t: x, k, c };
        Object.defineProperty(obj, 'target', {
          get() { return this.t; },
          set(v) { this.t = v; }
        });
        return obj;
      };
      const tune = (s, k, c) => { s.k = k; s.c = reduce ? 2 * Math.sqrt(k) : c; };
      const step = (s, dt) => {
        if (reduce) { s.x = s.t; s.v = 0; return true; }
        const a = -s.k * (s.x - s.t) - s.c * s.v;
        s.v += a * dt;
        s.x += s.v * dt;
        const settled = Math.abs(s.x - s.t) < 0.001 && Math.abs(s.v) < 0.001;
        if (settled) { s.x = s.t; s.v = 0; }
        return settled;
      };
      const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

      let timeScale = 1;
      const timers = [];
      const after = (sec, fn) => { const t = { t: sec, fn }; timers.push(t); return t; };
      const cancel = t => { const i = timers.indexOf(t); if (i > -1) timers.splice(i, 1); };

      function setSlow(v) {
        timeScale = v ? 0.25 : 1;
      }

      const comps = [];
      let last = performance.now();
      function loop(now) {
        const dt = Math.min((now - last) / 1000, 1 / 30) * timeScale;
        last = now;
        for (let i = timers.length - 1; i >= 0; i--) {
          if ((timers[i].t -= dt) <= 0) timers.splice(i, 1)[0].fn();
        }
        const sub = 4;
        for (let k = 0; k < sub; k++) {
          comps.forEach(c => {
            if (typeof c === 'function') c(dt / sub);
            else if (c && c.frame) c.frame(dt / sub);
          });
        }
        comps.forEach(c => {
          if (c && c.render) c.render();
        });
        requestAnimationFrame(loop);
      }
      requestAnimationFrame(loop);

      return {
        S, tune, step, clamp, after, cancel,
        register: c => comps.push(c),
        unregister: c => { const i = comps.indexOf(c); if (i > -1) comps.splice(i, 1); },
        get timeScale() { return timeScale; },
        get slow() { return timeScale !== 1; },
        setSlow
      };
    })();

    // -------------------------------------------------------------------------
    // 2. Word Roll in Hero Title (DesignBookmark Pattern)
    // -------------------------------------------------------------------------
    function setupWordRoll(rollId, slotId, words, options = {}) {
      const { S, step, clamp, after, cancel, register } = window.Motion;
      const roll = document.getElementById(rollId);
      const slot = document.getElementById(slotId);
      if (!roll || !slot) return null;

      const width = S(0, 320, 30);
      let live = [];
      let i = 0;
      let timer = null;

      function make(word) {
        const el = document.createElement('span');
        el.className = 'word';
        const letters = [...word].map(ch => {
          const l = document.createElement('span');
          l.className = 'ch';
          l.textContent = ch;
          el.appendChild(l);
          return { el: l, s: S(1, 420, 26) };
        });
        slot.appendChild(el);
        return { el, letters, out: false };
      }

      function show(word, first) {
        live.forEach(w => {
          if (w.out) return;
          w.out = true;
          w.letters.forEach((l, k) => after(k * 0.022, () => { l.s.t = -1; }));
          after(1, () => { w.el.remove(); live = live.filter(x => x !== w); });
        });
        const w = make(word);
        w.letters.forEach((l, k) => {
          if (first) {
            l.s.x = l.s.t = 0;
          } else {
            after(0.06 + k * 0.028, () => { l.s.t = 0; });
          }
        });
        live.push(w);
        width.t = w.el.offsetWidth;
        if (first) width.x = width.t;
        if (options.ariaPrefix) {
          roll.setAttribute('aria-label', `${options.ariaPrefix} ${word}`);
        }
      }

      function schedule() {
        if (timer) cancel(timer);
        timer = after(options.interval || 2.6, next);
      }

      function next() {
        i = (i + 1) % words.length;
        show(words[i]);
        schedule();
      }

      roll.addEventListener('click', next);
      roll.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          next();
        }
      });

      show(words[0], true);
      schedule();

      if (document.fonts) {
        document.fonts.ready.then(() => {
          const w = live[live.length - 1];
          if (w) width.t = w.el.offsetWidth;
        });
      }

      register({
        frame(dt) {
          step(width, dt);
          live.forEach(w => w.letters.forEach(l => step(l.s, dt)));
        },
        render() {
          slot.style.width = width.x + 'px';
          live.forEach(w => w.letters.forEach(l => {
            const y = l.s.x;
            l.el.style.transform = `translateY(${y * 105}%)`;
            l.el.style.opacity = clamp(1 - Math.abs(y) * 0.9, 0, 1);
          }));
        }
      });

      return { next, show };
    }

    let heroRollInstance = null;
    function initWordRolls() {
      const heroWords = ['всей семьи', 'дружной компании', 'офисного обеда', 'вечера пятницы', 'ценителей вкуса'];
      heroRollInstance = setupWordRoll('hero-word-roll', 'hero-roll-slot', heroWords, {
        ariaPrefix: 'Неаполитанская пицца для',
        interval: 2.7
      });
    }

    // -------------------------------------------------------------------------
    // 3. Artistic SVG Food Illustrations for All 9 Pizzas
    // -------------------------------------------------------------------------
    function renderPizzaIllustrationSvg(sku, size = 160) {
      // Base crust with charred spots
      const crust = `
        <circle cx="100" cy="100" r="92" fill="#D98A4F" stroke="#8C4A1E" stroke-width="3"/>
        <!-- Leopard spots on rim -->
        <circle cx="28" cy="74" r="5" fill="#3B2012"/>
        <circle cx="42" cy="38" r="4.5" fill="#2E180D"/>
        <circle cx="85" cy="18" r="6" fill="#3B2012"/>
        <circle cx="135" cy="22" r="5" fill="#26140A"/>
        <circle cx="168" cy="55" r="5.5" fill="#3B2012"/>
        <circle cx="178" cy="110" r="4.5" fill="#2E180D"/>
        <circle cx="155" cy="158" r="6" fill="#3B2012"/>
        <circle cx="110" cy="180" r="5" fill="#26140A"/>
        <circle cx="56" cy="165" r="5.5" fill="#3B2012"/>
        <circle cx="24" cy="125" r="4" fill="#2E180D"/>
      `;

      let interior = '';

      if (sku === 'PZ-001') {
        // Margherita DOC: San Marzano sauce swirl, Fior di Latte pools, fresh basil, olive oil
        interior = `
          <circle cx="100" cy="100" r="76" fill="#C22026"/>
          <!-- Mozzarella pools -->
          <ellipse cx="80" cy="75" rx="18" ry="14" fill="#FCFAF2" opacity="0.95"/>
          <ellipse cx="125" cy="85" rx="16" ry="15" fill="#FCFAF2" opacity="0.95"/>
          <ellipse cx="95" cy="125" rx="19" ry="16" fill="#FCFAF2" opacity="0.95"/>
          <circle cx="70" cy="115" r="10" fill="#FCFAF2" opacity="0.9"/>
          <!-- Basil leaves -->
          <path d="M78 72 C70 58 88 50 94 65 C96 74 86 78 78 72 Z" fill="#15803D"/>
          <path d="M120 110 C135 100 142 118 130 128 C120 134 114 120 120 110 Z" fill="#16A34A"/>
          <path d="M102 92 C108 80 122 84 116 96 C112 102 98 100 102 92 Z" fill="#15803D"/>
          <!-- Olive oil gleams -->
          <circle cx="112" cy="74" r="2.5" fill="#FACC15"/>
          <circle cx="86" cy="104" r="2" fill="#FACC15"/>
          <circle cx="98" cy="138" r="2.5" fill="#FACC15"/>
        `;
      } else if (sku === 'PZ-002') {
        // Pepperoni Diavola: spicy ventricina cups, chili flakes
        interior = `
          <circle cx="100" cy="100" r="76" fill="#B91C1C"/>
          <circle cx="100" cy="100" r="73" fill="#FBF5E5" opacity="0.6"/>
          <!-- Pepperoni cups -->
          <circle cx="72" cy="65" r="14" fill="#991B1B" stroke="#7F1D1D" stroke-width="2"/>
          <circle cx="128" cy="68" r="13.5" fill="#991B1B" stroke="#7F1D1D" stroke-width="2"/>
          <circle cx="100" cy="98" r="15" fill="#881337" stroke="#7F1D1D" stroke-width="2"/>
          <circle cx="68" cy="118" r="13" fill="#991B1B" stroke="#7F1D1D" stroke-width="2"/>
          <circle cx="132" cy="122" r="14" fill="#991B1B" stroke="#7F1D1D" stroke-width="2"/>
          <circle cx="102" cy="52" r="11" fill="#991B1B" stroke="#7F1D1D" stroke-width="1.8"/>
          <circle cx="100" cy="142" r="11" fill="#881337" stroke="#7F1D1D" stroke-width="1.8"/>
          <!-- Chili flakes -->
          <path d="M85 92 L88 95 L84 96 Z" fill="#DC2626"/>
          <path d="M115 84 L119 86 L116 89 Z" fill="#DC2626"/>
          <path d="M92 124 L96 126 L93 129 Z" fill="#DC2626"/>
        `;
      } else if (sku === 'PZ-003') {
        // Quattro Formaggi: White bianca base, Gorgonzola Dolce DOP veins, Fontina, Grana Padano
        interior = `
          <circle cx="100" cy="100" r="76" fill="#FAF6EA"/>
          <!-- Melted fontina pools -->
          <ellipse cx="85" cy="80" rx="28" ry="20" fill="#FDE68A" opacity="0.8"/>
          <ellipse cx="120" cy="118" rx="26" ry="22" fill="#FDE68A" opacity="0.8"/>
          <!-- Gorgonzola veins -->
          <path d="M68 68 Q78 80 88 74 Q98 70 102 82" stroke="#38BDF8" stroke-width="3" fill="none" stroke-linecap="round"/>
          <path d="M110 88 Q124 95 132 86 Q140 80 138 98" stroke="#38BDF8" stroke-width="3" fill="none" stroke-linecap="round"/>
          <path d="M78 122 Q92 130 98 120 Q106 112 118 126" stroke="#38BDF8" stroke-width="3.5" fill="none" stroke-linecap="round"/>
          <!-- Grana Padano flakes -->
          <rect x="74" y="96" width="12" height="6" rx="1.5" fill="#FEF3C7" transform="rotate(18 74 96)"/>
          <rect x="114" y="68" width="14" height="7" rx="1.5" fill="#FEF3C7" transform="rotate(-24 114 68)"/>
          <rect x="96" y="106" width="11" height="5" rx="1.5" fill="#FEF3C7" transform="rotate(42 96 106)"/>
          <!-- Black pepper -->
          <circle cx="70" cy="84" r="1.5" fill="#292524"/>
          <circle cx="130" cy="104" r="1.5" fill="#292524"/>
          <circle cx="100" cy="74" r="1.5" fill="#292524"/>
          <circle cx="108" cy="136" r="1.5" fill="#292524"/>
        `;
      } else if (sku === 'PZ-004') {
        // Prosciutto e Rucola: tomato base, melted cheese, folded crudo ribbons, fresh arugula
        interior = `
          <circle cx="100" cy="100" r="76" fill="#C22026"/>
          <circle cx="100" cy="100" r="72" fill="#FDF8ED" opacity="0.75"/>
          <!-- Folded Prosciutto ribbons -->
          <path d="M58 84 C52 70 82 62 90 76 C96 86 64 94 58 84 Z" fill="#F43F5E" stroke="#BE123C" stroke-width="1.5"/>
          <path d="M108 66 C124 54 142 74 130 88 C120 98 100 76 108 66 Z" fill="#E11D48" stroke="#9F1239" stroke-width="1.5"/>
          <path d="M82 112 C74 98 104 92 118 106 C126 118 92 126 82 112 Z" fill="#F43F5E" stroke="#BE123C" stroke-width="1.5"/>
          <path d="M122 108 C136 118 144 140 126 142 C112 144 114 122 122 108 Z" fill="#E11D48" stroke="#9F1239" stroke-width="1.5"/>
          <!-- Arugula leaves -->
          <path d="M68 62 C74 50 82 56 80 66 C76 72 64 68 68 62 Z" fill="#16A34A"/>
          <path d="M136 78 C144 70 148 82 140 88 C134 92 130 84 136 78 Z" fill="#22C55E"/>
          <path d="M72 128 C64 120 74 110 80 118 C84 124 78 132 72 128 Z" fill="#16A34A"/>
          <path d="M102 88 C108 78 116 84 112 92 C108 96 98 94 102 88 Z" fill="#22C55E"/>
          <!-- Parmesan curls -->
          <rect x="92" y="76" width="14" height="4" rx="2" fill="#FEF3C7" transform="rotate(32 92 76)"/>
          <rect x="110" y="122" width="16" height="4" rx="2" fill="#FEF3C7" transform="rotate(-18 110 122)"/>
        `;
      } else if (sku === 'PZ-005') {
        // Truffle Forest: black truffle crema, forest mushrooms (porcini, champignons), thyme
        interior = `
          <circle cx="100" cy="100" r="76" fill="#44403C"/>
          <circle cx="100" cy="100" r="72" fill="#E7E5E4" opacity="0.45"/>
          <!-- Mushroom caps & stems -->
          <g transform="translate(62,60)">
            <ellipse cx="14" cy="10" rx="14" ry="9" fill="#78716C"/>
            <rect x="10" y="10" width="8" height="10" rx="2" fill="#A8A29E"/>
          </g>
          <g transform="translate(112,65)">
            <ellipse cx="14" cy="10" rx="15" ry="9.5" fill="#57534E"/>
            <rect x="10" y="10" width="8" height="9" rx="2" fill="#A8A29E"/>
          </g>
          <g transform="translate(86,104)">
            <ellipse cx="16" cy="11" rx="16" ry="10" fill="#78716C"/>
            <rect x="12" y="11" width="8" height="11" rx="2" fill="#D6D3D1"/>
          </g>
          <g transform="translate(56,112)">
            <ellipse cx="12" cy="8" rx="13" ry="8" fill="#57534E"/>
            <rect x="9" y="8" width="6" height="8" rx="2" fill="#A8A29E"/>
          </g>
          <g transform="translate(126,116)">
            <ellipse cx="12" cy="8" rx="12" ry="7.5" fill="#78716C"/>
            <rect x="9" y="8" width="6" height="8" rx="2" fill="#D6D3D1"/>
          </g>
          <!-- Thyme sprigs -->
          <path d="M78 98 Q88 92 94 96" stroke="#84CC16" stroke-width="2" fill="none"/>
          <circle cx="82" cy="94" r="2" fill="#65A30D"/>
          <circle cx="90" cy="93" r="2" fill="#65A30D"/>
          <path d="M116 88 Q124 100 120 108" stroke="#84CC16" stroke-width="2" fill="none"/>
          <circle cx="120" cy="94" r="2" fill="#65A30D"/>
          <circle cx="122" cy="102" r="2" fill="#65A30D"/>
        `;
      } else if (sku === 'PZ-006') {
        // Carbonara Al Forno: yolk-pecorino crema, guanciale cubes, crushed black pepper
        interior = `
          <circle cx="100" cy="100" r="76" fill="#FDE047"/>
          <circle cx="100" cy="100" r="70" fill="#FEF9C3" opacity="0.6"/>
          <!-- Browned crispy guanciale cubes -->
          <rect x="68" y="66" width="12" height="10" rx="2" fill="#881337" stroke="#4C0519" stroke-width="1.5"/>
          <rect x="116" y="62" width="13" height="11" rx="2" fill="#9F1239" stroke="#4C0519" stroke-width="1.5"/>
          <rect x="94" y="92" width="14" height="12" rx="2" fill="#881337" stroke="#4C0519" stroke-width="1.5"/>
          <rect x="64" y="116" width="13" height="10" rx="2" fill="#9F1239" stroke="#4C0519" stroke-width="1.5"/>
          <rect x="122" y="112" width="12" height="11" rx="2" fill="#881337" stroke="#4C0519" stroke-width="1.5"/>
          <rect x="98" y="136" width="12" height="10" rx="2" fill="#9F1239" stroke="#4C0519" stroke-width="1.5"/>
          <!-- Pecorino flakes & black pepper -->
          <circle cx="82" cy="88" r="1.8" fill="#1C1917"/>
          <circle cx="112" cy="80" r="1.8" fill="#1C1917"/>
          <circle cx="88" cy="120" r="1.8" fill="#1C1917"/>
          <circle cx="118" cy="132" r="1.8" fill="#1C1917"/>
          <circle cx="104" cy="74" r="1.8" fill="#1C1917"/>
          <circle cx="78" cy="136" r="1.8" fill="#1C1917"/>
        `;
      } else if (sku === 'PZ-007') {
        // Mediterranean Vegan: tomato sugo, artichokes, Kalamata olives, sun-dried tomatoes, oregano
        interior = `
          <circle cx="100" cy="100" r="76" fill="#B91C1C"/>
          <circle cx="100" cy="100" r="72" fill="#FEF2F2" opacity="0.3"/>
          <!-- Artichoke quarters -->
          <path d="M64 74 C60 60 76 56 82 70 C84 80 68 84 64 74 Z" fill="#84CC16" stroke="#4D7C0F" stroke-width="1.5"/>
          <path d="M124 70 C134 58 144 72 136 84 C128 92 118 80 124 70 Z" fill="#84CC16" stroke="#4D7C0F" stroke-width="1.5"/>
          <path d="M78 126 C70 114 88 106 94 120 C96 130 84 136 78 126 Z" fill="#84CC16" stroke="#4D7C0F" stroke-width="1.5"/>
          <!-- Kalamata olives -->
          <ellipse cx="100" cy="80" rx="8" ry="6" fill="#1C1917"/>
          <circle cx="100" cy="80" r="2.5" fill="#C22026"/>
          <ellipse cx="128" cy="118" rx="8" ry="6" fill="#1C1917"/>
          <circle cx="128" cy="118" r="2.5" fill="#C22026"/>
          <ellipse cx="64" cy="108" rx="7.5" ry="5.5" fill="#1C1917"/>
          <circle cx="64" cy="108" r="2" fill="#C22026"/>
          <!-- Sun-dried tomatoes -->
          <ellipse cx="98" cy="112" rx="10" ry="5" fill="#7F1D1D" transform="rotate(-15 98 112)"/>
          <ellipse cx="112" cy="138" rx="9" ry="4.5" fill="#7F1D1D" transform="rotate(25 112 138)"/>
        `;
      } else if (sku === 'PZ-008') {
        // Seafood with Prawns and Genovese Pesto: pink tiger prawns, emerald pesto, cherry tomatoes
        interior = `
          <circle cx="100" cy="100" r="76" fill="#FDF8ED"/>
          <!-- Pesto swirls -->
          <path d="M68 76 Q84 64 96 82 Q108 100 128 88" stroke="#15803D" stroke-width="4.5" fill="none" stroke-linecap="round"/>
          <path d="M74 118 Q92 134 112 118 Q126 106 138 126" stroke="#15803D" stroke-width="4.5" fill="none" stroke-linecap="round"/>
          <!-- Tiger Prawns (curved pink shapes with tails) -->
          <path d="M76 68 C70 54 94 48 98 62 C102 74 84 78 76 68 Z" fill="#FB7185" stroke="#E11D48" stroke-width="1.8"/>
          <path d="M122 72 C134 60 148 76 136 90 C124 100 114 82 122 72 Z" fill="#FB7185" stroke="#E11D48" stroke-width="1.8"/>
          <path d="M84 114 C74 102 98 96 108 108 C116 118 92 126 84 114 Z" fill="#FB7185" stroke="#E11D48" stroke-width="1.8"/>
          <!-- Datterini cherry tomato halves -->
          <circle cx="64" cy="98" r="7" fill="#EF4444"/>
          <circle cx="132" cy="108" r="7" fill="#EF4444"/>
          <circle cx="104" cy="134" r="7.5" fill="#EF4444"/>
          <!-- Lemon zest curls -->
          <path d="M88 88 Q94 84 92 92" stroke="#FACC15" stroke-width="1.5" fill="none"/>
          <path d="M118 104 Q124 102 122 108" stroke="#FACC15" stroke-width="1.5" fill="none"/>
        `;
      } else if (sku === 'PZ-009') {
        // BBQ Pollo Affumicato: smoky BBQ glaze swirl, smoked chicken strips, red onion rings, corn
        interior = `
          <circle cx="100" cy="100" r="76" fill="#FBF5E5"/>
          <!-- BBQ sauce spiral -->
          <path d="M64 78 Q92 56 126 72 Q144 94 122 120 Q94 142 74 118" stroke="#7F1D1D" stroke-width="5" fill="none" stroke-linecap="round"/>
          <!-- Smoked chicken strips -->
          <rect x="72" y="70" width="18" height="7" rx="3" fill="#FDBA74" stroke="#EA580C" stroke-width="1.2" transform="rotate(15 72 70)"/>
          <rect x="114" y="68" width="19" height="7.5" rx="3" fill="#FDBA74" stroke="#EA580C" stroke-width="1.2" transform="rotate(-20 114 68)"/>
          <rect x="88" y="106" width="20" height="8" rx="3.5" fill="#FDBA74" stroke="#EA580C" stroke-width="1.2" transform="rotate(35 88 106)"/>
          <rect x="62" y="112" width="16" height="7" rx="3" fill="#FDBA74" stroke="#EA580C" stroke-width="1.2" transform="rotate(-15 62 112)"/>
          <!-- Red onion rings -->
          <circle cx="94" cy="74" r="10" stroke="#C084FC" stroke-width="2" fill="none"/>
          <circle cx="126" cy="112" r="11" stroke="#C084FC" stroke-width="2" fill="none"/>
          <circle cx="76" cy="130" r="9" stroke="#C084FC" stroke-width="2" fill="none"/>
          <!-- Sweetcorn -->
          <circle cx="86" cy="94" r="2.5" fill="#FACC15"/>
          <circle cx="110" cy="90" r="2.5" fill="#FACC15"/>
          <circle cx="104" cy="128" r="2.5" fill="#FACC15"/>
        `;
      }

      return `
        <svg width="${size}" height="${size}" viewBox="0 0 200 200" fill="none" xmlns="http://www.w3.org/2000/svg" class="drop-shadow-md select-none pointer-events-none">
          ${crust}
          ${interior}
        </svg>
      `;
    }

    // -------------------------------------------------------------------------
    // 4. Application State Management
    // -------------------------------------------------------------------------
    let currentUser = null;
    let userProfileDetails = null;
    let menu = [];
    let allPizzasAdmin = [];
    let sizes = [];
    let promotions = [];
    let orders = [];
    let cart = [];
    let bonusToSpend = 0.00;
    let selectedSizes = {};
    let currentCategory = 'Все';
    let trackedOrderNumber = sessionStorage.getItem('crosta_tracking') || '';
    let currentStaffFilter = 'All';
    let currentTheme = document.documentElement.dataset.theme;
    let activePromo = null;
    let pendingCancelOrderId = null;
    let ingredients = [];
    let trackedOrder = null;
    let editingPizzaId = null;

    // Detail View State
    let currentDetailPizza = null;
    let currentDetailSizeId = null;
    let currentDetailQty = 1;
    let selectedDetailToppings = {};
    let selectedDetailRemovals = {};

    const STATUS_META = {
      New: { label: 'Новый заказ', cls: 'status-badge-New', step: 1 },
      Preparing: { label: 'Подготовка теста', cls: 'status-badge-Preparing', step: 2 },
      Baking: { label: 'В печи', cls: 'status-badge-Baking', step: 3 },
      ReadyForPickup: { label: 'Готов к выдаче', cls: 'status-badge-OutForDelivery', step: 4 },
      OutForDelivery: { label: 'У курьера', cls: 'status-badge-OutForDelivery', step: 4 },
      Delivered: { label: 'Выполнен', cls: 'status-badge-Delivered', step: 5 },
      Cancelled: { label: 'Отменён', cls: 'status-badge-Cancelled', step: 0 }
    };

    const NEXT_STEP = {
      New: { next: 'Preparing', label: 'Принять на кухню' },
      Preparing: { next: 'Baking', label: 'Отправить в печь' },
      Baking: { next: 'OutForDelivery', label: 'Передать курьеру' },
      OutForDelivery: { next: 'Delivered', label: 'Подтвердить доставку' },
      ReadyForPickup: { next: 'Delivered', label: 'Подтвердить выдачу' }
    };

    const NUTRITION_MAP = {
      'PZ-001': { kcal: 740, p: 28, f: 22, c: 104 },
      'PZ-002': { kcal: 920, p: 38, f: 42, c: 98 },
      'PZ-003': { kcal: 980, p: 44, f: 48, c: 94 },
      'PZ-004': { kcal: 840, p: 42, f: 28, c: 102 },
      'PZ-005': { kcal: 860, p: 30, f: 34, c: 106 },
      'PZ-006': { kcal: 960, p: 40, f: 46, c: 96 },
      'PZ-007': { kcal: 690, p: 22, f: 18, c: 110 },
      'PZ-008': { kcal: 810, p: 36, f: 26, c: 106 },
      'PZ-009': { kcal: 890, p: 44, f: 32, c: 104 }
    };

    const REVIEWS_DATA = {
      'PZ-001': [
        { author: 'Маттео Л.', city: 'Неаполь', rating: 5, text: 'Идеальное неаполитанское тесто, нежное и с правильными леопардовыми подпалинами. Соус из Сан-Марцано бесподобен.' },
        { author: 'Анна В.', city: 'Милан', rating: 5, text: 'Классика, которая никогда не подводит. Базилик свежайший.' }
      ],
      'PZ-002': [
        { author: 'Лука Р.', city: 'Рим', rating: 5, text: 'Отличная пикантность салями вентричина! Корочка хрустит, сыр тянется великолепно.' },
        { author: 'Сергей К.', city: 'Берлин', rating: 5, text: 'Любимая острая пицца в городе. Перчик чили добавляет благородный огонь.' }
      ],
      'PZ-003': [
        { author: 'Джулия Б.', city: 'Флоренция', rating: 5, text: 'Горгонзола Dolce DOP даёт невероятно сливочный и нежный вкус. Идеальный баланс сыров.' },
        { author: 'Марк Ш.', city: 'Вена', rating: 5, text: 'Без томатов, чистая сырная симфония. Черный перец подчеркивает грана падано.' }
      ],
      'PZ-004': [
        { author: 'Давид М.', city: 'Кишинёв', rating: 5, text: 'Прошутто высочайшего качества, не пересушенное в печи, а добавленное свежим со свежей рукколой.' },
        { author: 'Клаудия Ф.', city: 'Болонья', rating: 5, text: 'Пармская ветчина и лепестки пармезана 24 месяца — восторг.' }
      ],
      'PZ-005': [
        { author: 'Паоло М.', city: 'Турин', rating: 5, text: 'Аромат трюфеля чувствуется сразу, как только открываешь коробку. Лесные грибы сочные.' }
      ],
      'PZ-006': [
        { author: 'Фабио К.', city: 'Рим', rating: 5, text: 'Настоящий гуанчале и правильный яично-пекорино крем. Никаких сливок, римский канон!' }
      ],
      'PZ-007': [
        { author: 'Елена С.', city: 'Прага', rating: 5, text: 'Прекрасная веганская пицца. Артишоки и оливки каламата создают настоящий средиземноморский вкус.' }
      ],
      'PZ-008': [
        { author: 'Винченцо Т.', city: 'Генуя', rating: 5, text: 'Песто действительно генуэзский, а креветки нежные и сочные. Цедра лимона освежает.' }
      ],
      'PZ-009': [
        { author: 'Алекс В.', city: 'Бухарест', rating: 5, text: 'Сочный копченый цыпленок и тонкий красный лук. Отличный выбор для сытного ужина.' }
      ]
    };

    // -------------------------------------------------------------------------
    // 5. Theme Management
    // -------------------------------------------------------------------------
    const ICON_SPRITE = '/icons/neat-icons-free/crosta.svg?v=1';

    function uiIcon(name, size = 18, extra = '') {
      return `<svg class="ui-icon ${extra}" width="${size}" height="${size}" aria-hidden="true" focusable="false"><use href="${ICON_SPRITE}#${name}"></use></svg>`;
    }

    function initTheme() {
      const dark = currentTheme === 'dark';
      document.documentElement.dataset.theme = currentTheme;
      document.querySelectorAll('.theme-icon-slot').forEach(icon => {
        icon.querySelector('use').setAttribute('href', ICON_SPRITE + (dark ? '#sun' : '#moon'));
        const button = icon.closest('button');
        button.setAttribute('aria-pressed', String(dark));
        button.title = dark ? 'Включить светлую тему' : 'Включить тёмную тему';
      });
    }

    function toggleTheme() {
      currentTheme = currentTheme === 'dark' ? 'light' : 'dark';
      initTheme();
      try { localStorage.setItem('crosta_theme', currentTheme); } catch {}
    }

    // -------------------------------------------------------------------------
    // 6. Toast Notifications
    // -------------------------------------------------------------------------
    function showToast(message, type = 'success') {
      const container = document.getElementById('toast-container');
      const el = document.createElement('div');
      const colors = type === 'error'
        ? 'bg-brand-700 text-white border-red-800'
        : 'bg-surface text-textPrimary border-borderSubtle shadow-xl';
      el.className = `toast-item pointer-events-auto px-4 py-3 rounded-xl border text-xs sm:text-sm font-medium ${colors}`;
      el.textContent = message;
      container.appendChild(el);
      setTimeout(() => {
        el.classList.add('exiting');
        setTimeout(() => el.remove(), 350);
      }, 3600);
    }

    // -------------------------------------------------------------------------
    // 7. Initial Data Loading
    // -------------------------------------------------------------------------
    function updateActiveBadge() {
      const activeCount = orders.filter(o => !['Delivered', 'Cancelled'].includes(o.status)).length;
      const badge = document.getElementById('active-orders-badge');
      if (badge) badge.textContent = activeCount;
    }

    // -------------------------------------------------------------------------
    // 8. Routing (Hash & View Switcher)
    // -------------------------------------------------------------------------
    window.addEventListener('hashchange', handleRouting);

    function handleRouting() {
      const hash = window.location.hash || '#/';
      if (hash.startsWith('#/pizza/')) {
        const sku = hash.replace('#/pizza/', '').trim();
        openProductDetailBySku(sku);
      } else if (hash.startsWith('#track=')) {
        findTrackedOrder(hash.slice(7), true);
      } else if (/^#reset=[0-9a-f]{64}$/i.test(hash)) {
        openReset(hash.slice(7));
      } else if (hash === '#/track') {
        switchView('track', false);
      } else if (hash === '#/profile') {
        switchView('profile', false);
      } else if (hash === '#/staff') {
        switchView('staff', false);
      } else {
        switchView('store', false);
      }
    }

    function navigateToCatalog() {
      window.location.hash = '#/';
    }

    function switchView(view, updateHash = true) {
      window.scrollTo(0, 0);
      if (view === 'staff' && !isStaff()) view = 'store';
      const isReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      if (updateHash) {
        if (view === 'store') window.location.hash = '#/';
        else if (view === 'track') window.location.hash = '#/track';
        else if (view === 'profile') window.location.hash = '#/profile';
        else if (view === 'staff') window.location.hash = '#/staff';
      }

      const allViews = ['store', 'product-detail', 'track', 'profile', 'staff'];
      allViews.forEach(v => {
        const sec = document.getElementById(`view-${v}`);
        if (sec) {
          const isTarget = v === view;
          sec.classList.toggle('hidden', !isTarget);
          if (isTarget && !isReduced) {
            sec.getAnimations().forEach(animation => animation.cancel());
            sec.animate([{ opacity: .6, transform: 'translateY(4px)' }, { opacity: 1, transform: 'none' }],
              { duration: 160, easing: 'ease-out' });
          }
        }
      });

      // Update Nav buttons
      ['store', 'track', 'staff'].forEach(v => {
        const tab = document.getElementById(`tab-${v}`);
        if (tab) {
          const isSel = v === view || (view === 'product-detail' && v === 'store');
          if (isSel) {
            tab.classList.add('font-semibold', 'text-textPrimary');
            tab.classList.remove('font-medium', 'text-textSecondary');
          } else {
            tab.classList.remove('font-semibold', 'text-textPrimary');
            tab.classList.add('font-medium', 'text-textSecondary');
          }
        }
      });

      updateElasticNavPill(view === 'product-detail' ? 'store' : view);

      if (view === 'track') { renderTracking(); refreshTracking(); }
      if (view === 'profile') renderProfileView();
      if (view === 'staff') refreshStaff();
    }

    function updateElasticNavPill(activeView) {
      const targetBtn = document.getElementById(`tab-${activeView}`);
      const pill = document.getElementById('nav-elastic-pill');
      if (!targetBtn || !pill) return;

      const offsetL = targetBtn.offsetLeft;
      const width = targetBtn.offsetWidth;
      const height = targetBtn.offsetHeight;

      pill.style.transform = `translateX(${offsetL}px)`;
      pill.style.width = `${width}px`;
      pill.style.height = `${height}px`;
    }

    // -------------------------------------------------------------------------
    // 9. Command Search (⌘K / Ctrl+K)
    // -------------------------------------------------------------------------
    document.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        navigateToCatalog();
        setTimeout(() => {
          const input = document.getElementById('search-input');
          if (input) { input.focus(); input.select(); }
        }, 50);
      } else if (e.key === 'Tab') {
        const cartPanel = document.getElementById('cart-drawer-panel');
        const authModal = document.getElementById('auth-modal');
        const active = document.querySelector('dialog[open]') ? null : !authModal.classList.contains('hidden') ? authModal : !cartPanel.inert ? cartPanel : null;
        if (!active) return;
        const controls = [...active.querySelectorAll('button:not(:disabled), input:not(:disabled), select:not(:disabled), a[href]')]
          .filter(node => node.getClientRects().length && node.tabIndex >= 0);
        const first = controls[0], last = controls.at(-1);
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); }
        if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
      } else if (e.key === 'Escape' && !document.querySelector('dialog[open]')) {
        closeCartDrawer();
        closeAuthModal();
        closeCancelModal();
      }
    });

    // -------------------------------------------------------------------------
    // 10. Slide-over Cart Drawer Management
    // -------------------------------------------------------------------------
    let previousCartFocus;
    function openCartDrawer() {
      const drawer = document.getElementById('cart-drawer');
      const backdrop = document.getElementById('cart-drawer-backdrop');
      const panel = document.getElementById('cart-drawer-panel');

      if (panel.inert) previousCartFocus = document.activeElement;
      panel.inert = false;
      drawer.classList.remove('pointer-events-none');
      backdrop.classList.remove('opacity-0', 'pointer-events-none');
      backdrop.classList.add('opacity-100', 'pointer-events-auto');
      panel.classList.remove('translate-x-full');
      panel.classList.add('translate-x-0');
      renderCart();
      panel.querySelector('button').focus({ preventScroll: true });
    }

    function closeCartDrawer() {
      const drawer = document.getElementById('cart-drawer');
      const backdrop = document.getElementById('cart-drawer-backdrop');
      const panel = document.getElementById('cart-drawer-panel');

      if (panel.inert) return;
      const restoreFocus = panel.contains(document.activeElement);
      panel.inert = true;
      if (restoreFocus) previousCartFocus?.focus({ preventScroll: true });
      panel.classList.remove('translate-x-0');
      panel.classList.add('translate-x-full');
      backdrop.classList.remove('opacity-100', 'pointer-events-auto');
      backdrop.classList.add('opacity-0', 'pointer-events-none');
      setTimeout(() => {
        if (panel.inert) drawer.classList.add('pointer-events-none');
      }, 300);
    }

    // -------------------------------------------------------------------------
    // 11. Promotions & Promo Codes
    // -------------------------------------------------------------------------
    function renderPromotions() {
      const container = document.getElementById('promotions-grid');
      if (!promotions || promotions.length === 0) {
        container.innerHTML = '';
        return;
      }
      container.innerHTML = promotions.map(pr => `
        <button type="button" onclick="clickPromotionById(${pr.id})"
          class="card-interactive cursor-pointer p-4 rounded-2xl border border-borderSubtle bg-surface flex flex-col justify-between gap-3 shadow-xs">
          <span class="block space-y-1.5">
            <span class="inline-block px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase tracking-wider bg-elevated text-brand-700 border border-borderSubtle">
              ${esc(pr.badge)}
            </span>
            <span class="block text-sm font-serif font-bold text-textPrimary leading-snug">${esc(pr.title)}</span>
            <span class="block text-xs text-textSecondary leading-relaxed">${esc(pr.subtitle)}</span>
          </span>
          <span class="flex w-full items-center justify-between gap-2 pt-2 border-t border-borderSubtle text-xs">
            ${pr.promoCode ? `<span class="font-mono text-[11px] font-semibold text-textPrimary bg-elevated px-2 py-0.5 rounded border border-borderSubtle">Код: ${pr.promoCode}</span>` : `<span class="text-[11px] text-textSecondary font-mono">Действует до ${pr.validUntil}</span>`}
            <span class="text-xs font-semibold text-brand-700 flex items-center gap-1">
              ${pr.promoCode ? "Применить" : "К меню"}
            </span>
          </span>
        </button>
      `).join('');
    }

    function clickPromotionCard(promoCode, category) {
      if (promoCode) {
        document.getElementById('promo-code-input').value = promoCode;
        applyPromo(promoCode);
      }
      if (category && category !== 'Все') {
        setCategory(category);
      }
      if (promoCode) openCartDrawer();
      else scrollToStoreSection('catalog');
    }

    function applyPromoFromInput() {
      const code = document.getElementById('promo-code-input').value.trim().toUpperCase();
      if (!code) {
        activePromo = null;
        document.getElementById('active-promo-badge').classList.add('hidden');
        document.getElementById('promo-msg').textContent = '';
        renderCart();
        return;
      }
      applyPromo(code);
    }

    function applyPromo(code) {
      activePromo = promotions.find(p => p.promoCode === code) || null;
      const badge = document.getElementById('active-promo-badge');
      badge.textContent = code;
      badge.classList.toggle('hidden', !activePromo);
      document.getElementById('promo-code-input').value = code;
      const message = document.getElementById('promo-msg');
      message.textContent = activePromo ? `Скидка ${activePromo.discountPercent}%${activePromo.targetCategory ? ' · ' + activePromo.targetCategory : ''}` : 'Промокод не найден или истёк.';
      message.classList.remove('hidden');
      renderCart();
    }

    // -------------------------------------------------------------------------
    // 12. Menu Catalog & In-Place Size Switching (Zero DOM Re-Render!)
    // -------------------------------------------------------------------------
    function setCategory(cat) {
      currentCategory = cat;
      document.querySelectorAll('.cat-btn').forEach(btn => {
        const active = btn.dataset.cat === cat;
        btn.setAttribute('aria-pressed', String(active));
        btn.className = active
          ? 'cat-btn px-3 py-1.5 rounded-lg text-xs font-semibold bg-textPrimary text-canvas shadow-xs'
          : 'cat-btn px-3 py-1.5 rounded-lg text-xs font-medium bg-elevated text-textPrimary hover:border-textSecondary border border-borderSubtle';
      });
      renderMenu();
    }

    // In-place size toggle: updates only the specific card without re-rendering the whole catalog!
    function selectPizzaSize(pizzaId, sizeId) {
      selectedSizes[pizzaId] = sizeId;
      const card = document.querySelector(`article[data-pizza-id="${pizzaId}"]`);
      if (!card) return;
      const pizza = menu.find(p => p.id === pizzaId);
      const size = sizes.find(s => s.id === sizeId);
      if (!pizza || !size) return;

      // 1. Update active states of size buttons inside card
      card.querySelectorAll('.pizza-size-btn').forEach(btn => {
        const isSel = Number(btn.dataset.sizeId) === sizeId;
        btn.className = `pizza-size-btn flex-1 py-1 px-1.5 rounded-md text-xs font-medium border transition ${
          isSel
            ? 'bg-textPrimary text-canvas border-textPrimary shadow-xs font-bold'
            : 'bg-elevated text-textPrimary border-borderSubtle hover:border-textSecondary'
        }`;
      });

      // 2. Update price in-place
      const priceEl = card.querySelector('.pizza-price-val');
      if (priceEl) {
        const newPrice = cartUnit(pizza, sizeId).toFixed(2);
        priceEl.textContent = `€${newPrice}`;
        if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
          priceEl.getAnimations().forEach(animation => animation.cancel());
          priceEl.animate([{ opacity: .5 }, { opacity: 1 }], { duration: 160, easing: 'ease-out' });
        }
      }

      // 3. Update weight in-place
      const weightEl = card.querySelector('.pizza-weight-val');
      if (weightEl) {
        weightEl.textContent = `${size.weightGrams} г`;
      }
    }

    function getEUAllergenBadges(pizza) {
      const ing = (pizza.ingredients + ' ' + pizza.name).toLowerCase();
      const list = [{ code: 'Глютен', label: 'Глютен', title: 'Пшеничная мука Tipo 00' }];

      if (ing.includes('моцарелл') || ing.includes('fior di latte') || ing.includes('сыр') ||
          ing.includes('пармезан') || ing.includes('горгонзол') || ing.includes('сливк') || ing.includes('пекорино')) {
        list.push({ code: 'Лактоза', label: 'Лактоза', title: 'Молочные продукты / сыр' });
      }

      if (ing.includes('орех') || ing.includes('песто')) {
        list.push({ code: 'Орехи', label: 'Орехи', title: 'Орехи / кедровые семена' });
      }

      if (ing.includes('кревет') || ing.includes('морепродукт')) {
        list.push({ code: 'Морепродукты', label: 'Морепродукты', title: 'Рыба и ракообразные' });
      }

      return list.map(a =>
        `<span title="${a.title}" class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium bg-elevated text-textSecondary border border-borderSubtle cursor-help">
          ${uiIcon("alert-circle", 12)} ${a.label}
        </span>`
      ).join('');
    }

    function renderMenu() {
      const grid = document.getElementById('menu-grid');
      const query = document.getElementById('search-input').value.trim().toLowerCase();

      const filterSize = Number(document.getElementById('filter-size').value);
      const filterIngredient = Number(document.getElementById('filter-ingredient').value);
      const filtered = menu.filter(p => {
        const matchCat = currentCategory === 'Все' || p.category === currentCategory;
        const matchSearch = !query || p.name.toLowerCase().includes(query) || p.ingredients.toLowerCase().includes(query);
        return matchCat && matchSearch && (!filterSize || p.sizeIds.includes(filterSize)) && (!filterIngredient || p.ingredientIds.includes(filterIngredient));
      });

      document.getElementById('menu-result-count').textContent = 'Позиций: ' + filtered.length;
      if (filtered.length === 0) {
        grid.innerHTML = `<div class="col-span-full bg-surface border border-borderSubtle rounded-2xl p-10 text-center">
          <p class="text-base font-serif font-bold text-textPrimary">Пиццы не нашлись</p>
          <p class="text-xs text-textSecondary mt-1">Сбросьте фильтры или попробуйте другое название.</p>
        </div>`;
        return;
      }

      grid.innerHTML = filtered.map(p => {
        const options = sizes.filter(s => p.sizeIds.includes(s.id));
        const activeSizeId = filterSize || selectedSizes[p.id] || preferredSize(p);
        selectedSizes[p.id] = activeSizeId;
        const activeSize = sizes.find(s => s.id === activeSizeId) || sizes[0];
        const price = cartUnit(p, activeSizeId).toFixed(2);
        const allergensHtml = getEUAllergenBadges(p);
        const svgIllustration = pizzaPhoto(p, true);

        const sizeButtons = options.map(s => {
          const isSel = s.id === activeSizeId;
          return `<button type="button" data-size-id="${s.id}" onclick="selectPizzaSize(${p.id}, ${s.id})"
            class="pizza-size-btn flex-1 py-1 px-1.5 rounded-md text-xs font-medium border transition ${
              isSel ? 'bg-textPrimary text-canvas border-textPrimary shadow-xs font-bold' : 'bg-elevated text-textPrimary border-borderSubtle hover:border-textSecondary'
            }">
            ${s.diameterCm} см
          </button>`;
        }).join('');

        return `
          <article data-pizza-id="${p.id}" class="card-interactive bg-surface border border-borderSubtle rounded-2xl p-5 flex flex-col justify-between gap-4 shadow-xs">
            <div class="space-y-3">

              <!-- Pizza Illustration Header -->
              <div class="menu-photo relative rounded-xl border border-borderSubtle overflow-hidden cursor-pointer group"
                onclick="window.location.hash='#/pizza/${p.sku}'">
                <div class="transform group-hover:scale-105 transition-transform duration-300">
                  ${svgIllustration}
                </div>
                <div class="absolute top-2.5 right-2.5">
                  <span class="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-surface/90 text-textSecondary border border-borderSubtle shadow-xs">
                    ${esc(p.dietaryTag)}
                  </span>
                </div>
              </div>

              <!-- Title & SKU -->
              <div>
                <span class="font-mono text-[10px] text-textSecondary uppercase tracking-wider">${p.sku} · ${esc(p.category)}</span>
                <h3 class="text-lg font-serif font-bold text-textPrimary leading-snug hover:text-brand-700 transition cursor-pointer"
                  onclick="window.location.hash='#/pizza/${p.sku}'">
                  ${esc(p.name)}
                </h3>
              </div>

              <p class="text-xs text-textSecondary leading-relaxed">${esc(p.description)}</p>
              <p class="text-xs text-textSecondary"><strong class="font-semibold text-textPrimary">Состав:</strong> ${esc(p.ingredients)}</p>

              <!-- EU Allergens Badges -->
              <div class="flex flex-wrap items-center gap-1 pt-1">
                <span class="text-[10px] text-textSecondary font-semibold mr-0.5">Аллергены:</span>
                ${allergensHtml}
              </div>

              <!-- Prep, Weight, Calories -->
              <div class="flex items-center gap-2 text-[11px] text-textSecondary font-mono pt-1">
                <span>~${p.prepMinutes} мин</span>
                <span>·</span>
                <span class="pizza-weight-val font-semibold">${activeSize ? activeSize.weightGrams : 500} г</span>
                <span>·</span>
                <span>${p.caloriesKcal} ккал</span>
              </div>
            </div>

            <!-- Size Selector & Price Action -->
            <div class="space-y-3 pt-3 border-t border-borderSubtle">
              <div class="flex items-center gap-1.5" role="group" aria-label="Выбор размера">
                ${sizeButtons}
              </div>
              <div class="flex items-center justify-between gap-3">
                <div>
                  <span class="text-[10px] text-textSecondary block">С НДС</span>
                  <span class="pizza-price-val font-mono text-xl font-bold text-textPrimary tabular-nums">€${price}</span>
                </div>
                <div class="flex items-center gap-2">
                  <button type="button" onclick="window.location.hash='#/pizza/${p.sku}'"
                    class="px-2.5 py-2 text-xs font-semibold rounded-lg bg-elevated hover:bg-canvas border border-borderSubtle text-textSecondary hover:text-textPrimary transition">
                    О рецепте
                  </button>
                  <button type="button" id="btn-add-${p.id}" onclick="addToCart(${p.id})"
                    class="px-3.5 py-2 bg-brand-700 hover:bg-brand-800 text-white text-xs sm:text-sm font-semibold rounded-lg transition shadow-sm flex items-center gap-1.5 active:scale-97">
                    <span>В корзину</span>
                  </button>
                </div>
              </div>
            </div>
          </article>
        `;
      }).join('');
    }

    // -------------------------------------------------------------------------
    // 13. Product Detail Page (#/pizza/:sku)
    // -------------------------------------------------------------------------
    function openProductDetailBySku(sku) {
      const pizza = menu.find(p => p.sku.toUpperCase() === sku.toUpperCase()) || allPizzasAdmin.find(p => p.sku.toUpperCase() === sku.toUpperCase());
      if (!pizza) {
        showToast(`Пицца ${sku} не найдена`, 'error');
        navigateToCatalog();
        return;
      }

      currentDetailPizza = pizza;
      currentDetailQty = 1;
      selectedDetailToppings = {};
      selectedDetailRemovals = {};
      currentDetailSizeId = selectedSizes[pizza.id] || preferredSize(pizza);

      document.getElementById('detail-sku').textContent = pizza.sku;
      document.getElementById('detail-name').textContent = pizza.name;
      document.getElementById('detail-desc').textContent = pizza.description;
      document.getElementById('detail-ingredients').textContent = pizza.ingredients;
      document.getElementById('detail-dietary').textContent = pizza.dietaryTag;
      document.getElementById('detail-category-badge').textContent = pizza.category;
      document.getElementById('detail-qty-val').textContent = '1';

      // Illustration
      document.getElementById('detail-illustration-slot').innerHTML = pizzaPhoto(pizza, false);

      // Allergens
      document.getElementById('detail-allergens').innerHTML = getEUAllergenBadges(pizza);

      // Nutrition
      const nut = NUTRITION_MAP[pizza.sku] || { kcal: pizza.caloriesKcal, p: 32, f: 28, c: 100 };
      document.getElementById('detail-nutrition').innerHTML = `
        <div class="bg-surface p-1.5 rounded border border-borderSubtle">
          <span class="block text-[9px] text-textSecondary">Ккал</span>
          <span class="font-bold text-textPrimary">${nut.kcal}</span>
        </div>
        <div class="bg-surface p-1.5 rounded border border-borderSubtle">
          <span class="block text-[9px] text-textSecondary">Белки</span>
          <span class="font-bold text-textPrimary">${nut.p}г</span>
        </div>
        <div class="bg-surface p-1.5 rounded border border-borderSubtle">
          <span class="block text-[9px] text-textSecondary">Жиры</span>
          <span class="font-bold text-textPrimary">${nut.f}г</span>
        </div>
        <div class="bg-surface p-1.5 rounded border border-borderSubtle">
          <span class="block text-[9px] text-textSecondary">Углеводы</span>
          <span class="font-bold text-textPrimary">${nut.c}г</span>
        </div>
      `;

      // Diameter options
      document.getElementById('detail-size-options').innerHTML = sizes.filter(s => pizza.sizeIds.includes(s.id)).map(s => {
        const isSel = s.id === currentDetailSizeId;
        return `
          <button type="button" data-detail-size="${s.id}" aria-pressed="${isSel}" onclick="setDetailSize(${s.id})"
            class="py-2 px-3 rounded-xl border text-xs text-center transition ${
              isSel
                ? 'bg-textPrimary text-canvas border-textPrimary shadow-xs font-bold'
                : 'bg-elevated text-textPrimary border-borderSubtle hover:border-textSecondary font-medium'
            }">
            <div class="font-bold">${s.diameterCm} см (${s.label.split(' ')[0]})</div>
            <div class="text-[10px] text-textSecondary font-mono mt-0.5">${s.weightGrams} г</div>
          </button>
        `;
      }).join('');

      populateCustomization(pizza);
      updateDetailPriceCalculation();
      renderDetailReviews(pizza.sku);
      switchView('product-detail', false);
    }

    function setDetailSize(sizeId) {
      currentDetailSizeId = sizeId;
      selectedSizes[currentDetailPizza.id] = sizeId;
      document.querySelectorAll('[data-detail-size]').forEach(button =>
        button.setAttribute('aria-pressed', String(Number(button.dataset.detailSize) === sizeId)));
      updateDetailPriceCalculation();
    }

    function changeDetailQty(delta) {
      currentDetailQty = Math.max(1, Math.min(20, currentDetailQty + delta));
      document.getElementById('detail-qty-val').textContent = currentDetailQty;
      updateDetailPriceCalculation();
    }

    function updateDetailPriceCalculation() {
      if (!currentDetailPizza) return;
      const unit = cartUnit(currentDetailPizza, currentDetailSizeId, Object.keys(selectedDetailToppings).map(Number));
      document.getElementById('detail-price-total').textContent = `€${(unit * currentDetailQty).toFixed(2)}`;
    }

    function addDetailToCart() {
      if (!currentDetailPizza) return;
      if (!addCartLine({ pizzaId: currentDetailPizza.id, sizeId: currentDetailSizeId, quantity: currentDetailQty,
        extraIngredientIds: Object.keys(selectedDetailToppings).map(Number),
        removedIngredientIds: Object.keys(selectedDetailRemovals).map(Number) })) return;
      showToast(`Добавлено: ${currentDetailPizza.name}`);
      openCartDrawer();
    }

    // Star Rating Helper & DesignBookmark Spring Component (https://designbookmark.com/motion#db-star-rating)
    // -------------------------------------------------------------------------
    function renderStarRatingSvgDisplay(score) {
      const rating = Math.max(1, Math.min(5, Math.round(score || 5)));
      const stars = Array.from({ length: 5 }, (_, i) =>
        uiIcon(i < rating ? 'star-solid' : 'star', 15, i < rating ? 'rating-solid' : 'rating-outline')).join('');
      return `<span class="inline-flex items-center gap-0.5" role="img" aria-label="${rating} из 5 звёзд">${stars}</span>`;
    }

    function initStarRatingComponent(container, options = {}) {
      if (!container) return null;
      container.innerHTML = '';

      const labels = options.labels || [
        'Выберите оценку',
        '1 · Не понравилось',
        '2 · Нормально',
        '3 · Хорошо',
        '4 · Вкусно',
        '5 · Закажу ещё'
      ];
      let currentRating = typeof options.initialRating === 'number' ? options.initialRating : 5;
      const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

      const frame = document.createElement('div');
      frame.className = 'db-star-frame';

      const row = document.createElement('div');
      row.className = 'db-star-row';

      const wordWrap = document.createElement('div');
      wordWrap.className = 'db-star-word';

      const col = document.createElement('div');
      col.className = 'db-star-col';
      col.innerHTML = labels.map(l => `<b>${l}</b>`).join('');
      wordWrap.appendChild(col);

      frame.appendChild(row);
      frame.appendChild(wordWrap);
      container.appendChild(frame);

      // Spring helper S(v, k, c)
      function S(v, k, c) {
        return { x: v, v: 0, t: v, k: k, c: c };
      }
      function step(s, dt) {
        const a = -s.k * (s.x - s.t) - s.c * s.v;
        s.v += a * dt;
        s.x += s.v * dt;
        return s.x;
      }

      const stars = [];
      const starEl = [];

      for (let i = 0; i < 5; i++) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'db-star-btn';
        btn.setAttribute('aria-label', `${i + 1} из 5 звёзд`);
        btn.setAttribute('aria-pressed', String(i + 1 === currentRating));
        btn.innerHTML = `<span class="rating-graphic">${uiIcon('star', 32, 'rating-outline')}${uiIcon('star-solid', 32, 'rating-solid')}</span>`;
        row.appendChild(btn);
        starEl.push({ graphic: btn.firstElementChild, fill: btn.querySelector('.rating-solid') });

        const initialFill = i < currentRating ? 1 : 0;
        stars.push({
          f: S(initialFill, 300, 24), // fill spring
          p: S(1, 520, 13)            // pop spring
        });

        btn.addEventListener('pointerenter', () => {
          preview(i + 1);
        });
        btn.addEventListener('click', () => {
          setRating(i + 1);
        });
      }

      row.addEventListener('pointerleave', () => {
        preview(currentRating);
      });

      const Wd = S(currentRating, 260, 22);

      let animRunning = false;
      let lastTime = performance.now();
      let settledFrames = 0;
      const previewTimers = [];

      function renderFrame() {
        for (let i = 0; i < 5; i++) {
          const s = stars[i];
          const el = starEl[i];
          el.fill.style.opacity = Math.max(0, Math.min(1, s.f.x)).toFixed(2);
          el.graphic.style.transform = `scale(${Math.max(0, s.p.x).toFixed(3)})`;
        }
        col.style.transform = `translateY(${(-20 * Wd.x).toFixed(2)}px)`;
      }

      function loop(now) {
        if (!animRunning) return;
        const dt = Math.min((now - lastTime) / 1000, 0.033);
        lastTime = now;

        let active = false;
        for (let i = 0; i < 5; i++) {
          const s = stars[i];
          step(s.f, dt);
          step(s.p, dt);
          if (Math.abs(s.f.x - s.f.t) > 0.002 || Math.abs(s.f.v) > 0.002) active = true;
          if (Math.abs(s.p.x - 1) > 0.002 || Math.abs(s.p.v) > 0.002) active = true;
        }

        step(Wd, dt);
        if (Math.abs(Wd.x - Wd.t) > 0.002 || Math.abs(Wd.v) > 0.002) active = true;

        renderFrame();

        if (!active) {
          settledFrames++;
          if (settledFrames > 8) {
            animRunning = false;
            for (let i = 0; i < 5; i++) {
              stars[i].f.x = stars[i].f.t;
              stars[i].f.v = 0;
              stars[i].p.x = 1;
              stars[i].p.v = 0;
            }
            Wd.x = Wd.t;
            Wd.v = 0;
            renderFrame();
            return;
          }
        } else {
          settledFrames = 0;
        }

        requestAnimationFrame(loop);
      }

      function startLoop() {
        settledFrames = 0;
        if (!animRunning) {
          animRunning = true;
          lastTime = performance.now();
          requestAnimationFrame(loop);
        }
      }

      function preview(val) {
        previewTimers.forEach(clearTimeout);
        previewTimers.length = 0;
        Wd.t = val;
        if (reducedMotion.matches) {
          animRunning = false;
          Wd.x = val;
          Wd.v = 0;
          stars.forEach((star, index) => {
            star.f.x = star.f.t = index < val ? 1 : 0;
            star.f.v = 0;
            star.p.x = 1;
            star.p.v = 0;
          });
          renderFrame();
          return;
        }
        for (let i = 0; i < 5; i++) {
          const s = stars[i];
          const fill = i < val ? 1 : 0;
          previewTimers.push(setTimeout(() => {
            s.f.t = fill;
            if (fill) {
              s.p.x = 0.72;
              s.p.v = 6.8;
            } else {
              s.p.x = 1;
              s.p.v = 0;
            }
            startLoop();
          }, i * 45));
        }
        startLoop();
      }

      function setRating(val) {
        currentRating = val;
        Array.from(row.children).forEach((button, index) =>
          button.setAttribute('aria-pressed', String(index + 1 === val)));
        preview(val);
        if (typeof options.onChange === 'function') {
          options.onChange(val);
        }
      }

      renderFrame();

      return {
        getRating: () => currentRating,
        setRating,
        preview
      };
    }

    function renderDetailReviews(sku) {
      const list = REVIEWS_DATA[sku] || REVIEWS_DATA['PZ-001'];
      document.getElementById('detail-reviews-list').innerHTML = list.map(r => `
        <div class="p-3.5 rounded-xl bg-elevated border border-borderSubtle space-y-1.5">
          <div class="flex items-center justify-between">
            <span class="font-bold text-textPrimary">${esc(r.author)} <span class="text-[10px] text-textSecondary font-normal">(${esc(r.city)})</span></span>
            ${renderStarRatingSvgDisplay(r.rating || 5)}
          </div>
          <p class="text-textSecondary leading-relaxed">${esc(r.text)}</p>
        </div>
      `).join('');
    }

    let detailStarRatingInstance = null;
    let detailReviewStars = 5;

    function toggleReviewForm() {
      const form = document.getElementById('detail-review-form');
      if (!form) return;
      const isHidden = form.classList.toggle('hidden');
      if (!isHidden) {
        const slot = document.getElementById('detail-star-rating-slot');
        if (slot) {
          detailStarRatingInstance = initStarRatingComponent(slot, {
            initialRating: detailReviewStars,
            onChange: (r) => {
              detailReviewStars = r;
            }
          });
        }
        const ta = document.getElementById('detail-review-input');
        if (ta) ta.focus();
      }
    }

    function submitDetailReview() {
      const text = document.getElementById('detail-review-input').value.trim();
      if (!text) {
        showToast('Добавьте пару слов к оценке.', 'error');
        return;
      }
      const reviewsContainer = document.getElementById('detail-reviews-list');
      const author = currentUser ? currentUser.fullName : 'Гость ресторана';
      const rating = detailStarRatingInstance ? detailStarRatingInstance.getRating() : detailReviewStars;
      const starsHtml = renderStarRatingSvgDisplay(rating);

      reviewsContainer.insertAdjacentHTML('afterbegin', `
        <div class="p-4 rounded-xl bg-elevated border border-brand-700/40 space-y-2 shadow-xs transition-all animate-fadeIn">
          <div class="flex items-center justify-between">
            <span class="font-bold text-textPrimary">${esc(author)} <span class="text-[10px] text-brand-700 font-semibold">(Только что)</span></span>
            ${starsHtml}
          </div>
          <p class="text-textSecondary leading-relaxed">${esc(text)}</p>
        </div>
      `);
      document.getElementById('detail-review-input').value = '';
      toggleReviewForm();
      showToast('Спасибо. Отзыв показан в этой вкладке.');
    }

    // -------------------------------------------------------------------------
    // 14. Cart Drawer Calculations & Rendering
    // -------------------------------------------------------------------------
    function addToCart(pizzaId) {
      const pizza = menu.find(p => p.id === pizzaId);
      if (!pizza || !addCartLine({ pizzaId, sizeId: selectedSizes[pizzaId] || preferredSize(pizza), quantity: 1,
        extraIngredientIds: [], removedIngredientIds: [] })) return;
      showToast(`Добавлено: ${pizza.name}`);

      // Tactile button pop
      const btn = document.getElementById(`btn-add-${pizzaId}`);
      if (btn) {
        const origText = btn.innerHTML;
        btn.innerHTML = `<span>${uiIcon("check", 15)} В корзине</span>`;
        btn.classList.replace('bg-brand-700', 'bg-bonus');
        setTimeout(() => {
          btn.innerHTML = origText;
          btn.classList.replace('bg-bonus', 'bg-brand-700');
        }, 900);
      }
    }

    function updateCartQty(index, delta) {
      if (!cart[index] || cart[index].quantity + delta > 20) return;
      const restoreFocus = document.activeElement?.matches('#cart-items [data-cart-step]');
      cart[index].quantity += delta;
      if (cart[index].quantity <= 0) {
        cart.splice(index, 1);
      }
      renderCart();
      if (restoreFocus) {
        const nextIndex = Math.min(index, cart.length - 1);
        const control = document.querySelector(`#cart-items [data-cart-line="${nextIndex}"] [data-cart-step="${delta}"]`);
        (control ?? document.getElementById('cart-close-button')).focus({ preventScroll: true });
      }
    }

    function setBonusSpend(val) {
      bonusToSpend = cents(Math.max(0, Number(val) || 0));
      renderCart();
    }

    function spendMaxBonus(maxAllowed) {
      bonusToSpend = maxAllowed;
      renderCart();
    }

    function renderCart() {
      const container = document.getElementById('cart-items');
      const bonusBox = document.getElementById('cart-bonus-box');
      bonusBox.hidden = cart.length === 0;
      const totalItems = cart.reduce((acc, i) => acc + i.quantity, 0);

      // Update counters
      const countPill = document.getElementById('cart-count-pill');
      if (countPill) countPill.textContent = `${totalItems} поз.`;

      const headerCount = document.getElementById('header-cart-count');
      if (headerCount) headerCount.textContent = totalItems;

      const headerCountMobile = document.getElementById('header-cart-count-mobile');
      if (headerCountMobile) headerCountMobile.textContent = totalItems;

      const mfc = document.getElementById('mobile-floating-cart');
      const mfcCount = document.getElementById('mfc-count');
      const mfcTotal = document.getElementById('mfc-total');

      if (mfc) {
        if (totalItems > 0) {
          mfc.classList.remove('hidden');
          if (mfcCount) mfcCount.textContent = totalItems;
        } else {
          mfc.classList.add('hidden');
        }
      }

      if (cart.length === 0) {
        container.innerHTML = `<div class="py-8 text-center border border-dashed border-borderSubtle rounded-xl">
          <p class="text-xs font-semibold text-textSecondary">В корзине пока ни кусочка</p>
          <p class="text-[11px] text-textSecondary mt-0.5">Выберите пиццу в меню.</p>
        </div>`;
        bonusBox.replaceChildren();
        document.getElementById('summary-gross').textContent = '€0.00';
        document.getElementById('summary-vat').textContent = '€0.00';
        document.getElementById('summary-delivery').textContent = '€0.00';
        document.getElementById('summary-total').textContent = '€0.00';
        document.getElementById('btn-submit-total').textContent = '€0.00';
        document.getElementById('header-cart-total').textContent = '€0.00';
        document.getElementById('summary-bonus-row').classList.add('hidden');
        document.getElementById('summary-promo-row').classList.add('hidden');
        document.getElementById('summary-cashback-hint').classList.add('hidden');
        if (mfcTotal) mfcTotal.textContent = '€0.00';
        return;
      }

      let grossTotal = 0;
      let promoEligible = 0;
      container.innerHTML = cart.map((item, idx) => {
        const pizza = menu.find(p => p.id === item.pizzaId) || allPizzasAdmin.find(p => p.id === item.pizzaId) || { name: 'Пицца', basePriceEur: 10 };
        const size = sizes.find(s => s.id === item.sizeId) || { label: '30 см', priceMultiplier: 1 };
        const unitPrice = cartUnit(pizza, item.sizeId, item.extraIngredientIds);
        const lineTotal = +(unitPrice * item.quantity).toFixed(2);
        grossTotal = cents(grossTotal + lineTotal);
        if (activePromo && (!activePromo.targetCategory || activePromo.targetCategory === pizza.category)) promoEligible += lineTotal;

        return `
          <div data-cart-line="${idx}" class="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-elevated border border-borderSubtle">
            <div class="min-w-0">
              <p class="text-xs font-bold text-textPrimary truncate">${esc(pizza.name)}</p>
              <p class="text-[11px] text-textSecondary">${size.label} · <span class="font-mono">€${unitPrice.toFixed(2)}</span></p>
              <p class="text-[11px] text-textSecondary">${customizationText(item)}</p>
            </div>
            <div class="flex items-center gap-1.5 shrink-0">
              <button type="button" data-cart-step="-1" onclick="updateCartQty(${idx}, -1)" aria-label="Уменьшить количество" class="cart-quantity-step rounded-lg bg-surface border border-borderSubtle text-textPrimary text-xs font-bold hover:bg-elevated">${uiIcon('minus', 14)}</button>
              <span class="font-mono text-xs font-semibold w-5 text-center text-textPrimary">${item.quantity}</span>
              <button type="button" data-cart-step="1" onclick="updateCartQty(${idx}, 1)" aria-label="Увеличить количество" class="cart-quantity-step rounded-lg bg-surface border border-borderSubtle text-textPrimary text-xs font-bold hover:bg-elevated">${uiIcon('plus', 14)}</button>
            </div>
          </div>
        `;
      }).join('');

      const promoDiscount = activePromo ? cents(promoEligible * activePromo.discountPercent / 100) : 0;
      if (activePromo && !promoEligible) document.getElementById('promo-msg').textContent = 'Добавьте пиццу, на которую действует промокод.';
      const postPromoGross = Math.max(0, +(grossTotal - promoDiscount).toFixed(2));

      // Bonus redemption (up to 30% of post-promo gross)
      const maxSpendAllowed = isCustomer()
        ? Math.min(currentUser.bonusBalance, cents(postPromoGross * 0.30))
        : 0;

      if (bonusToSpend > maxSpendAllowed) bonusToSpend = maxSpendAllowed;

      if (isCustomer()) {
        bonusBox.innerHTML = `
          <div class="flex items-center justify-between">
            <span class="font-bold text-textPrimary flex items-center gap-1">
              ${uiIcon("star-solid", 15, "text-bonus")} Оплатить бонусами (доступно €${currentUser.bonusBalance.toFixed(2)})
            </span>
            <button type="button" onclick="spendMaxBonus(${maxSpendAllowed})" class="text-[11px] text-brand-700 hover:underline font-semibold">
              Макс: €${maxSpendAllowed.toFixed(2)}
            </button>
          </div>
          <div class="flex items-center gap-2 pt-1">
            <input type="range" min="0" max="${maxSpendAllowed}" step="0.01" value="${bonusToSpend}"
              oninput="setBonusSpend(this.value)" class="flex-1 accent-brand-700 cursor-pointer" />
            <input type="number" min="0" max="${maxSpendAllowed}" step="0.01" value="${bonusToSpend.toFixed(2)}"
              onchange="setBonusSpend(this.value)"
              class="w-16 px-2 py-0.5 text-xs bg-canvas border border-borderSubtle rounded font-mono text-right tabular-nums text-textPrimary" />
          </div>
          <p class="text-[10px] text-textSecondary">Можно списать до 30% стоимости пицц (€${(postPromoGross * 0.30).toFixed(2)}).</p>
        `;
      } else {
        bonusBox.innerHTML = `
          <div class="flex items-center justify-between text-textSecondary">
            <span>Бонусы доступны после входа.</span>
            <button type="button" onclick="openAuthModal('login')" class="text-brand-700 font-semibold hover:underline">
              Войти
            </button>
          </div>
        `;
      }

      const deliveryFee = document.getElementById('delivery-method').value === 'Pickup' || grossTotal >= 25 ? 0 : 2.5;
      const total = Math.max(0, +(postPromoGross - bonusToSpend + deliveryFee).toFixed(2));
      const net = cents(postPromoGross / 1.10);
      const vat = +(postPromoGross - net).toFixed(2);
      const cashback = isCustomer() ? cents((postPromoGross - bonusToSpend) * 0.05) : 0;

      document.getElementById('summary-gross').textContent = `€${grossTotal.toFixed(2)}`;
      document.getElementById('summary-vat').textContent = `€${vat.toFixed(2)}`;
      document.getElementById('summary-delivery').textContent = deliveryFee === 0 ? 'Бесплатно' : `€${deliveryFee.toFixed(2)}`;
      document.getElementById('summary-total').textContent = `€${total.toFixed(2)}`;
      document.getElementById('btn-submit-total').textContent = `€${total.toFixed(2)}`;
      document.getElementById('header-cart-total').textContent = `€${total.toFixed(2)}`;
      if (mfcTotal) mfcTotal.textContent = `€${total.toFixed(2)}`;

      // Promo row
      const promoRow = document.getElementById('summary-promo-row');
      if (promoDiscount > 0) {
        promoRow.classList.remove('hidden');
        document.getElementById('summary-promo-label').textContent = `Промокод ${activePromo.promoCode}`;
        document.getElementById('summary-promo-val').textContent = `-€${promoDiscount.toFixed(2)}`;
      } else {
        promoRow.classList.add('hidden');
      }

      // Bonus row
      const bonusRow = document.getElementById('summary-bonus-row');
      if (bonusToSpend > 0) {
        bonusRow.classList.remove('hidden');
        document.getElementById('summary-bonus-spent').textContent = `-€${bonusToSpend.toFixed(2)}`;
      } else {
        bonusRow.classList.add('hidden');
      }

      // Cashback hint
      const cashbackHint = document.getElementById('summary-cashback-hint');
      if (currentUser && cashback > 0) {
        cashbackHint.classList.remove('hidden');
        document.getElementById('summary-cashback-val').textContent = `+€${cashback.toFixed(2)}`;
      } else {
        cashbackHint.classList.add('hidden');
      }
    }

    // -------------------------------------------------------------------------
    function renderTracking(message) {
      const card = document.getElementById('tracked-order-card');
      const order = trackedOrder?.orderNumber === trackedOrderNumber ? trackedOrder : null;
      if (!order) {
        card.textContent = message || 'Введите номер заказа.';
        return;
      }

      const meta = STATUS_META[order.status] || STATUS_META.New;
      const steps = [
        { key: 'New', title: 'Принят' },
        { key: 'Preparing', title: 'Подготовка' },
        { key: 'Baking', title: 'В печи' },
        { key: 'OutForDelivery', title: order.deliveryMethod === 'Pickup' ? 'К выдаче' : 'У курьера' },
        { key: 'Delivered', title: 'Выполнен' }
      ];

      const stepperHtml = steps.map((s, idx) => {
        const stepNum = idx + 1;
        const done = meta.step >= stepNum;
        const isActive = meta.step === stepNum;
        return `
          <div class="flex-1 flex flex-col items-center text-center">
            <div class="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold border transition ${
              done ? 'bg-brand-700 text-white border-brand-700 shadow-sm' : 'bg-elevated text-textSecondary border-borderSubtle'
            } ${isActive ? 'stepper-active-circle ring-2 ring-brand-700/40 ring-offset-2' : ''}">${stepNum}</div>
            <span class="text-[11px] sm:text-xs mt-1.5 font-medium ${done ? 'text-textPrimary font-bold' : 'text-textSecondary'}">${s.title}</span>
          </div>
        `;
      }).join('');

      const itemsHtml = order.items.map(i => `
        <div class="flex justify-between text-xs py-1.5 border-b border-borderSubtle last:border-0">
          <span><strong>${i.quantity}×</strong> ${esc(i.pizzaName)} (${esc(i.sizeLabel)}) ${orderCustomizationText(i)}</span>
          <span class="font-mono font-semibold">€${i.lineTotalEur.toFixed(2)}</span>
        </div>
      `).join('');

      const historyHtml = order.history.map(h => `
        <div class="flex items-start justify-between gap-3 text-xs py-2 border-l-2 border-borderSubtle pl-3">
          <div>
            <p class="font-semibold text-textPrimary">${esc(h.note)}</p>
            <p class="text-[11px] text-textSecondary">Роль: ${h.changedByRole}</p>
          </div>
          <span class="font-mono text-[11px] text-textSecondary shrink-0">${h.changedAtUtc.replace('T', ' ').replace('Z', ' UTC')}</span>
        </div>
      `).join('');

      const isDelivered = order.status === 'Delivered';
      const ratingHtml = isDelivered ? `
        <div id="order-rating-box" class="p-5 rounded-2xl bg-elevated border border-borderSubtle space-y-3 shadow-xs">
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-borderSubtle pb-2.5">
            <div>
              <h4 class="text-xs font-bold text-textPrimary uppercase tracking-wider font-mono">Как прошёл заказ?</h4>
              <p class="text-[11px] text-textSecondary">Учебная форма. Оценка видна в этой вкладке.</p>
            </div>
            <span class="text-[10px] font-mono px-2 py-0.5 rounded bg-surface border border-borderSubtle text-textSecondary">Демо-отзыв</span>
          </div>
          <div id="track-star-rating-slot" class="flex justify-center py-1"></div>
          <div id="rating-feedback-form" class="space-y-2 pt-1">
            <input id="rating-comment" type="text" placeholder="Что понравилось или что стоит изменить?"
              class="w-full px-3.5 py-2 text-xs bg-canvas border border-borderSubtle rounded-xl text-textPrimary focus:ring-1 focus:ring-brand-700" />
            <button type="button" onclick="submitRatingFeedback()"
              class="px-4 py-2 bg-brand-700 hover:bg-brand-800 text-white font-semibold text-xs rounded-xl transition shadow-sm active:scale-97">
              Отправить отзыв
            </button>
          </div>
        </div>
      ` : '';

      card.innerHTML = `
        <div class="space-y-6">
          <div class="flex flex-wrap items-start justify-between gap-4 border-b border-borderSubtle pb-4">
            <div>
              <div class="flex items-center gap-2.5">
                <h3 class="font-mono text-xl font-bold text-textPrimary">${order.orderNumber}</h3>
                <span class="px-2.5 py-0.5 rounded-full text-xs font-semibold border ${meta.cls}">${meta.label}</span>
              </div>
              <p class="text-xs text-textSecondary mt-1">${order.deliveryMethod === "Pickup" ? "Самовывоз" : "Доставка курьером"} · ориентир ${order.etaMinutes} мин</p>
            </div>
            <div class="text-right">
              <span class="text-xs text-textSecondary block">Итого с НДС</span>
              <span class="font-mono text-2xl font-bold text-textPrimary">€${order.totalEur.toFixed(2)}</span>
              ${order.bonusSpentEur > 0 ? `<span class="text-[11px] text-bonus font-mono block">Оплачено бонусами: €${order.bonusSpentEur.toFixed(2)}</span>` : ''}
            </div>
          </div>

          <div class="flex items-center justify-between gap-2 bg-elevated p-4 rounded-xl border border-borderSubtle">
            ${stepperHtml}
          </div>

          ${['New', 'Preparing'].includes(order.status) ? `<button type="button" class="checkout-cancel" onclick="openCustomerCancellation()">Отменить заказ</button>` : ''}
          ${ratingHtml}

          <div class="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <h4 class="text-xs font-bold text-textPrimary mb-2 uppercase tracking-wider font-mono">Состав и суммы</h4>
              <div class="bg-elevated rounded-xl p-4 border border-borderSubtle space-y-1.5">
                ${itemsHtml}
                <div class="pt-2 border-t border-borderSubtle flex justify-between text-xs text-textSecondary">
                  <span>В т.ч. НДС (10%): €${order.vatAmountEur.toFixed(2)}</span>
                  <span>Доставка: €${order.deliveryFeeEur.toFixed(2)}</span>
                </div>
                ${order.discountAmount ? '<p class="text-xs">Скидка: €' + order.discountAmount.toFixed(2) + '</p>' : ''}
              </div>
            </div>
            <div>
              <h4 class="text-xs font-bold text-textPrimary mb-2 uppercase tracking-wider font-mono">История заказа</h4>
              <div class="space-y-2">${historyHtml}</div>
            </div>
          </div>
        </div>
      `;

      if (isDelivered) {
        setTimeout(() => {
          const trackSlot = document.getElementById('track-star-rating-slot');
          if (trackSlot) {
            window.trackStarRatingInstance = initStarRatingComponent(trackSlot, {
              initialRating: 5,
              onChange: (st) => {
                window.lastTrackingRating = st;
              }
            });
          }
        }, 20);
      }
    }

    let lastTrackingRating = 5;
    function submitRatingFeedback() {
      const box = document.getElementById('order-rating-box');
      const rating = window.trackStarRatingInstance ? window.trackStarRatingInstance.getRating() : 5;
      if (box) {
        box.innerHTML = `<div class="p-5 text-center text-xs font-semibold text-bonus bg-surface rounded-xl border border-borderSubtle space-y-2 shadow-xs">
          <div class="flex justify-center">${renderStarRatingSvgDisplay(rating)}</div>
          <p class="text-textPrimary text-sm font-serif font-bold">Спасибо за оценку ${rating} из 5!</p>
          <p class="text-textSecondary text-[11px] font-normal">Оценка показана в этой вкладке.</p>
        </div>`;
      }
      showToast(`Спасибо за оценку ${rating}/5!`);
    }

    // -------------------------------------------------------------------------
    // 18. EU VAT Receipt Printing
    // -------------------------------------------------------------------------
    function printReceipt() {
      const order = trackedOrder?.orderNumber === trackedOrderNumber ? trackedOrder : null;
      if (!order) {
        showToast('Сначала найдите заказ по номеру.', 'error');
        return;
      }

      const sheet = document.getElementById('print-receipt-sheet');
      sheet.innerHTML = `
        <div style="max-width: 650px; margin: 0 auto; font-family: monospace; font-size: 13px; line-height: 1.5;">
          <div style="text-align: center; border-bottom: 2px dashed #000; padding-bottom: 12px; margin-bottom: 14px;">
            <h1 style="font-size: 20px; font-weight: 900; margin: 0;">CROSTA ARTISANAL PIZZA EUROPE</h1>
            <p style="margin: 3px 0;">Neapolitan Craft Bakery & Food-Tech</p>
            <p style="margin: 3px 0;">Учебное подтверждение заказа</p>
          </div>

          <div style="display: flex; justify-content: space-between; margin-bottom: 12px;">
            <div>
              <strong>ПОДТВЕРЖДЕНИЕ ЗАКАЗА</strong><br/>
              Номер заказа: ${order.orderNumber}<br/>
              Дата/Время: ${order.createdAtUtc.replace('T', ' ').slice(0, 19)} UTC
            </div>
            <div style="text-align: right;">
              Клиент: ${esc(order.customerName)}<br/>
              Тел: ${esc(order.customerPhone)}<br/>
              Адрес: ${esc(order.deliveryAddress)}
            </div>
          </div>

          <table style="width: 100%; border-collapse: collapse; margin-bottom: 12px;">
            <thead>
              <tr style="border-bottom: 1px solid #000; text-align: left;">
                <th style="padding: 4px 0;">Позиция</th>
                <th style="padding: 4px 0; text-align: center;">Кол-во</th>
                <th style="padding: 4px 0; text-align: right;">Цена EUR</th>
                <th style="padding: 4px 0; text-align: right;">Сумма EUR</th>
              </tr>
            </thead>
            <tbody>
              ${order.items.map(i => `
                <tr style="border-bottom: 1px dotted #ccc;">
                  <td style="padding: 5px 0;">${esc(i.pizzaName)} (${esc(i.sizeLabel)})</td>
                  <td style="padding: 5px 0; text-align: center;">${i.quantity}</td>
                  <td style="padding: 5px 0; text-align: right;">€${i.unitPriceEur.toFixed(2)}</td>
                  <td style="padding: 5px 0; text-align: right;">€${i.lineTotalEur.toFixed(2)}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>

          <div style="border-top: 1px solid #000; padding-top: 8px; margin-bottom: 16px;">
            <div style="display: flex; justify-content: space-between;">
              <span>Без НДС:</span>
              <span>€${order.netSubtotalEur.toFixed(2)}</span>
            </div>
            <div style="display: flex; justify-content: space-between;">
              <span>НДС по учебной ставке (10%):</span>
              <span>€${order.vatAmountEur.toFixed(2)}</span>
            </div>
            <div style="display: flex; justify-content: space-between;">
              <span>Курьерская доставка:</span>
              <span>€${order.deliveryFeeEur.toFixed(2)}</span>
            </div>
            ${order.bonusSpentEur > 0 ? `
              <div style="display: flex; justify-content: space-between; font-weight: bold;">
                <span>Списание бонусов:</span>
                <span>-€${order.bonusSpentEur.toFixed(2)}</span>
              </div>
            ` : ''}
            <div style="display: flex; justify-content: space-between; font-size: 16px; font-weight: 900; border-top: 2px solid #000; margin-top: 6px; padding-top: 6px;">
              <span>К ОПЛАТЕ:</span>
              <span>€${order.totalEur.toFixed(2)}</span>
            </div>
          </div>

          <div style="text-align: center; border-top: 2px dashed #000; padding-top: 12px; font-size: 11px;">
            <p>Способ оплаты: ${esc(order.paymentMethod)}</p>
            <p>Спасибо за заказ.</p>
          </div>
        </div>
      `;

      sheet.classList.remove("hidden");
      window.print();
      sheet.classList.add("hidden");
    }

    // -------------------------------------------------------------------------
    // 19. Profile & Loyalty Cabinet
    // -------------------------------------------------------------------------
    async function refreshUserProfile() {
      if (!currentUser) return;
      try {
        const res = await fetch(`/api/profile/${currentUser.id}`);
        if (res.ok) {
          userProfileDetails = await res.json();
          currentUser = userProfileDetails.user;

          updateHeaderAuth();
        }
      } catch (err) {
        console.error('Error refreshing profile:', err);
      }
    }

    function renderProfileView() {
      const guestCard = document.getElementById('profile-guest-card');
      const userContent = document.getElementById('profile-user-content');
      if (!guestCard || !userContent) return;

      if (!currentUser) {
        guestCard.classList.remove('hidden');
        userContent.classList.add('hidden');
        return;
      }

      guestCard.classList.add('hidden');
      userContent.classList.remove('hidden');

      document.getElementById('profile-bonus-balance').textContent = `€${currentUser.bonusBalance.toFixed(2)}`;
      document.getElementById('profile-full-name').textContent = currentUser.fullName;
      document.getElementById('profile-email').textContent = currentUser.email;
      document.getElementById('profile-role-badge').textContent = currentUser.role;
      document.getElementById('profile-phone').textContent = currentUser.phone;
      document.getElementById('profile-address').textContent = currentUser.defaultAddress;

      document.getElementById('edit-name').value = currentUser.fullName;
      document.getElementById('edit-phone').value = currentUser.phone;
      document.getElementById('edit-addr').value = currentUser.defaultAddress;

      const bTbody = document.getElementById('profile-bonus-tbody');
      const bList = userProfileDetails?.bonusHistory || [];
      if (bList.length === 0) {
        bTbody.innerHTML = `<tr><td colspan="5" class="py-6 text-center text-textSecondary">Бонусных операций пока нет.</td></tr>`;
      } else {
        bTbody.innerHTML = bList.map(b => {
          const isPos = b.deltaAmount > 0;
          return `
            <tr class="border-b border-borderSubtle hover:bg-elevated transition">
              <td class="py-2.5 px-3 font-mono text-textSecondary">${b.createdAtUtc.replace('T', ' ').slice(0, 16)}</td>
              <td class="py-2.5 px-3 font-semibold">${b.type}</td>
              <td class="py-2.5 px-3 font-mono">${b.orderNumber || '—'}</td>
              <td class="py-2.5 px-3 text-textSecondary">${esc(b.description)}</td>
              <td class="py-2.5 px-3 text-right font-mono font-bold ${isPos ? 'text-bonus' : 'text-brand-700'}">
                ${isPos ? '+' : ''}€${b.deltaAmount.toFixed(2)}
              </td>
            </tr>
          `;
        }).join('');
      }

      const pOrders = userProfileDetails?.orders || [];
      const ordersList = document.getElementById('profile-orders-list');
      if (pOrders.length === 0) {
        ordersList.innerHTML = `<div class="py-6 text-center text-textSecondary">Вы ещё не делали заказов</div>`;
      } else {
        ordersList.innerHTML = pOrders.map(o => {
          const itemsText = o.items.map(i => `${i.quantity}× ${esc(i.pizzaName)} (${i.sizeCode})`).join(', ');

          return `
            <div class="p-4 rounded-xl bg-elevated border border-borderSubtle flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div class="flex items-center gap-2">
                  <span class="font-mono font-bold text-textPrimary">${o.orderNumber}</span>
                  <span class="text-xs text-textSecondary font-mono">${o.createdAtUtc.slice(0, 10)}</span>
                  <span class="px-2 py-0.2 rounded-full text-[10px] font-semibold border ${STATUS_META[o.status]?.cls || ''}">
                    ${STATUS_META[o.status]?.label || o.status}
                  </span>
                </div>
                <p class="text-xs text-textSecondary mt-1">${itemsText}</p>
                <p class="text-xs font-mono font-bold text-textPrimary mt-0.5">Итого: €${o.totalEur.toFixed(2)}</p>
              </div>
              <div class="flex items-center gap-2 shrink-0">
                <button type="button" onclick="trackedOrderNumber='${o.orderNumber}'; switchView('track');"
                  class="px-3 py-1.5 text-xs bg-surface border border-borderSubtle hover:border-textSecondary rounded-lg font-medium transition">
                  Трекинг
                </button>
                <button type="button" onclick='repeatProfileOrder(${o.id})'
                  class="px-3 py-1.5 text-xs bg-brand-700 hover:bg-brand-800 text-white font-semibold rounded-lg transition shadow-sm active:scale-97">
                  ${uiIcon("refresh", 15)} Повторить заказ
                </button>
              </div>
            </div>
          `;
        }).join('');
      }
    }

    // -------------------------------------------------------------------------
    // 20. Staff & Admin Dashboard with Bezier Chart & Stop-List
    // -------------------------------------------------------------------------
    function renderStaffDashboard() {
      if (!isStaff()) return;
      const isAdmin = currentUser.role === 'Admin';
      document.getElementById('staff-role-label').textContent = isAdmin ? 'Менеджер смены' : 'Оператор кухни';
      document.getElementById('btn-open-new-pizza').hidden = !isAdmin;
      document.getElementById('admin-stats-container').hidden = !isAdmin;
      document.getElementById('stop-list-section').hidden = !isAdmin;
      if (isAdmin) renderStopList();

      const filtered = currentStaffFilter === 'All'
        ? orders
        : orders.filter(o => o.status === currentStaffFilter);

      const tbody = document.getElementById('staff-orders-tbody');
      if (filtered.length === 0) {
        tbody.innerHTML = `<tr><td colspan="6" class="py-8 text-center text-xs text-textSecondary">Заказов с этим статусом нет.</td></tr>`;
        return;
      }

      tbody.innerHTML = filtered.map(o => {
        const meta = STATUS_META[o.status] || STATUS_META.New;
        const transition = o.status === 'Baking' && o.deliveryMethod === 'Pickup'
          ? { next: 'ReadyForPickup', label: 'Готов к выдаче' } : NEXT_STEP[o.status];
        const canAct = Boolean(transition);
        const itemsSummary = o.items.map(i => `${i.quantity}× ${esc(i.pizzaName)} (${i.sizeCode}) ${orderCustomizationText(i)}`).join(', ');

        let actionHtml = `<span class="text-xs text-textSecondary">Ожидает этапа</span>`;
        if (o.status === 'Delivered' || o.status === 'Cancelled') {
          actionHtml = `<span class="text-xs font-medium text-textSecondary">Завершён</span>`;
        } else if (canAct) {
          actionHtml = `
            <div class="inline-flex items-center gap-1.5">
              <button type="button" onclick="advanceOrderStatus(${o.id}, '${transition.next}')"
                class="px-3 py-1.5 bg-textPrimary hover:opacity-90 text-canvas text-xs font-semibold rounded-lg transition shadow-sm active:scale-97">
                ${transition.label}
              </button>
              ${isAdmin && ['New','Preparing'].includes(o.status) ? `<button type="button" onclick="openCancelModal(${o.id}, '${o.orderNumber}')"
                class="px-2.5 py-1.5 bg-red-100 hover:bg-red-200 text-brand-700 text-xs font-semibold rounded-lg transition">
                Отмена
              </button>` : ''}
            </div>
          `;
        }

        return `
          <tr class="hover:bg-elevated transition">
            <td class="py-3 px-4 align-top">
              <span class="font-mono text-xs font-bold text-textPrimary block">${o.orderNumber}</span>
              <span class="font-mono text-[11px] text-textSecondary">${o.createdAtUtc.slice(11, 16)} UTC</span>
            </td>
            <td class="py-3 px-4 align-top">
              <p class="text-xs font-bold text-textPrimary">${esc(o.customerName)}</p>
              <p class="text-xs text-textSecondary">${o.deliveryMethod === "Pickup" ? "Самовывоз" : esc(o.deliveryAddress)}</p>
              <p class="font-mono text-[11px] text-textSecondary">${esc(o.customerPhone)}</p>
            </td>
            <td class="py-3 px-4 align-top max-w-xs">
              <p class="text-xs text-textPrimary font-medium">${itemsSummary}</p>
              ${o.customerComment ? `<p class="text-[11px] text-amber-800 bg-amber-100 px-2 py-0.5 rounded mt-1 inline-block">Примечание: ${esc(o.customerComment)}</p>` : ''}
            </td>
            <td class="py-3 px-4 align-top font-mono text-xs font-bold text-textPrimary">
              €${o.totalEur.toFixed(2)}
            </td>
            <td class="py-3 px-4 align-top">
              <span class="inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold border ${meta.cls}">
                ${meta.label}
              </span>
            </td>
            <td class="py-3 px-4 align-top text-right">
              ${actionHtml}
            </td>
          </tr>
        `;
      }).join('');
    }

    function renderAdminStatsCards(stats) {
      document.getElementById('staff-kpis').innerHTML = `
        <div class="bg-surface border border-borderSubtle rounded-2xl p-4 transition-colors">
          <span class="text-xs text-textSecondary">Получено по выполненным заказам</span>
          <p id="admin-kpi-gross" class="font-mono text-2xl font-extrabold text-brand-700 mt-1">€${stats.grossRevenueEur.toFixed(2)}</p>
          <span class="text-[10px] text-textSecondary font-mono block mt-0.5">Всего заказов: ${stats.totalOrders}</span>
        </div>
        <div class="bg-surface border border-borderSubtle rounded-2xl p-4 transition-colors">
          <span class="text-xs text-textSecondary">Стоимость блюд без НДС</span>
          <p class="font-mono text-2xl font-extrabold text-textPrimary mt-1">€${stats.netRevenueEur.toFixed(2)}</p>
          <span class="text-[10px] text-textSecondary font-mono block mt-0.5">НДС 10%: €${stats.vatTotalEur.toFixed(2)}</span>
        </div>
        <div class="bg-surface border border-borderSubtle rounded-2xl p-4 transition-colors">
          <span class="text-xs text-textSecondary">Средний чек заказа</span>
          <p class="font-mono text-2xl font-extrabold text-textPrimary mt-1">€${stats.averageOrderValueEur.toFixed(2)}</p>
          <span class="text-[10px] text-textSecondary font-mono block mt-0.5">В работе: ${stats.activeOrders}</span>
        </div>
        <div class="bg-surface border border-borderSubtle rounded-2xl p-4 transition-colors">
          <span class="text-xs text-textSecondary">Бонусы: выдано / списано</span>
          <p class="font-mono text-xl font-extrabold text-bonus mt-1">+€${stats.totalBonusIssued.toFixed(2)}</p>
          <span class="text-[10px] text-brand-700 font-mono block mt-0.5">Списано: -€${stats.totalBonusRedeemed.toFixed(2)}</span>
        </div>
      `;
    }

    function renderTopPizzas(topPizzas) {
      const container = document.getElementById('admin-top-pizzas');
      if (!topPizzas || topPizzas.length === 0) {
        container.innerHTML = `<p class="text-xs text-textSecondary">Пока нет выполненных заказов.</p>`;
        return;
      }
      const maxUnits = Math.max(...topPizzas.map(p => p.unitsSold), 1);
      container.innerHTML = topPizzas.map(p => {
        const pct = Math.round((p.unitsSold / maxUnits) * 100);
        return `
          <div class="space-y-1">
            <div class="flex justify-between text-xs font-semibold">
              <span class="text-textPrimary">${esc(p.pizzaName)}</span>
              <span class="font-mono text-textSecondary">${p.unitsSold} шт · €${p.revenueEur.toFixed(2)}</span>
            </div>
            <div class="w-full bg-elevated rounded-full h-2 overflow-hidden border border-borderSubtle">
              <div class="bg-brand-700 h-2 rounded-full transition-all duration-500" style="width: ${pct}%"></div>
            </div>
          </div>
        `;
      }).join('');
    }

    function renderStatusDistribution(ordersByStatus) {
      const container = document.getElementById('admin-status-distribution');
      if (!ordersByStatus || ordersByStatus.length === 0) {
        container.innerHTML = `<p class="text-xs text-textSecondary col-span-2">Нет данных</p>`;
        return;
      }
      container.innerHTML = ordersByStatus.map(st => {
        const meta = STATUS_META[st.status] || { label: st.status, cls: 'status-badge-New' };
        return `
          <div class="p-3 rounded-xl border border-borderSubtle bg-elevated flex items-center justify-between">
            <span class="text-xs font-medium text-textPrimary">${meta.label}</span>
            <span class="font-mono text-sm font-bold text-textPrimary px-2 py-0.5 rounded-lg bg-surface border border-borderSubtle">${st.count}</span>
          </div>
        `;
      }).join('');
    }

    function renderStopList() {
      const container = document.getElementById('admin-stop-list');
      if (!allPizzasAdmin || allPizzasAdmin.length === 0) return;
      container.innerHTML = allPizzasAdmin.map(p => `
        <div class="p-3 rounded-xl border border-borderSubtle bg-elevated flex items-center justify-between gap-2">
          <div class="min-w-0">
            <p class="text-xs font-bold text-textPrimary truncate">${esc(p.name)}</p>
            <span class="font-mono text-[10px] text-textSecondary">${p.sku} · €${p.basePriceEur.toFixed(2)}</span>
          </div>
          <button type="button" class="text-xs underline" onclick="toggleNewPizzaModal(true, ${p.id})">Править</button>
          <button type="button" onclick="toggleAvailability(${p.id}, ${!p.isAvailable})"
            class="px-2.5 py-1 text-xs font-semibold rounded-lg border transition shrink-0 ${
              p.isAvailable
                ? 'bg-emerald-100 text-emerald-800 border-emerald-300 hover:bg-red-100 hover:text-brand-700'
                : 'bg-red-100 text-brand-700 border-red-300 hover:bg-emerald-100 hover:text-emerald-800'
            }">
            ${p.isAvailable ? 'В наличии' : 'В стоп-листе'}
          </button>
        </div>
      `).join('');
    }

    async function toggleAvailability(id, newAvail) {
      const res = await fetch(`/api/menu/${id}/availability?isAvailable=${newAvail}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newAvail)
      });
      if (res.ok) {
        showToast('Меню обновлено.');
        await loadAllData();
        renderStopList();
      }
    }

    function setStaffFilter(st) {
      currentStaffFilter = st;
      document.querySelectorAll('.st-btn').forEach(btn => {
        const active = btn.dataset.st === st;
        btn.className = active
          ? 'st-btn px-3 py-1.5 rounded-lg text-xs font-semibold bg-textPrimary text-canvas shadow-xs'
          : 'st-btn px-3 py-1.5 rounded-lg text-xs font-medium bg-elevated text-textPrimary hover:border-textSecondary border border-borderSubtle';
      });
      renderStaffDashboard();
    }

    function openCancelModal(orderId, orderNum) {
      pendingCancelOrderId = orderId;
      document.getElementById('cancel-order-num-text').textContent = orderNum;
      document.getElementById('cancel-confirm-modal').classList.remove('hidden');
      document.getElementById('btn-confirm-cancel').onclick = () => confirmOrderCancel();
    }

    function closeCancelModal() {
      pendingCancelOrderId = null;
      document.getElementById('cancel-confirm-modal').classList.add('hidden');
    }

    async function confirmOrderCancel() {
      if (!pendingCancelOrderId) return;
      const orderId = pendingCancelOrderId;
      closeCancelModal();
      await advanceOrderStatus(orderId, 'Cancelled');
    }

    async function advanceOrderStatus(orderId, newStatus) {
      try {
        const order = await callApi('/api/orders/' + orderId + '/status', 'PATCH', { status: newStatus });
        await refreshStaff();
        showToast('Статус заказа · ' + STATUS_META[order.status].label);
      } catch (error) {
        showToast(error.message, 'error');
      }
    }

    // 21. Authentication & Role-Based Navigation
    // -------------------------------------------------------------------------
    function openAuthModal(tab = 'login') {
      document.getElementById('auth-modal').classList.remove('hidden');
      setAuthTab(tab);
      document.getElementById(tab === 'login' ? 'login-email' : 'reg-name').focus();
    }

    function closeAuthModal() {
      document.getElementById('auth-modal').classList.add('hidden');
    }

    function setAuthTab(tab) {
      const loginTab = document.getElementById('auth-tab-login');
      const regTab = document.getElementById('auth-tab-register');
      const loginForm = document.getElementById('login-form');
      const regForm = document.getElementById('register-form');

      if (tab === 'login') {
        loginTab.className = 'text-sm font-bold text-brand-700 pb-1 border-b-2 border-brand-700';
        regTab.className = 'text-sm font-medium text-textSecondary hover:text-textPrimary pb-1';
        loginForm.classList.remove('hidden');
        regForm.classList.add('hidden');
      } else {
        regTab.className = 'text-sm font-bold text-brand-700 pb-1 border-b-2 border-brand-700';
        loginTab.className = 'text-sm font-medium text-textSecondary hover:text-textPrimary pb-1';
        regForm.classList.remove('hidden');
        loginForm.classList.add('hidden');
      }
    }

    function updatePasswordStrength(val) {
      let score = 0;
      if (val.length >= 8) score++;
      if (/[A-Z]/.test(val)) score++;
      if (/[0-9]/.test(val)) score++;
      if (/[^A-Za-z0-9]/.test(val)) score++;

      const colors = ['bg-red-500', 'bg-orange-500', 'bg-amber-500', 'bg-emerald-500'];
      const labels = ['Очень слабый', 'Слабый', 'Средний', 'Надёжный', 'Отличный'];
      document.getElementById('pwd-strength-label').textContent = `Сложность: ${labels[score] || '—'}`;

      for (let i = 1; i <= 4; i++) {
        const bar = document.getElementById(`pwd-bar-${i}`);
        if (bar) {
          bar.className = `h-1 rounded-full transition-all duration-200 ${i <= score ? colors[score - 1] : 'bg-borderSubtle'}`;
        }
      }
    }

    function togglePasswordVisibility(id) {
      const input = document.getElementById(id);
      if (!input) return;
      const visible = input.type === 'password';
      input.type = visible ? 'text' : 'password';
      input.parentElement.querySelector('button').setAttribute('aria-label', visible ? 'Скрыть пароль' : 'Показать пароль');
    }

    async function handleLoginSubmit(e) {
      e.preventDefault();
      const email = document.getElementById('login-email').value;
      const pwd = document.getElementById('login-pwd').value;
      await performLogin(email, pwd);
    }

    async function performLogin(email, password) {
      try {
        const res = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, password })
        });
        const data = await res.json();
        if (!res.ok) {
          showToast(data.error || 'Ошибка входа', 'error');
          return;
        }

        currentUser = data;

        closeAuthModal();
        await refreshUserProfile();
        updateHeaderAuth();
        renderCart();
        showToast(`Вы вошли как ${currentUser.fullName}`);

        document.getElementById('cust-name').value = currentUser.fullName;
        document.getElementById('cust-phone').value = currentUser.phone;
        document.getElementById('cust-email').value = currentUser.email;
        document.getElementById('cust-address').value = currentUser.defaultAddress;

        if (isStaff()) {
          await loadAllData();
          switchView('staff');
        } else {
          switchView('profile');
        }
      } catch (err) {
        showToast('Не удалось войти. Попробуйте ещё раз.', 'error');
      }
    }

    async function handleRegisterSubmit(e) {
      e.preventDefault();
      const payload = {
        fullName: document.getElementById('reg-name').value,
        email: document.getElementById('reg-email').value,
        phone: document.getElementById('reg-phone').value,
        defaultAddress: document.getElementById('reg-addr').value,
        password: document.getElementById('reg-pwd').value
      };

      try {
        const res = await fetch('/api/auth/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (!res.ok) {
          showToast(data.error || 'Ошибка регистрации', 'error');
          return;
        }

        currentUser = data;

        closeAuthModal();
        await refreshUserProfile();
        updateHeaderAuth();
        renderCart();
        showToast(`Аккаунт готов. Начислили €${currentUser.bonusBalance.toFixed(2)} приветственных бонусов.`);
        switchView('profile');
      } catch (err) {
        showToast('Не удалось создать аккаунт. Попробуйте ещё раз.', 'error');
      }
    }

    async function logout() {
      try { await callApi('/api/auth/logout', 'POST', undefined, { allowUnauthorized: true }); }
      catch (error) { showToast(error.message, 'error'); return; }
      orders = [];
      allPizzasAdmin = [];
      trackedOrder = null;
      staffSnapshot = null;
      staffKnown = new Set();
      latestStats = null;
      currentUser = null;
      for (const id of ['cust-name', 'cust-phone', 'cust-email', 'cust-address']) document.getElementById(id).value = '';
      userProfileDetails = null;
      bonusToSpend = 0.00;
      localStorage.removeItem('crosta_user');
      updateHeaderAuth();
      renderCart();
      showToast('Вы вышли из учётной записи');
      navigateToCatalog();
    }

    function updateHeaderAuth() {
      // 1. Staff tab visibility: ONLY visible if currentUser.role === 'Admin'
      const staffTab = document.getElementById('tab-staff');
      if (staffTab) {
        const isAdmin = isStaff();
        staffTab.style.display = isAdmin ? 'inline-flex' : 'none';
      }

      // 2. User area rendering in header
      document.querySelectorAll('.header-user-area-slot').forEach(area => {
        if (!currentUser) {
          area.innerHTML = `
            <button type="button" onclick="openAuthModal('login')" class="px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-xl bg-brand-700 hover:bg-brand-800 text-white transition shadow-sm active:scale-97">
              Войти
            </button>
          `;
        } else {
          const customer = currentUser.role === 'Customer';
          const clickAction = customer ? `switchView('profile')` : `switchView('staff')`;
          const subText = customer ? `€${currentUser.bonusBalance.toFixed(2)}` : currentUser.role;

          area.innerHTML = `
            <div class="flex items-center gap-1.5 sm:gap-2">
              <button type="button" onclick="${clickAction}" aria-label="${customer ? 'Личный кабинет' : 'Панель персонала'}" class="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-elevated border border-borderSubtle hover:border-textSecondary transition text-xs shadow-xs active:scale-97">
                <span class="w-6 h-6 rounded-full bg-brand-700 text-white flex items-center justify-center font-bold text-xs shrink-0">
                  ${esc(currentUser.fullName.charAt(0))}
                </span>
                <span class="font-semibold text-textPrimary hidden sm:inline">${esc(currentUser.fullName.split(' ')[0])}</span>
                <span class="account-balance font-mono text-bonus font-bold">${subText}</span>
              </button>
              <button type="button" onclick="logout()" aria-label="Выйти" title="Выйти" class="p-1 text-textSecondary hover:text-brand-700 rounded transition text-xs">
                ${uiIcon("logout", 18)}
              </button>
            </div>
          `;
        }
      });

      // Recalculate elastic nav pill
      const currentTab = document.querySelector('nav#header-nav-container button.font-semibold')?.id?.replace('tab-', '') || 'store';
      updateElasticNavPill(currentTab);
    }

    function toggleProfileEditModal(show) {
      document.getElementById('profile-edit-modal').classList.toggle('hidden', !show);
    }

    async function handleProfileUpdateSubmit(e) {
      e.preventDefault();
      if (!currentUser) return;
      const payload = {
        fullName: document.getElementById('edit-name').value,
        phone: document.getElementById('edit-phone').value,
        defaultAddress: document.getElementById('edit-addr').value
      };

      try {
        const res = await fetch(`/api/profile/${currentUser.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (!res.ok) {
          showToast(data.error || 'Ошибка обновления', 'error');
          return;
        }
        currentUser = data;

        toggleProfileEditModal(false);
        await refreshUserProfile();
        renderProfileView();
        showToast('Контакты сохранены.');
      } catch (err) {
        showToast('Не удалось сохранить контакты.', 'error');
      }
    }

    // Initialize application
