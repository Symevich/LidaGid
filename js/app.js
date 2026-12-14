/* ============================================================
   app.js — ЛідаГід (SPA)

   Маршруты:
     #/                         — галоўная з трыма раздзеламі
     #/sights                   — спіс славутасцяў
     #/enterprises              — спіс прадпрыемстваў
     #/people                    — спіс вядомых людзей
     #/object/<source>/<id>      — артыкул аб'екта
     #/routes                    — спіс маршрутаў
     #/route/<id>                — старонка маршруту
     #/map                       — вялікая карта

   Прынцып: чысты HTML/CSS/JS, усе тэксты праз I18N.t().
   ============================================================ */

(function () {
  'use strict';

  const SOURCES = ['sights', 'enterprises', 'people'];

  const META = {
    sights: {
      titleKey:  'sightsTitle',
      leadKey:   'sightsLead',
      descKey:   'sightsDesc',
      countKey:  'countSights',
      badgeKey:  'badgeSights',
      sourceKey: 'sourceSights',
      image:     './assets/images/lidski-zamak.jpg',
    },
    enterprises: {
      titleKey:  'enterprisesTitle',
      leadKey:   'enterprisesLead',
      descKey:   'enterprisesDesc',
      countKey:  'countEnterprises',
      badgeKey:  'badgeEnterprises',
      sourceKey: 'sourceEnterprises',
      image:     './assets/images/maloczny-zavod.jpg',
    },
    people: {
      titleKey:  'peopleTitle',
      leadKey:   'peopleLead',
      descKey:   'peopleDesc',
      countKey:  'countPeople',
      badgeKey:  'badgePeople',
      sourceKey: 'sourcePeople',
      image:     './assets/images/arkadz-migdal.jpg',
    },
    region: {
      titleKey:  'sightsTitle',
      leadKey:   'sightsLead',
      descKey:   'sightsDesc',
      countKey:  'countSights',
      badgeKey:  'badgeSights',
      sourceKey: 'sourceSights',
      image:     './assets/images/lidski-zamak.jpg',
    },
  };

  /* ── Стан ── */
  let _map        = null;
  const _maps     = [];
  const _cache    = Object.create(null);
  let _route      = null;
  let _objectBack = null;
  let _homeScroll = 0;
  let _mapLayer   = null;
  let _mapItems   = [];
  let _mapFilter  = 'all';

  let _lastScrollY   = 0;
  let _chromeHidden  = false;

  /* ── Іконкі ── */
  const ICONS = {
    home: `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 10.5 12 3l9 7.5"/><path d="M5.5 9.5V21h13V9.5"/><path d="M9.5 21v-6h5v6"/></svg>`,
    building: `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 21V8l4-3v16"/><path d="M8 21V10l8-4v15"/><path d="M16 21V13l4 2v6"/><path d="M2 21h20"/></svg>`,
    factory: `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 21V11l5 3V9l5 3V5h8v16z"/><path d="M2 21h20"/><path d="M15 9h3"/></svg>`,
    person: `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="3.5"/><path d="M5 21c.6-4.2 3.2-6.5 7-6.5s6.4 2.3 7 6.5"/></svg>`,
    map: `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s-6.5-5.5-6.5-10.5A6.5 6.5 0 0 1 12 4a6.5 6.5 0 0 1 6.5 6.5C18.5 15.5 12 21 12 21z"/><circle cx="12" cy="10.5" r="2.3"/></svg>`,
    back: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>`,
    share: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="17.5" cy="5" r="2.6"/><circle cx="6.5" cy="12" r="2.6"/><circle cx="17.5" cy="19" r="2.6"/><line x1="8.9" y1="10.7" x2="15.1" y2="6.3"/><line x1="8.9" y1="13.3" x2="15.1" y2="17.7"/></svg>`,
    close: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg>`,
    link: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" aria-hidden="true"><path d="M10.6 13.4a4 4 0 0 0 5.6 0l2.6-2.6a4 4 0 1 0-5.6-5.6l-1 1"/><path d="M13.4 10.6a4 4 0 0 0-5.6 0l-2.6 2.6a4 4 0 1 0 5.6 5.6l1-1"/></svg>`,
    play: `<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>`,
    download: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v10"/><path d="m8 10 4 4 4-4"/><path d="M5 19h14"/></svg>`,
    pause: `<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>`,
    locate: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3.2"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/><circle cx="12" cy="12" r="8"/></svg>`,
    prev: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m14.5 5.5-6.5 6.5 6.5 6.5"/></svg>`,
    next: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9.5 5.5 6.5 6.5-6.5 6.5"/></svg>`,
    down: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5.5 9.5 6.5 6.5 6.5-6.5"/></svg>`,
    route: `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="6" cy="19" r="2.2"/><circle cx="18" cy="5" r="2.2"/><path d="M8.2 19h6.3a3.5 3.5 0 0 0 0-7h-5a3.5 3.5 0 0 1 0-7h6.3"/></svg>`,
  };

  /* ── Дапаможныя ── */
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function fixPath(p) { return p ? p.replace(/^\.\.\//, './') : ''; }

  function firstGlyph(text) {
    const found = String(text || '').match(/[\p{L}\p{N}]/u);
    return found ? found[0].toUpperCase() : '?';
  }

  function pad2(n) { return String(n).padStart(2, '0'); }

  function plainText(value) {
    return String(value || '')
      .replace(/<[^>]*>/g, ' ')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/\s+/g, ' ')
      .trim();
  }

  function itemDesc(item) {
    if (item.short) return item.short;
    const text = plainText(item.description);
    if (text.length <= 120) return text;
    return text.slice(0, 117).replace(/\s+\S*$/, '') + '…';
  }

  let _toastTimer = null;
  function showToast(message) {
    let toast = document.getElementById('toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'toast';
      toast.className = 'toast';
      toast.setAttribute('role', 'status');
      toast.setAttribute('aria-live', 'polite');
      document.body.appendChild(toast);
    }
    toast.textContent = message;
    toast.classList.add('toast--visible');
    clearTimeout(_toastTimer);
    _toastTimer = setTimeout(() => toast.classList.remove('toast--visible'), 2600);
  }

  function scrollToTop() {
    const scroller = document.scrollingElement || document.documentElement;
    if (scroller) scroller.scrollTop = 0;
  }

  function sourceLabel(source) {
    return I18N.t((META[source] || META.sights).sourceKey);
  }

  /* ============================================================
     РОУТЫ
     ============================================================ */
  function parseRoute() {
    const hash = location.hash.replace(/^#\/?/, '').trim();
    if (!hash) return { view: 'home' };
    const parts = hash.split('/');
    if (parts[0] === 'map') return { view: 'map' };
    if (parts[0] === 'routes') return { view: 'routes' };
    if (parts[0] === 'route' && parts[1]) return { view: 'route', id: decodeURIComponent(parts[1]) };
    if (parts[0] === 'object' && parts[1] === 'region' && parts[2] && parts[3]) {
      return { view: 'object', source: 'region', citySlug: decodeURIComponent(parts[2]), id: decodeURIComponent(parts[3]) };
    }
    if (parts[0] === 'object' && SOURCES.includes(parts[1]) && parts[2]) {
      return { view: 'object', source: parts[1], id: decodeURIComponent(parts[2]) };
    }
    if (parts[0] === 'city' && parts[1]) return { view: 'city', slug: decodeURIComponent(parts[1]) };
    if (SOURCES.includes(parts[0])) return { view: 'section', source: parts[0] };
    return { view: 'home' };
  }

  function navigate(route) {
    if (_route && _route.view === 'home' && route.view !== 'home') {
      _homeScroll = window.scrollY || window.pageYOffset || 0;
    }

    if (route.view === 'object') {
      if (_route && _route.view === 'route' && _route.id) {
        _objectBack = `#/route/${encodeURIComponent(_route.id)}`;
      } else if (!(_route && _route.view === 'object')) {
        _objectBack = null;
      }
    } else {
      _objectBack = null;
    }

    killMap();
    closeShareModal();
    document.body.classList.remove('nav-hidden');
    _chromeHidden = false;

    const app = document.getElementById('app');
    if (!app) return;

    updateShell(route);

    const draw = () => {
      app.innerHTML = '';
      const page = document.createElement('div');
      page.className = 'page__progress';
      app.appendChild(page);

      if (route.view === 'object')       renderObject(app, page, route.source, route.id, route.citySlug);
      else if (route.view === 'section') renderSection(app, page, route.source);
      else if (route.view === 'city')    renderCity(app, page, route.slug);
      else if (route.view === 'routes')  renderRoutes(app, page);
      else if (route.view === 'route')   renderRoute(app, page, route.id);
      else if (route.view === 'map')     renderMapScreen(app, page);
      else                               renderHome(app, page);
    };

    if (document.startViewTransition) document.startViewTransition(draw);
    else draw();

    requestAnimationFrame(() => {
      if (route.view === 'home' && _route && _route.view !== 'home' && _homeScroll) {
        const scroller = document.scrollingElement || document.documentElement;
        if (scroller) scroller.scrollTop = _homeScroll;
      } else {
        scrollToTop();
      }
      _route = route;
    });
  }

  /* ============================================================
     КАРКАС
     ============================================================ */
  let _el = {};

  function buildShell() {
    const topbar = document.createElement('header');
    topbar.className = 'topbar';
    topbar.innerHTML = `
      <div class="topbar__inner">
        <a class="topbar__back" id="topBack" href="#/" hidden>${ICONS.back}<span>${esc(I18N.t('back'))}</span></a>
        <a class="topbar__brand" id="topBrand" href="#/">${esc(I18N.t('brand'))}</a>
        <nav class="topbar__nav" aria-label="${esc(I18N.t('navSections'))}">
          <a class="topbar__navlink" id="navSights" href="#/sights">${esc(I18N.t('navSights'))}</a>
          <a class="topbar__navlink" id="navEnterprises" href="#/enterprises">${esc(I18N.t('navEnterprises'))}</a>
          <a class="topbar__navlink" id="navPeople" href="#/people">${esc(I18N.t('navPeople'))}</a>
          <a class="topbar__navlink" id="navRoutes" href="#/routes">${esc(I18N.t('navRoutes'))}</a>
          <a class="topbar__navlink" id="navMap" href="#/map">${esc(I18N.t('navMap'))}</a>
        </nav>
        <div class="topbar__actions" id="topActions"></div>
      </div>`;
    document.body.prepend(topbar);

    const bottomnav = document.createElement('nav');
    bottomnav.className = 'bottomnav';
    bottomnav.setAttribute('aria-label', esc(I18N.t('navSections')));
    bottomnav.innerHTML = `
      <a class="bottomnav__item" id="bnHome" href="#/">${ICONS.home}<span class="bottomnav__label">${esc(I18N.t('navHome'))}</span></a>
      <a class="bottomnav__item" id="bnSights" href="#/sights">${ICONS.building}<span class="bottomnav__label">${esc(I18N.t('navSights'))}</span></a>
      <a class="bottomnav__item" id="bnEnterprises" href="#/enterprises">${ICONS.factory}<span class="bottomnav__label">${esc(I18N.t('navEnterprises'))}</span></a>
      <a class="bottomnav__item" id="bnPeople" href="#/people">${ICONS.person}<span class="bottomnav__label">${esc(I18N.t('navPeople'))}</span></a>
      <a class="bottomnav__item" id="bnRoutes" href="#/routes">${ICONS.route}<span class="bottomnav__label">${esc(I18N.t('navRoutes'))}</span></a>
      <a class="bottomnav__item" id="bnMap" href="#/map">${ICONS.map}<span class="bottomnav__label">${esc(I18N.t('navMap'))}</span></a>`;
    document.body.appendChild(bottomnav);

    const share = document.createElement('button');
    share.type = 'button';
    share.className = 'icon-btn';
    share.id = 'shareButton';
    share.innerHTML = ICONS.share;
    share.setAttribute('aria-haspopup', 'dialog');
    share.setAttribute('aria-expanded', 'false');
    share.setAttribute('aria-label', I18N.t('shareAria'));
    share.setAttribute('title', I18N.t('share'));
    share.addEventListener('click', () => openShareModal(share));
    _shareButton = share;

    const actions = document.getElementById('topActions');
    actions.appendChild(share);
    actions.appendChild(I18N.renderToggle());

    _el = {
      topbar,
      back:           document.getElementById('topBack'),
      brand:          document.getElementById('topBrand'),
      navSights:      document.getElementById('navSights'),
      navEnterprises: document.getElementById('navEnterprises'),
      navPeople:      document.getElementById('navPeople'),
      navRoutes:      document.getElementById('navRoutes'),
      navMap:         document.getElementById('navMap'),
      bottomnav,
      bnHome:         document.getElementById('bnHome'),
      bnSights:       document.getElementById('bnSights'),
      bnEnterprises:  document.getElementById('bnEnterprises'),
      bnPeople:       document.getElementById('bnPeople'),
      bnRoutes:       document.getElementById('bnRoutes'),
      bnMap:          document.getElementById('bnMap'),
    };
  }

  function setCurrent(el, on) {
    if (!el) return;
    if (on) el.setAttribute('aria-current', 'page');
    else el.removeAttribute('aria-current');
  }

  function updateShell(route) {
    if (!_el.topbar) return;

    const isHome = route.view === 'home';
    const source = route.view === 'section' || route.view === 'object' ? route.source : null;

    _el.back.hidden  = isHome;
    _el.brand.hidden = !isHome;
    _el.back.setAttribute('aria-label', I18N.t('back'));
    _el.back.href = route.view === 'object'
      ? (_objectBack || (route.source === 'region' && route.citySlug ? `#/city/${route.citySlug}` : `#/${route.source}`))
      : route.view === 'route' ? '#/routes' : '#/';

    const routesActive = route.view === 'routes' || route.view === 'route';
    const navs = [
      [_el.navSights, source === 'sights'],
      [_el.navEnterprises, source === 'enterprises'],
      [_el.navPeople, source === 'people'],
      [_el.navRoutes, routesActive],
      [_el.navMap, route.view === 'map'],
    ];
    navs.forEach(([el, on]) => {
      if (!el) return;
      el.classList.toggle('topbar__navlink--active', on);
      setCurrent(el, on);
    });

    const bottoms = [
      [_el.bnHome, isHome],
      [_el.bnSights, source === 'sights'],
      [_el.bnEnterprises, source === 'enterprises'],
      [_el.bnPeople, source === 'people'],
      [_el.bnRoutes, routesActive],
      [_el.bnMap, route.view === 'map'],
    ];
    bottoms.forEach(([el, on]) => {
      if (!el) return;
      el.classList.toggle('bottomnav__item--active', on);
      setCurrent(el, on);
    });

    _el.bottomnav.hidden = false;
    document.body.classList.add('has-bottomnav');
    document.body.classList.toggle('route-map', route.view === 'map');

    if (_shareButton) _shareButton.hidden = route.view !== 'object';
    _el.topbar.classList.remove('topbar--over-hero');

    if (route.view === 'home') {
      document.title = `${I18N.t('appTitle')} ${I18N.t('pageTitle')}`;
    } else if (route.view === 'section') {
      document.title = `${I18N.t(META[route.source].titleKey)} ${I18N.t('pageTitle')}`;
    } else if (route.view === 'routes') {
      document.title = `${I18N.t('routesTitle')} ${I18N.t('pageTitle')}`;
    } else if (route.view === 'route') {
      document.title = `${I18N.t('routeEyebrow')} ${I18N.t('pageTitle')}`;
    } else if (route.view === 'map') {
      document.title = `${I18N.t('mapTitle')} ${I18N.t('pageTitle')}`;
    }
  }

  /* ============================================================
     ДАДЗЕНЫЯ
     ============================================================ */
  async function loadData(source) {
    const file = I18N.dataFile(source);
    const key  = `${source}/${file}`;
    if (_cache[key]) return _cache[key];
    const res = await fetch(`./data/${file}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    _cache[key] = data;
    return data;
  }

  async function loadAll() {
    const pairs = await Promise.all(SOURCES.map(async source => [source, await loadData(source)]));
    const out = {};
    pairs.forEach(([source, items]) => { out[source] = items; });
    return out;
  }

  function flattenData(data) {
    const out = [];
    SOURCES.forEach(source => {
      (data[source] || []).forEach(item => out.push({ ...item, source }));
    });
    return out;
  }

  /* ============================================================
     ГАЛОЎНАЯ
     ============================================================ */
  function renderHome(app, page) {
    document.documentElement.lang = I18N.get();
    document.title = `${I18N.t('appTitle')} ${I18N.t('pageTitle')}`;
    page.className = 'page page--home page__progress';

    const cards = SOURCES.map(source => {
      const meta = META[source];
      return `
        <a class="category-card category-card--${source}" href="#/${source}">
          <img class="category-card__img" src="${esc(meta.image)}" alt="" loading="lazy" decoding="async">
          <span class="category-card__scrim" aria-hidden="true"></span>
          <span class="category-card__body">
            <span class="category-card__count" data-count="${source}">${esc(I18N.t(meta.countKey, { n: '—' }))}</span>
            <span class="category-card__title">${esc(I18N.t(source))}</span>
            <span class="category-card__desc">${esc(I18N.t(meta.descKey))}</span>
          </span>
          <span class="category-card__arrow" aria-hidden="true">→</span>
        </a>`;
    }).join('');

    page.innerHTML = `
      <header class="home-hero">
        <div class="container">
          <span class="eyebrow">${esc(I18N.t('homeEyebrow'))}</span>
          <h1 class="home-hero__title">${esc(I18N.t('homeTitle'))}</h1>
        </div>
        <div class="ornament ornament--bleed" aria-hidden="true"></div>
      </header>

      <div class="container">
        <section class="category-grid" aria-label="${esc(I18N.t('navSections'))}">
          ${cards}
        </section>
        <div id="homeStatus" class="status status--error" role="status" hidden></div>
      </div>

      <section class="home-routes container" id="homeRoutes" hidden>
        <h2 class="section-title">${esc(I18N.t('homeRoutesTitle'))}</h2>
        <div id="homeRoutesList" class="routes-list routes-list--home"></div>
      </section>

      <section class="home-map container">
        <h2 class="section-title">${esc(I18N.t('homeMapTitle'))}</h2>
        <div class="home-map__frame" id="homeMap"></div>
        <div class="map-legend">
          <span class="map-legend__item"><i class="map-legend__dot map-legend__dot--sights" aria-hidden="true"></i>${esc(I18N.t('sights'))}</span>
          <span class="map-legend__item"><i class="map-legend__dot map-legend__dot--enterprises" aria-hidden="true"></i>${esc(I18N.t('enterprises'))}</span>
          <span class="map-legend__item"><i class="map-legend__dot map-legend__dot--people" aria-hidden="true"></i>${esc(I18N.t('people'))}</span>
        </div>
        <a class="home-map__cta" href="#/map">${ICONS.map}<span>${esc(I18N.t('openBigMap'))}</span></a>
      </section>

      <div class="ornament ornament--bleed home-divider" aria-hidden="true"></div>

      <section class="home-cities container" id="homeCities" hidden>
        <h2 class="section-title">${esc(I18N.t('citiesTitle'))}</h2>
        <div id="citiesList" class="city-list"></div>
      </section>

      <footer class="page-footer">
        <div class="ornament ornament--bleed" aria-hidden="true"></div>
      </footer>`;

    loadAll().then(data => {
      if (!page.isConnected) return;
      SOURCES.forEach(source => {
        const countEl = page.querySelector(`[data-count="${source}"]`);
        if (countEl) countEl.textContent = I18N.t(META[source].countKey, { n: (data[source] || []).length });
      });
      const items = flattenData(data);
      initHomeMap('homeMap', items, 13, true);
    }).catch(() => {
      if (!page.isConnected) return;
      const status = page.querySelector('#homeStatus');
      if (!status) return;
      status.hidden = false;
      status.innerHTML = `${esc(I18N.t('errorLoad'))}<br><button class="status__retry" type="button">${esc(I18N.t('retry'))}</button>`;
      status.querySelector('.status__retry').addEventListener('click', () => navigate(parseRoute()));
    });

    loadData('cities').then(cities => {
      if (!page.isConnected) return;
      renderHomeCities(cities);
    }).catch(() => {});

    loadData('routes').then(routes => {
      if (!page.isConnected) return;
      renderHomeRoutes(routes);
    }).catch(() => {});
  }

  function renderHomeCities(cities) {
    const section = document.getElementById('homeCities');
    const list    = document.getElementById('citiesList');
    if (!section || !list || !Array.isArray(cities)) return;

    list.innerHTML = '';
    cities.forEach(city => {
      const a = document.createElement('a');
      a.className = 'city-item' + (city.slug === 'lida' ? ' city-item--primary' : '');
      a.href = city.slug === 'lida' ? '#/' : `#/city/${encodeURIComponent(city.slug)}`;

      const img = document.createElement('img');
      img.className = 'city-item__crest';
      img.src = fixPath(city.crest || city.cover);
      img.alt = city.name;
      img.loading = 'lazy';
      img.decoding = 'async';
      img.onerror = () => img.replaceWith(document.createTextNode(firstGlyph(city.name)));

      const body = document.createElement('span');
      body.className = 'city-item__body';
      const title = document.createElement('span');
      title.className = 'city-item__title';
      title.textContent = city.name;
      body.append(title);

      a.append(img, body);
      list.appendChild(a);
    });

    section.hidden = false;
  }

  /* ============================================================
     СПІС РАЗДЗЕЛА
     ============================================================ */
  function orderedItems(items, source) {
    if (source !== 'sights') return items.slice();
    const castleIdx = items.findIndex(i => i.id === 'lidski-zamak');
    if (castleIdx <= 0) return items.slice();
    const rest = items.slice();
    const [castle] = rest.splice(castleIdx, 1);
    return [castle, ...rest];
  }

  async function renderCity(app, page, slug) {
    if (slug === 'lida') {
      location.hash = '#/';
      return;
    }

    document.documentElement.lang = I18N.get();
    page.className = 'page page--section page__progress source-region';
    page.innerHTML = `<div class="container"><div id="status" class="status">${esc(I18N.t('loading'))}</div></div>`;

    let city = null;
    try {
      const cities = await loadData('cities');
      city = cities.find(c => c.slug === slug);
    } catch (e) {
      if (page.isConnected) showError(page, I18N.t('errorLoad'));
      return;
    }
    if (!page.isConnected) return;
    if (!city) { showError(page, I18N.t('cityNotFound')); return; }

    document.title = `${city.name} ${I18N.t('pageTitle')}`;
    page.innerHTML = `
      <header class="section-hero">
        <div class="container">
          <span class="eyebrow">${esc(I18N.t('citiesTitle'))}</span>
          <h1 class="section-hero__title">${esc(city.name)}</h1>
        </div>
        <div class="ornament ornament--bleed" aria-hidden="true"></div>
      </header>

      <section class="home-map container">
        <h2 class="section-title">${esc(I18N.t('cityMapTitle', { city: city.name }))}</h2>
        <div class="home-map__frame" id="cityMap"></div>
      </section>

      <div class="container">
        <div id="audioQueueMount"></div>
        <div id="status" class="skeleton skeleton--pulse" aria-hidden="true">
          <div class="skeleton__card"><div class="skeleton__media"></div><div class="skeleton__line"></div><div class="skeleton__line skeleton__line--short"></div></div>
        </div>
        <section id="itemList" class="sight-list" aria-label="${esc(city.name)}"></section>
      </div>`;

    try {
      const items = (await loadData('region')).filter(i => i.city_slug === slug);
      if (!page.isConnected) return;
      renderItemList(items, 'region', slug);
      renderAudioQueue(items, 'region', slug);
      initHomeMap('cityMap', items.map(i => ({ ...i, source: 'sights' })), 12, true);
    } catch (e) {
      if (page.isConnected) showError(page, I18N.t('errorLoad'));
    }
  }

  async function renderSection(app, page, source) {
    const meta = META[source];
    if (!meta) { renderHome(app, page); return; }

    document.documentElement.lang = I18N.get();
    document.title = `${I18N.t(meta.titleKey)} ${I18N.t('pageTitle')}`;
    page.className = `page page--section page__progress source-${source}`;

    page.innerHTML = `
      <header class="section-hero">
        <div class="container">
          <span class="eyebrow">${esc(I18N.t(source))}</span>
          <h1 class="section-hero__title">${esc(I18N.t(meta.titleKey))}</h1>
        </div>
        <div class="ornament ornament--bleed" aria-hidden="true"></div>
      </header>

      <div class="container">
        <div id="audioQueueMount"></div>
        <div id="status" class="skeleton skeleton--pulse" aria-hidden="true">
          <div class="skeleton__card"><div class="skeleton__media"></div><div class="skeleton__line"></div><div class="skeleton__line skeleton__line--short"></div></div>
        </div>
        <section id="itemList" class="sight-list" aria-label="${esc(I18N.t(meta.titleKey))}"></section>
      </div>`;

    try {
      const items = await loadData(source);
      if (!page.isConnected) return;
      renderItemList(items, source);
      renderAudioQueue(items, source);
    } catch (e) {
      if (!page.isConnected) return;
      const status = page.querySelector('#status');
      if (!status) return;
      status.className = 'status status--error';
      status.removeAttribute('aria-hidden');
      status.innerHTML = `${esc(I18N.t('errorLoad'))}<br><button class="status__retry" type="button">${esc(I18N.t('retry'))}</button>`;
      status.querySelector('.status__retry').addEventListener('click', () => navigate(parseRoute()));
    }
  }

  function renderItemList(items, source, citySlug) {
    const list   = document.getElementById('itemList');
    const status = document.getElementById('status');
    if (!list) return;

    const all = orderedItems(items.filter(i => i.id && i.title), source);
    if (status) status.style.display = 'none';
    list.innerHTML = '';
    list.classList.add(`sight-list--${source}`);

    if (!all.length) {
      const empty = document.createElement('div');
      empty.className = 'status status--empty';
      empty.textContent = I18N.t('empty');
      list.appendChild(empty);
      return;
    }

    const rows = document.createElement('div');
    rows.className = 'sight-rows';
    all.forEach(item => {
      rows.appendChild(buildSightRow(item, source, citySlug));
    });
    list.appendChild(rows);
  }

  /* ── Аўдыяплэйліст раздзела / горада / маршруту ── */
  function renderAudioQueue(items, source, citySlug, options) {
    const opts = options || {};
    const mount = document.getElementById(opts.mountId || 'audioQueueMount');
    if (!mount) return;
    const rawTracks = (opts.tracks || items || []).filter(item => item && item.audio && item.title);
    const tracks = opts.tracks ? rawTracks : orderedItems(rawTracks, source);
    if (!tracks.length) return;

    const hrefFor = opts.hrefFor || ((item) => source === 'region'
      ? `#/object/region/${encodeURIComponent(citySlug || item.city_slug)}/${encodeURIComponent(item.id)}`
      : `#/object/${source}/${encodeURIComponent(item.id)}`);
    const titleKey = opts.titleKey || 'audioQueueTitle';
    const leadKey = opts.leadKey || 'audioQueueLead';

    const section = document.createElement('section');
    section.className = 'audio-queue';
    section.innerHTML = `
      <div class="audio-queue__head">
        <div>
          <span class="audio-queue__eyebrow">${esc(I18N.t(titleKey))}</span>
          <p class="audio-queue__lead">${esc(I18N.t(leadKey))}</p>
        </div>
        <button class="audio-queue__start" type="button" id="aqStart">${ICONS.play}<span>${esc(I18N.t('audioQueueStart'))}</span></button>
      </div>
      <div class="audio-queue__player" id="aqPlayer" hidden>
        <audio id="aqAudio" preload="metadata"></audio>
        <div class="audio-queue__top">
          <div class="audio-queue__meta">
            <span class="audio-queue__eyebrow">${esc(I18N.t(titleKey))}</span>
            <a class="audio-queue__title" id="aqTitle" href="#/"></a>
          </div>
          <span class="audio-queue__count" id="aqCount"></span>
        </div>
        <div class="audio-queue__controls">
          <button class="audio-queue__btn" type="button" id="aqPrev" aria-label="${esc(I18N.t('audioQueuePrev'))}">${ICONS.prev}</button>
          <button class="audio-queue__btn audio-queue__btn--play" type="button" id="aqPlay" aria-label="${esc(I18N.t('audioPlay'))}">${ICONS.play}</button>
          <button class="audio-queue__btn" type="button" id="aqNext" aria-label="${esc(I18N.t('audioQueueNext'))}">${ICONS.next}</button>
          <div class="audio-queue__progress" id="aqProgress" role="slider" tabindex="0"
               aria-label="${esc(I18N.t('audioPlay'))}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
            <div class="audio-queue__track"><div class="audio-queue__fill" id="aqFill"></div></div>
          </div>
          <span class="audio-queue__time" id="aqTime">0:00 / 0:00</span>
          <button class="audio-queue__save" type="button" id="aqSave" aria-label="${esc(I18N.t('audioQueueSave'))}">${ICONS.download}<span>${esc(I18N.t('audioQueueSave'))}</span></button>
          <button class="audio-queue__close" type="button" id="aqClose" aria-label="${esc(I18N.t('audioQueueClose'))}">${ICONS.close}</button>
        </div>
      </div>`;
    mount.appendChild(section);

    const player = section.querySelector('#aqPlayer');
    const audio = section.querySelector('#aqAudio');
    const play = section.querySelector('#aqPlay');
    const fill = section.querySelector('#aqFill');
    const progress = section.querySelector('#aqProgress');
    const time = section.querySelector('#aqTime');
    const title = section.querySelector('#aqTitle');
    const count = section.querySelector('#aqCount');
    let index = 0;

    const fmt = (value) => {
      if (!isFinite(value)) value = 0;
      return `${Math.floor(value / 60)}:${pad2(Math.floor(value % 60))}`;
    };
    const setPlayIcon = (playing) => {
      play.innerHTML = playing ? ICONS.pause : ICONS.play;
      play.setAttribute('aria-label', I18N.t(playing ? 'audioPause' : 'audioPlay'));
    };
    const updateMediaSession = (item) => {
      if (!('mediaSession' in navigator)) return;
      try {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: item.title,
          artist: I18N.t(titleKey),
          album: I18N.t('appTitle') || 'ЛідаГід',
        });
      } catch (e) {}
    };
    const load = (nextIndex, autoplay) => {
      index = Math.max(0, Math.min(tracks.length - 1, nextIndex));
      const item = tracks[index];
      audio.src = fixPath(item.audio);
      title.textContent = item.title;
      title.href = hrefFor(item);
      count.textContent = `${index + 1} / ${tracks.length}`;
      fill.style.width = '0%';
      progress.setAttribute('aria-valuenow', '0');
      time.textContent = '0:00 / 0:00';
      updateMediaSession(item);
      if (autoplay) audio.play().catch(() => {});
    };
    const close = () => {
      audio.pause();
      player.hidden = true;
    };

    section.querySelector('#aqStart').addEventListener('click', () => {
      player.hidden = false;
      load(0, true);
    });
    play.addEventListener('click', () => { audio.paused ? audio.play() : audio.pause(); });
    section.querySelector('#aqPrev').addEventListener('click', () => {
      load(index - 1, !audio.paused);
    });
    section.querySelector('#aqNext').addEventListener('click', () => {
      load(index + 1, !audio.paused);
    });
    section.querySelector('#aqClose').addEventListener('click', close);
    section.querySelector('#aqSave').addEventListener('click', () => {
      cacheAudio(tracks.map(item => item.audio));
    });

    const seek = (clientX) => {
      const rect = progress.getBoundingClientRect();
      const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
      if (audio.duration) audio.currentTime = ratio * audio.duration;
    };
    progress.addEventListener('click', event => seek(event.clientX));
    progress.addEventListener('keydown', event => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      audio.currentTime = Math.max(0, audio.currentTime + (event.key === 'ArrowRight' ? 5 : -5));
    });

    audio.addEventListener('loadedmetadata', () => {
      time.textContent = `${fmt(audio.currentTime)} / ${fmt(audio.duration)}`;
    });
    audio.addEventListener('timeupdate', () => {
      const duration = audio.duration || 0;
      const percent = duration ? (audio.currentTime / duration) * 100 : 0;
      fill.style.width = percent + '%';
      progress.setAttribute('aria-valuenow', String(Math.round(percent)));
      time.textContent = `${fmt(audio.currentTime)} / ${fmt(duration)}`;
    });
    audio.addEventListener('play', () => setPlayIcon(true));
    audio.addEventListener('pause', () => setPlayIcon(false));
    audio.addEventListener('ended', () => {
      if (index < tracks.length - 1) load(index + 1, true);
      else setPlayIcon(false);
    });

    if ('mediaSession' in navigator) {
      const handlers = {
        play: () => audio.play(),
        pause: () => audio.pause(),
        previoustrack: () => load(index - 1, true),
        nexttrack: () => load(index + 1, true),
        seekbackward: () => { audio.currentTime = Math.max(0, audio.currentTime - 15); },
        seekforward: () => { audio.currentTime = Math.min(audio.duration || 1e9, audio.currentTime + 15); },
      };
      Object.entries(handlers).forEach(([action, handler]) => {
        try { navigator.mediaSession.setActionHandler(action, handler); } catch (e) {}
      });
    }
  }

  function cacheAudio(urls) {
    const list = [...new Set((urls || []).filter(Boolean).map(fixPath))];
    if (!list.length) return;
    if (!('serviceWorker' in navigator)) {
      showToast(I18N.t('audioQueueOffline'));
      return;
    }
    showToast(I18N.t('audioQueueSaving'));
    navigator.serviceWorker.ready
      .then(registration => {
        const worker = registration.active || navigator.serviceWorker.controller;
        if (!worker) throw new Error('no worker');
        worker.postMessage({ type: 'CACHE_URLS', urls: list });
      })
      .catch(() => showToast(I18N.t('audioQueueOffline')));
  }

  function buildSightRow(item, source, citySlug) {
    const a = document.createElement('a');
    a.className = `sight-row sight-row--${source}`;
    a.href = source === 'region'
      ? `#/object/region/${encodeURIComponent(citySlug)}/${encodeURIComponent(item.id)}`
      : `#/object/${source}/${encodeURIComponent(item.id)}`;

    const media = item.image
      ? `<span class="sight-row__media"><img class="sight-row__img" src="${esc(fixPath(item.image))}" alt="${esc(item.title)}" loading="lazy" decoding="async"></span>`
      : `<span class="sight-row__media"><span class="sight-row__monogram" aria-hidden="true">${esc(firstGlyph(item.title))}</span></span>`;

    a.innerHTML = `
      ${media}
      <span class="sight-row__body">
        <span class="sight-row__title">${esc(item.title)}</span>
      </span>
      <span class="sight-row__arrow" aria-hidden="true">→</span>`;
    return a;
  }

  /* ============================================================
     АРТЫКУЛ
     ============================================================ */
  async function renderObject(app, page, source, id, citySlug) {
    if (!SOURCES.includes(source) && source !== 'region') { navigate({ view: 'home' }); return; }

    document.documentElement.lang = I18N.get();
    page.className = `page page--object page__progress source-${source}`;

    let items = [], obj = null;
    try {
      items = await loadData(source);
      obj = items.find(i => String(i.id) === String(id)) || null;
    } catch (e) {
      if (page.isConnected) showError(page, I18N.t('errorObj'));
      return;
    }
    if (!page.isConnected) return;
    if (!obj) { showError(page, I18N.t('errorNotFound')); return; }

    document.title = `${obj.title} ${I18N.t('pageTitle')}`;
    populateObject(page, obj, source);
  }

  function populateObject(page, obj, source) {
    page.innerHTML = '';

    const shots = [obj.image, ...(Array.isArray(obj.gallery) ? obj.gallery : [])].filter(Boolean);
    const heroSrc = shots[0];
    const meta = META[source];

    const hero = document.createElement('div');
    hero.className = 'hero';
    const chipParts = [I18N.t(meta.sourceKey), obj.typeLabel, obj.period].filter(Boolean);
    hero.innerHTML = `
      <div class="hero__media" id="heroMedia">
        ${heroSrc
          ? `<img class="hero__img" src="${esc(fixPath(heroSrc))}" alt="${esc(obj.title)}" fetchpriority="high" decoding="async">`
          : `<div class="hero__monogram" aria-hidden="true">${esc(firstGlyph(obj.title))}</div>`}
        <span class="hero__scrim" aria-hidden="true"></span>
      </div>
      <div class="hero__caption">
        <div class="hero__inner">
          <h1 class="hero__title">${esc(obj.title)}</h1>
          ${chipParts.length ? `<span class="hero__chip">${esc(chipParts.join(' · '))}</span>` : ''}
        </div>
      </div>`;
    page.appendChild(hero);

    const layout = document.createElement('div');
    layout.className = 'object-layout';
    const main = document.createElement('div');
    main.className = 'object-main';
    const aside = document.createElement('div');
    aside.className = 'object-aside';

    const player = buildAudioPlayer(obj);
    main.appendChild(player);

    const facts = [obj.typeLabel, obj.period, obj.address].filter(Boolean);
    if (facts.length) {
      const box = document.createElement('div');
      box.className = 'facts';
      facts.forEach(f => {
        const s = document.createElement('span');
        s.className = 'fact-chip';
        s.textContent = f;
        box.appendChild(s);
      });
      main.appendChild(box);
    }

    const article = document.createElement('div');
    article.className = 'article article--dropcap';
    article.innerHTML = obj.description || I18N.t('noDesc');
    main.appendChild(article);

    /* Дадатковыя фота — асобна ад галоўнага, каб не было дубля. */
    const extraShots = Array.isArray(obj.gallery) ? obj.gallery.filter(Boolean) : [];
    if (extraShots.length) main.appendChild(buildGallery(extraShots, obj.title));

    const quiz = buildQuiz(obj, source);
    if (quiz) main.appendChild(quiz);

    if (obj.lat && obj.lng) {
      const wrap = document.createElement('div');
      wrap.className = 'mini-map';
      const frame = document.createElement('div');
      frame.className = 'mini-map__frame';
      frame.id = 'miniMap';
      wrap.appendChild(frame);
      wrap.appendChild(buildMapChooser(obj, 'mini-map__link'));
      aside.appendChild(wrap);
    }

    layout.append(main, aside);
    page.appendChild(layout);

    activateAudioPlayer(player, obj);
    if (obj.lat && obj.lng) initHomeMap('miniMap', [{ ...obj, source }], 16, false);
  }

  /* ── Аўдыяплэер ── */
  function buildAudioPlayer(obj) {
    const player = document.createElement('div');
    player.className = 'audio-player';
    if (!obj.audio) { player.hidden = true; player.dataset.noAudio = '1'; return player; }

    player.innerHTML = `
      <div class="audio-player__row">
        <button type="button" class="audio-player__play" id="apPlay" aria-label="${esc(I18N.t('audioPlay'))}">${ICONS.play}</button>
        <span class="audio-wave" aria-hidden="true"><span class="audio-wave__bar"></span><span class="audio-wave__bar"></span><span class="audio-wave__bar"></span></span>
        <div class="audio-player__main">
          <div class="audio-player__progress" id="apProgress" role="slider" tabindex="0"
               aria-label="${esc(I18N.t('audioPlay'))}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
            <div class="audio-player__track"><div class="audio-player__fill" id="apFill"></div></div>
          </div>
          <div class="audio-player__time" id="apTime">0:00 / 0:00</div>
        </div>
      </div>
      <div class="audio-player__tools">
        <button type="button" class="audio-player__skip" id="apBack" aria-label="${esc(I18N.t('audioBack15'))}">−15</button>
        <button type="button" class="audio-player__skip" id="apFwd"  aria-label="${esc(I18N.t('audioFwd15'))}">+15</button>
        <button type="button" class="audio-player__save" id="apSave" aria-label="${esc(I18N.t('audioDownload'))}" title="${esc(I18N.t('audioDownload'))}">${ICONS.download}</button>
        <div class="audio-player__speed" role="group" aria-label="${esc(I18N.t('audioSpeed'))}">
          ${[1, 1.25, 1.5].map(s => `<button type="button" class="audio-player__speed-btn" data-speed="${s}" aria-pressed="${s === 1}">${s}×</button>`).join('')}
        </div>
      </div>
      <audio id="apAudio" preload="metadata" hidden>
        <source type="audio/mpeg" src="${esc(fixPath(obj.audio))}">
        ${esc(I18N.t('audioNotSupported'))}
      </audio>`;
    return player;
  }

  function activateAudioPlayer(player, obj) {
    if (player.dataset.noAudio) return;
    const audio = player.querySelector('#apAudio');
    const play  = player.querySelector('#apPlay');
    const fill  = player.querySelector('#apFill');
    const time  = player.querySelector('#apTime');
    const prog  = player.querySelector('#apProgress');

    const fmt = (s) => { if (!isFinite(s)) s = 0; const m = Math.floor(s / 60); const x = Math.floor(s % 60); return `${m}:${pad2(x)}`; };
    const setIcon = (playing) => {
      play.innerHTML = playing ? ICONS.pause : ICONS.play;
      play.setAttribute('aria-label', I18N.t(playing ? 'audioPause' : 'audioPlay'));
    };

    play.addEventListener('click', () => { audio.paused ? audio.play() : audio.pause(); });
    player.querySelector('#apBack').addEventListener('click', () => { audio.currentTime = Math.max(0, audio.currentTime - 15); });
    player.querySelector('#apFwd').addEventListener('click',  () => { audio.currentTime = Math.min(audio.duration || 1e9, audio.currentTime + 15); });

    const seek = (clientX) => {
      const rect = prog.getBoundingClientRect();
      const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
      if (audio.duration) audio.currentTime = ratio * audio.duration;
    };
    prog.addEventListener('click', (e) => seek(e.clientX));
    prog.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      audio.currentTime = Math.max(0, audio.currentTime + (e.key === 'ArrowRight' ? 5 : -5));
    });

    player.querySelectorAll('.audio-player__speed-btn').forEach(b => {
      b.addEventListener('click', () => {
        audio.playbackRate = Number(b.dataset.speed);
        player.querySelectorAll('.audio-player__speed-btn').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
      });
    });
    player.querySelector('#apSave').addEventListener('click', () => cacheAudio([obj.audio]));

    audio.addEventListener('loadedmetadata', () => { time.textContent = `${fmt(audio.currentTime)} / ${fmt(audio.duration)}`; });
    audio.addEventListener('timeupdate', () => {
      const d = audio.duration || 0;
      const pct = d ? (audio.currentTime / d) * 100 : 0;
      fill.style.width = pct + '%';
      prog.setAttribute('aria-valuenow', String(Math.round(pct)));
      time.textContent = `${fmt(audio.currentTime)} / ${fmt(d)}`;
    });
    audio.addEventListener('play',  () => { player.classList.add('audio-player--playing'); setIcon(true); });
    audio.addEventListener('pause', () => { player.classList.remove('audio-player--playing'); setIcon(false); });
    audio.addEventListener('ended', () => { player.classList.remove('audio-player--playing'); setIcon(false); });
  }

  /* ── Галерэя ── */
  function buildGallery(paths, title) {
    const total = paths.length;
    const wrap = document.createElement('div');
    wrap.className = 'gallery';

    const viewport = document.createElement('div');
    viewport.className = 'gallery__viewport';

    const track = document.createElement('div');
    track.className = 'gallery__track';
    track.tabIndex = 0;
    track.setAttribute('role', 'group');
    track.setAttribute('aria-label', I18N.t('galleryLabel', { total }));

    paths.forEach((path, i) => {
      const img = document.createElement('img');
      img.className = 'gallery__image';
      img.src = fixPath(path);
      img.alt = I18N.t('galleryAlt', { title, n: i + 1, total });
      img.loading = i === 0 ? 'eager' : 'lazy';
      img.decoding = 'async';
      img.draggable = false;
      track.appendChild(img);
    });

    const counter = document.createElement('span');
    counter.className = 'gallery__counter';

    const dots = document.createElement('div');
    dots.className = 'gallery__dots';
    let shown = -1;

    const goTo = (i) => { track.scrollLeft = track.clientWidth * Math.max(0, Math.min(total - 1, i)); };

    const dotButtons = paths.map((_, i) => {
      const dot = document.createElement('button');
      dot.type = 'button';
      dot.className = 'gallery__dot';
      dot.setAttribute('aria-label', I18N.t('galleryGoTo', { n: i + 1, total }));
      dot.addEventListener('click', () => goTo(i));
      dots.appendChild(dot);
      return dot;
    });

    const makeArrow = (kind, icon, labelKey) => {
      const arrow = document.createElement('button');
      arrow.type = 'button';
      arrow.className = `gallery__arrow gallery__arrow--${kind}`;
      arrow.innerHTML = icon;
      arrow.setAttribute('aria-label', I18N.t(labelKey));
      return arrow;
    };
    const prev = makeArrow('prev', ICONS.prev, 'galleryPrev');
    const next = makeArrow('next', ICONS.next, 'galleryNext');
    prev.addEventListener('click', () => goTo(shown - 1));
    next.addEventListener('click', () => goTo(shown + 1));

    const sync = () => {
      const width = track.clientWidth || 1;
      const index = Math.max(0, Math.min(total - 1, Math.round(track.scrollLeft / width)));
      if (index === shown) return;
      shown = index;
      counter.textContent = `${index + 1} / ${total}`;
      dotButtons.forEach((dot, i) => i === index ? dot.setAttribute('aria-current', 'true') : dot.removeAttribute('aria-current'));
      prev.disabled = index === 0;
      next.disabled = index === total - 1;
    };

    track.addEventListener('scroll', sync, { passive: true });
    track.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      goTo(shown + (e.key === 'ArrowRight' ? 1 : -1));
    });

    viewport.append(track, prev, next, counter);
    wrap.append(viewport, dots);
    sync();
    return wrap;
  }

  /* ── Квіз ── */
  function buildQuiz(obj, source) {
    const quiz = obj.quiz;
    if (!quiz || !Array.isArray(quiz.options) || !quiz.options.length) return null;
    const correctIndex = Number.isInteger(quiz.correctIndex) ? quiz.correctIndex : 0;

    const block = document.createElement('details');
    block.className = 'quiz';
    const summary = document.createElement('summary');
    summary.className = 'quiz__summary';
    const title = document.createElement('h2');
    title.className = 'quiz__title';
    title.textContent = I18N.t('quizTitle');
    const chevron = document.createElement('span');
    chevron.className = 'quiz__chevron';
    chevron.innerHTML = ICONS.down;
    summary.append(title, chevron);

    const body = document.createElement('div');
    body.className = 'quiz__body';
    const question = document.createElement('p');
    question.className = 'quiz__question';
    question.textContent = quiz.question || '';
    const options = document.createElement('div');
    options.className = 'quiz__options';
    options.setAttribute('role', 'group');
    options.setAttribute('aria-label', quiz.question || I18N.t('quizTitle'));
    const feedback = document.createElement('p');
    feedback.className = 'quiz__feedback';
    feedback.setAttribute('role', 'status');
    feedback.setAttribute('aria-live', 'polite');
    const explanation = document.createElement('p');
    explanation.className = 'quiz__explanation';
    explanation.hidden = true;
    if (quiz.explanation) explanation.textContent = quiz.explanation;

    const buttons = quiz.options.map((option, index) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'quiz__option';
      btn.textContent = option;
      btn.addEventListener('click', () => answer(index, true));
      options.appendChild(btn);
      return btn;
    });

    function answer(index, userAction) {
      const isCorrect = index === correctIndex;
      buttons.forEach((btn, i) => {
        btn.disabled = true;
        btn.classList.toggle('quiz__option--correct', i === correctIndex);
        btn.classList.toggle('quiz__option--wrong', i === index && !isCorrect);
        if (i === index) btn.setAttribute('aria-current', 'true');
      });
      feedback.classList.toggle('quiz__feedback--correct', isCorrect);
      feedback.classList.toggle('quiz__feedback--wrong', !isCorrect);
      feedback.textContent = isCorrect
        ? I18N.t('quizCorrect')
        : I18N.t('quizWrong') + ' ' + I18N.t('quizAnswer', { answer: quiz.options[correctIndex] });
      if (quiz.explanation) explanation.hidden = false;
      if (isCorrect && userAction) quizMarkDone(source, obj.id);
    }

    if (quizIsDone(source, obj.id)) answer(correctIndex, false);

    body.append(question, options, feedback, explanation);
    block.append(summary, body);
    return block;
  }

  /* ── Празрыстая шапка над hero ── */
  function observeHero() {
    const hero = document.getElementById('heroMedia');
    if (!hero || !_el.topbar) return;
    _el.topbar.classList.add('topbar--over-hero');
    const io = new IntersectionObserver((entries) => {
      entries.forEach(e => _el.topbar.classList.toggle('topbar--over-hero', e.isIntersecting));
    }, { rootMargin: '-64px 0px 0px 0px', threshold: 0 });
    io.observe(hero);
  }

  /* ── Аўтахаванне шапкі ── */
  function initScrollChrome() {
    window.addEventListener('scroll', () => {
      const y = window.scrollY || window.pageYOffset || 0;
      const onObject = !!(_route && _route.view === 'object');
      const hide = onObject && y > _lastScrollY && y > 80;
      const show = !onObject || y < _lastScrollY || y <= 80;
      if (hide && !_chromeHidden) { document.body.classList.add('nav-hidden'); _chromeHidden = true; }
      else if (show && _chromeHidden) { document.body.classList.remove('nav-hidden'); _chromeHidden = false; }
      _lastScrollY = y;
    }, { passive: true });
  }

  /* ============================================================
     МАРШРУТЫ
     ============================================================ */
  function formatRouteDistance(meters) {
    const value = Number(meters) || 0;
    if (value >= 1000) {
      const lang = I18N.get();
      return I18N.t('routeKm', { value: (value / 1000).toFixed(2).replace('.', lang === 'en' ? '.' : ',') });
    }
    return I18N.t('routeMeters', { value });
  }

  function routeCardChips(route) {
    const count = Array.isArray(route.stops) ? route.stops.length : 0;
    return [
      I18N.t('routeStopsCount', { n: count }),
      route.distance_label || formatRouteDistance(route.distance_m),
      route.walk_label,
      route.visit_label,
    ].filter(Boolean);
  }

  function buildRouteCard(route) {
    const a = document.createElement('a');
    a.className = 'route-card';
    a.href = `#/route/${encodeURIComponent(route.id)}`;
    const media = route.image
      ? `<span class="route-card__media"><img class="route-card__img" src="${esc(fixPath(route.image))}" alt="" loading="lazy" decoding="async"></span>`
      : '';
    const chips = routeCardChips(route).map(text => `<span class="route-chip">${esc(text)}</span>`).join('');
    a.innerHTML = `
      ${media}
      <span class="route-card__body">
        <span class="route-card__eyebrow">${esc(route.eyebrow || I18N.t('routeEyebrow'))}</span>
        <span class="route-card__title">${esc(route.title)}</span>
        <span class="route-card__desc">${esc(route.description || '')}</span>
        <span class="route-card__stats">${chips}</span>
        <span class="route-card__cta">${esc(I18N.t('routeOpen'))} <span aria-hidden="true">→</span></span>
      </span>`;
    return a;
  }

  function renderHomeRoutes(routes) {
    const section = document.getElementById('homeRoutes');
    const list = document.getElementById('homeRoutesList');
    if (!section || !list || !Array.isArray(routes) || !routes.length) return;
    list.innerHTML = '';
    routes.slice(0, 2).forEach(route => {
      if (route && route.id && route.title) list.appendChild(buildRouteCard(route));
    });
    if (list.children.length) section.hidden = false;
  }

  async function renderRoutes(app, page) {
    document.documentElement.lang = I18N.get();
    document.title = `${I18N.t('routesTitle')} ${I18N.t('pageTitle')}`;
    page.className = 'page page--routes page__progress';

    page.innerHTML = `
      <header class="section-hero">
        <div class="container">
          <span class="eyebrow">${esc(I18N.t('routesEyebrow'))}</span>
          <h1 class="section-hero__title">${esc(I18N.t('routesTitle'))}</h1>
          <p class="routes-lead">${esc(I18N.t('routesLead'))}</p>
        </div>
        <div class="ornament ornament--bleed" aria-hidden="true"></div>
      </header>
      <div class="container">
        <div id="routesList" class="routes-list">
          <div class="status">${esc(I18N.t('loading'))}</div>
        </div>
      </div>`;

    try {
      const routes = await loadData('routes');
      if (!page.isConnected) return;
      const list = page.querySelector('#routesList');
      if (!list) return;
      list.innerHTML = '';
      const valid = (routes || []).filter(r => r && r.id && r.title);
      if (!valid.length) {
        const empty = document.createElement('div');
        empty.className = 'status status--empty';
        empty.textContent = I18N.t('empty');
        list.appendChild(empty);
        return;
      }
      valid.forEach(route => list.appendChild(buildRouteCard(route)));
    } catch (e) {
      if (page.isConnected) showError(page, I18N.t('errorLoad'));
    }
  }

  async function renderRoute(app, page, id) {
    document.documentElement.lang = I18N.get();
    page.className = 'page page--route page__progress';
    page.innerHTML = `<div class="container"><div class="status">${esc(I18N.t('loading'))}</div></div>`;

    let route = null;
    const data = {};
    try {
      const routes = await loadData('routes');
      route = (routes || []).find(r => String(r.id) === String(id)) || null;
      if (!route) {
        if (page.isConnected) showError(page, I18N.t('routeNotFound'));
        return;
      }
      const sources = [...new Set((route.stops || []).map(s => s && s.source).filter(s => SOURCES.includes(s)))];
      const pairs = await Promise.all(sources.map(async source => [source, await loadData(source)]));
      pairs.forEach(([source, items]) => { data[source] = items; });
    } catch (e) {
      if (page.isConnected) showError(page, I18N.t('errorLoad'));
      return;
    }
    if (!page.isConnected) return;

    const stops = [];
    (route.stops || []).forEach(stop => {
      if (!stop) return;
      const item = (data[stop.source] || []).find(i => String(i.id) === String(stop.id));
      if (!item) return;
      stops.push({
        ...item,
        source: stop.source,
        originalTitle: item.title,
        title: stop.label || item.title,
        note: stop.note || '',
        leg_m: Number(stop.leg_m) || 0,
        leg_min: Number(stop.leg_min) || 0,
        href: `#/object/${stop.source}/${encodeURIComponent(stop.id)}`,
        stopIndex: stops.length + 1,
      });
    });

    const returnLeg = route.return_leg || null;
    document.title = `${route.title} ${I18N.t('pageTitle')}`;

    const stats = [
      { label: I18N.t('routeStatStops'), value: String(stops.length) },
      { label: I18N.t('routeStatDistance'), value: route.distance_label || formatRouteDistance(route.distance_m || 0) },
      { label: I18N.t('routeStatWalk'), value: route.walk_label || '' },
      { label: I18N.t('routeStatWithStops'), value: route.visit_label || '' },
    ].filter(s => s.value);

    page.innerHTML = `
      <header class="section-hero">
        <div class="container">
          <span class="eyebrow">${esc(route.eyebrow || I18N.t('routeEyebrow'))}</span>
          <h1 class="section-hero__title">${esc(route.title)}</h1>
          <p class="routes-lead">${esc(route.description || '')}</p>
        </div>
        <div class="ornament ornament--bleed" aria-hidden="true"></div>
      </header>

      <div class="container route-layout">
        <div class="route-stats">
          ${stats.map(s => `<div class="route-stat"><span class="route-stat__value">${esc(s.value)}</span><span class="route-stat__label">${esc(s.label)}</span></div>`).join('')}
        </div>

        <section class="route-map-card" aria-labelledby="routeMapTitle">
          <h2 class="section-title" id="routeMapTitle">${esc(I18N.t('routeMapTitle'))}</h2>
          <div class="route-map__frame" id="routeMap"></div>
        </section>

        <div id="routeAudioMount"></div>

        <section class="route-stops-block" aria-labelledby="routeStopsTitle">
          <h2 class="section-title" id="routeStopsTitle">${esc(I18N.t('routeStopsTitle'))}</h2>
          <ol class="route-stops" id="routeStops"></ol>
        </section>

        <p class="route-note">${esc(I18N.t('routeDisclaimer'))}</p>
      </div>`;

    const stopsList = page.querySelector('#routeStops');
    if (stopsList) {
      stops.forEach((stop, index) => {
        let nextLeg = null;
        if (index < stops.length - 1) {
          const nextStop = stops[index + 1];
          nextLeg = { m: nextStop.leg_m, min: nextStop.leg_min };
        } else if (returnLeg) {
          nextLeg = { m: returnLeg.leg_m, min: returnLeg.leg_min };
        }
        let legText = '';
        if (nextLeg && (nextLeg.m || nextLeg.min)) {
          const legKey = index === stops.length - 1 ? 'routeLegToReturn' : 'routeLegToNext';
          legText = I18N.t(legKey, {
            distance: formatRouteDistance(nextLeg.m || 0),
            time: I18N.t('routeWalkMin', { n: nextLeg.min || 0 }),
          });
        }

        const li = document.createElement('li');
        li.className = 'route-stop';
        const a = document.createElement('a');
        a.className = 'route-stop__link';
        a.href = stop.href;
        const media = stop.image
          ? `<img class="route-stop__img" src="${esc(fixPath(stop.image))}" alt="" loading="lazy" decoding="async">`
          : `<span class="sight-row__monogram" aria-hidden="true">${esc(firstGlyph(stop.title))}</span>`;
        const eyebrow = I18N.t('routeStopLabel', { n: index + 1 }) +
          (stop.originalTitle && stop.originalTitle !== stop.title ? ' · ' + stop.originalTitle : '');
        a.innerHTML = `
          <span class="route-stop__num" aria-hidden="true">${index + 1}</span>
          <span class="route-stop__media route-stop__media--${esc(stop.source)}">${media}</span>
          <span class="route-stop__body">
            <span class="route-stop__eyebrow">${esc(eyebrow)}</span>
            <span class="route-stop__title">${esc(stop.title)}</span>
            ${stop.note ? `<span class="route-stop__note">${esc(stop.note)}</span>` : ''}
            ${legText ? `<span class="route-stop__leg">${esc(legText)}</span>` : ''}
          </span>
          <span class="route-stop__arrow" aria-hidden="true">→</span>`;
        li.appendChild(a);
        stopsList.appendChild(li);
      });

      if (returnLeg && stops.length) {
        const li = document.createElement('li');
        li.className = 'route-stop route-stop--return';
        const time = I18N.t('routeWalkMin', { n: returnLeg.leg_min || 0 });
        li.innerHTML = `
          <span class="route-stop__num" aria-hidden="true">↺</span>
          <span class="route-stop__body">
            <span class="route-stop__eyebrow">${esc(I18N.t('routeFinishLabel'))}</span>
            <span class="route-stop__title">${esc(returnLeg.label || '')}</span>
            ${returnLeg.note ? `<span class="route-stop__note">${esc(returnLeg.note)}</span>` : ''}
            <span class="route-stop__leg">${esc(formatRouteDistance(returnLeg.leg_m || 0) + ' · ' + time)}</span>
          </span>`;
        stopsList.appendChild(li);
      }
    }

    initRouteMap('routeMap', stops);
    renderAudioQueue(stops, 'route', null, {
      mountId: 'routeAudioMount',
      tracks: stops,
      hrefFor: stop => stop.href,
      titleKey: 'routeAudioTitle',
      leadKey: 'routeAudioLead',
    });
  }

  function initRouteMap(containerId, stops) {
    const el = document.getElementById(containerId);
    if (!el) return;
    const points = (stops || []).filter(s => s.lat && s.lng);
    if (typeof L === 'undefined') {
      el.classList.add('route-map__fallback');
      el.innerHTML = `<p>${esc(I18N.t('mapOffline'))}</p>`;
      return;
    }
    if (!points.length) { el.hidden = true; return; }

    const map = L.map(containerId, { zoomControl: true, scrollWheelZoom: false })
      .setView([points[0].lat, points[0].lng], 15);
    _maps.push(map);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxZoom: 19,
    }).addTo(map);

    const coords = points.map(p => [p.lat, p.lng]);
    const brick = (getComputedStyle(document.documentElement).getPropertyValue('--brick') || '').trim() || '#9c3b2a';
    L.polyline([...coords, coords[0]], { color: brick, weight: 4, opacity: 0.85, lineJoin: 'round' }).addTo(map);

    points.forEach((stop, index) => {
      const icon = L.divIcon({
        className: '',
        html: `<div class="map-pin map-pin--route${index === 0 ? ' map-pin--route-start' : ''}">${index + 1}</div>`,
        iconSize: [30, 30],
        iconAnchor: [15, 15],
        popupAnchor: [0, -15],
      });
      const marker = L.marker([stop.lat, stop.lng], { icon, title: stop.title }).addTo(map);
      const popup = document.createElement('div');
      popup.className = 'map-popup';
      if (stop.image) {
        const img = document.createElement('img');
        img.className = 'map-popup__img';
        img.src = fixPath(stop.image);
        img.alt = stop.title;
        img.style.objectPosition = stop.source === 'people' ? 'top' : '';
        popup.appendChild(img);
      }
      const src = document.createElement('span');
      src.className = 'map-popup__source';
      src.textContent = I18N.t('routeStopLabel', { n: index + 1 });
      const lnk = document.createElement('a');
      lnk.className = 'map-popup__title';
      lnk.href = stop.href;
      lnk.textContent = stop.title;
      popup.append(src, lnk);
      marker.bindPopup(popup, { maxWidth: 230, className: 'map-popup-wrap' });
      marker.on('click', () => map.setView([stop.lat, stop.lng], 16));
    });

    map.fitBounds(coords, { padding: [32, 32] });
  }

  /* ============================================================
     КАРТА
     ============================================================ */
  function renderMapScreen(app, page) {
    document.documentElement.lang = I18N.get();
    document.title = `${I18N.t('mapTitle')} ${I18N.t('pageTitle')}`;
    page.className = 'page page--map page__progress';

    page.innerHTML = `
      <div class="mapscreen" id="mapscreen">
        <div class="mapscreen__map" id="bigMap"></div>
        <div class="mapscreen__filters" id="mapFilters" role="group" aria-label="${esc(I18N.t('mapLegend'))}">
          <button type="button" class="map-filter" data-filter="all" aria-pressed="true">${esc(I18N.t('mapAll'))}</button>
          <button type="button" class="map-filter" data-filter="sights" aria-pressed="false">${esc(I18N.t('mapSights'))}</button>
          <button type="button" class="map-filter" data-filter="enterprises" aria-pressed="false">${esc(I18N.t('mapEnterprises'))}</button>
          <button type="button" class="map-filter" data-filter="people" aria-pressed="false">${esc(I18N.t('mapPeople'))}</button>
        </div>
        <div class="map-legend" aria-label="${esc(I18N.t('mapLegend'))}">
          <span class="map-legend__item"><i class="map-legend__dot map-legend__dot--sights" aria-hidden="true"></i>${esc(I18N.t('sights'))}</span>
          <span class="map-legend__item"><i class="map-legend__dot map-legend__dot--enterprises" aria-hidden="true"></i>${esc(I18N.t('enterprises'))}</span>
          <span class="map-legend__item"><i class="map-legend__dot map-legend__dot--people" aria-hidden="true"></i>${esc(I18N.t('people'))}</span>
        </div>
        <button type="button" class="mapscreen__locate" id="locateBtn" aria-label="${esc(I18N.t('mapMyLocation'))}">${ICONS.locate}</button>
      </div>`;

    const el = document.getElementById('bigMap');
    if (typeof L === 'undefined') {
      el.outerHTML = `<div class="mapscreen__fallback" id="bigMap"><p>${esc(I18N.t('mapOffline'))}</p><div id="mapFallbackList"></div></div>`;
      const filters = document.getElementById('mapFilters');
      if (filters) filters.hidden = true;
      const legend = page.querySelector('.map-legend');
      if (legend) legend.hidden = true;
      const locate = document.getElementById('locateBtn');
      if (locate) locate.hidden = true;

      loadAll().then(data => {
        if (!page.isConnected) return;
        const box = document.getElementById('mapFallbackList');
        if (!box) return;
        SOURCES.forEach(source => {
          const items = data[source] || [];
          if (!items.length) return;
          const h = document.createElement('h2');
          h.className = 'section-title';
          h.textContent = I18N.t(META[source].titleKey);
          const ul = document.createElement('ul');
          items.forEach(it => {
            const li = document.createElement('li');
            const a = document.createElement('a');
            a.href = `#/object/${source}/${encodeURIComponent(it.id)}`;
            a.textContent = it.title;
            li.appendChild(a);
            ul.appendChild(li);
          });
          box.append(h, ul);
        });
      }).catch(() => {});
      return;
    }

    _map = L.map('bigMap', { zoomControl: true }).setView([53.8918, 25.3021], 13);
    _maps.push(_map);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxZoom: 19,
    }).addTo(_map);

    const card = document.createElement('div');
    card.className = 'map-card';
    card.id = 'mapCard';
    document.getElementById('mapscreen').appendChild(card);

    _mapLayer = (typeof L.markerClusterGroup === 'function')
      ? L.markerClusterGroup({ showCoverageOnHover: false, maxClusterRadius: 48, disableClusteringAtZoom: 17 }).addTo(_map)
      : L.layerGroup().addTo(_map);

    const buttons = Array.from(page.querySelectorAll('.map-filter'));
    buttons.forEach(btn => btn.addEventListener('click', () => applyMapFilter(btn.dataset.filter, buttons)));

    loadAll().then(data => {
      if (!page.isConnected || !_map) return;
      _mapItems = flattenData(data);
      applyMapFilter('all', buttons);
    }).catch(() => {
      if (!page.isConnected) return;
      el.outerHTML = `<div class="mapscreen__fallback"><p>${esc(I18N.t('errorLoad'))}</p></div>`;
    });

    document.getElementById('locateBtn').addEventListener('click', locateMe);
  }

  function sourceIcon(source) {
    const uiSource = source === 'region' ? 'sights' : source;
    const icon = uiSource === 'enterprises' ? ICONS.factory : uiSource === 'people' ? ICONS.person : ICONS.building;
    return L.divIcon({
      className: '',
      html: `<div class="map-pin map-pin--${uiSource}">${icon}</div>`,
      iconSize: [30, 30],
      iconAnchor: [15, 15],
      popupAnchor: [0, -15],
    });
  }

  function applyMapFilter(filter, buttons) {
    _mapFilter = filter || 'all';
    buttons.forEach(btn => btn.setAttribute('aria-pressed', String(btn.dataset.filter === _mapFilter)));
    if (!_map || !_mapLayer) return;

    _mapLayer.clearLayers();
    const items = _mapFilter === 'all' ? _mapItems : _mapItems.filter(i => i.source === _mapFilter);
    const pts = [];

    items.forEach(item => {
      if (!item.lat || !item.lng) return;
      pts.push([item.lat, item.lng]);
      L.marker([item.lat, item.lng], { icon: sourceIcon(item.source), title: item.title })
        .addTo(_mapLayer)
        .on('click', () => showMapCard(item));
    });

    if (pts.length === 1) _map.setView(pts[0], 15);
    else if (pts.length) _map.fitBounds(pts, { padding: [40, 40] });
  }

  function osmLink(item) {
    return `https://www.openstreetmap.org/?mlat=${item.lat}&mlon=${item.lng}#map=17/${item.lat}/${item.lng}`;
  }

  function mapProviders(item) {
    const lat = item.lat, lng = item.lng, title = encodeURIComponent(item.title || '');
    return [
      { label: 'Google Maps',   href: `https://www.google.com/maps/search/?api=1&query=${lat},${lng}` },
      { label: 'Apple Maps',    href: `https://maps.apple.com/?ll=${lat},${lng}&q=${title}` },
      { label: 'Яндекс.Карты',  href: `https://yandex.by/maps/?ll=${lng},${lat}&z=17&pt=${lng},${lat}` },
      { label: 'OpenStreetMap', href: osmLink(item) },
    ];
  }

  function buildMapChooser(item, triggerClass, openUp) {
    const details = document.createElement('details');
    details.className = 'map-choose' + (openUp ? ' map-choose--up' : '');
    details.innerHTML = `
      <summary class="map-choose__trigger ${triggerClass || ''}">
        ${ICONS.map}<span>${esc(I18N.t('howToGet'))}</span>
      </summary>
      <ul class="map-choose__menu" role="menu">
        ${mapProviders(item).map(p =>
          `<li role="none"><a class="map-choose__item" role="menuitem" target="_blank" rel="noopener" href="${esc(p.href)}">${esc(p.label)}</a></li>`
        ).join('')}
      </ul>`;
    details.querySelectorAll('.map-choose__item').forEach(a =>
      a.addEventListener('click', () => { details.open = false; }));
    return details;
  }

  function showMapCard(item) {
    const card = document.getElementById('mapCard');
    if (!card) return;
    const source = item.source || 'sights';
    card.className = `map-card map-card--${source}`;
    card.innerHTML = `
      <button type="button" class="map-card__close" aria-label="${esc(I18N.t('shareClose'))}">${ICONS.close}</button>
      ${item.image ? `<img class="map-card__img" src="${esc(fixPath(item.image))}" alt="${esc(item.title)}">` : ''}
      <div class="map-card__body">
        <span class="map-card__source">${esc(sourceLabel(source))}</span>
        <h2 class="map-card__title">${esc(item.title)}</h2>
        <p class="map-card__desc">${esc(itemDesc(item))}</p>
        <div class="map-card__actions">
          <a class="map-card__btn map-card__btn--primary" href="#/object/${source}/${encodeURIComponent(item.id)}">${esc(I18N.t('mapOpen'))}</a>
        </div>
      </div>`;
    card.querySelector('.map-card__actions')
      .appendChild(buildMapChooser(item, 'map-card__btn map-card__btn--ghost', true));
    card.querySelector('.map-card__close').addEventListener('click', () => card.classList.remove('map-card--open'));
    card.classList.add('map-card--open');
    if (_map) _map.setView([item.lat, item.lng], 16);
  }

  function locateMe() {
    if (!navigator.geolocation) { showToast(I18N.t('mapLocateError')); return; }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (!_map) return;
        const ll = [pos.coords.latitude, pos.coords.longitude];
        L.circleMarker(ll, { radius: 8, color: '#fff', weight: 2, fillColor: '#9c3b2a', fillOpacity: 1 }).addTo(_map);
        _map.setView(ll, 15);
      },
      () => showToast(I18N.t('mapLocateError')),
      { enableHighAccuracy: true, timeout: 8000 }
    );
  }

  function killMap() {
    _maps.forEach(m => { try { m.remove(); } catch (e) {} });
    _maps.length = 0;
    _map = null;
    _mapLayer = null;
  }

  function initHomeMap(containerId, items, zoom, interactive = true) {
    const el = document.getElementById(containerId);
    if (!el) return;
    if (typeof L === 'undefined') { el.hidden = true; return; }

    const map = L.map(containerId, { zoomControl: true, scrollWheelZoom: false })
      .setView([53.8918, 25.3021], zoom || 13);
    _maps.push(map);

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxZoom: 19,
    }).addTo(map);

    const cluster = interactive && items.length > 8 && typeof L.markerClusterGroup === 'function'
      ? L.markerClusterGroup({
          showCoverageOnHover: false,
          maxClusterRadius: 40,
          spiderfyOnMaxZoom: true,
          disableClusteringAtZoom: 15,
        })
      : null;
    const markerLayer = cluster || map;

    const pts = [];
    items.forEach(item => {
      if (!item.lat || !item.lng) return;
      const source = item.source || 'sights';
      const uiSource = source === 'region' ? 'sights' : source;
      pts.push([item.lat, item.lng]);
      const marker = L.marker([item.lat, item.lng], {
        icon: sourceIcon(source),
        interactive: interactive,
        keyboard: interactive,
        title: item.title,
      }).addTo(markerLayer);
      if (!interactive) return;

      const popup = document.createElement('div');
      popup.className = `map-popup map-popup--${uiSource}`;
      if (item.image) {
        const img = document.createElement('img');
        img.src = fixPath(item.image);
        img.alt = item.title;
        img.className = 'map-popup__img';
        popup.appendChild(img);
      }
      const src = document.createElement('span');
      src.className = 'map-popup__source';
      src.textContent = sourceLabel(source);
      const lnk = document.createElement('a');
      lnk.href = item.city_slug
        ? `#/object/region/${encodeURIComponent(item.city_slug)}/${encodeURIComponent(item.id)}`
        : `#/object/${source}/${encodeURIComponent(item.id)}`;
      lnk.className = 'map-popup__title';
      lnk.textContent = item.title;
      popup.append(src, lnk);

      marker.bindPopup(popup, { maxWidth: 220, className: 'map-popup-wrap' })
        .on('click', () => map.setView([item.lat, item.lng], 16));
    });

    if (cluster) map.addLayer(cluster);
    if (pts.length === 1) map.setView(pts[0], zoom || 15);
    else if (pts.length) map.fitBounds(pts, { padding: [30, 30] });
  }

  /* ============================================================
     ПРАГРЭС КВІЗАЎ
     ============================================================ */
  const QUIZ_KEY = 'lidagid_quiz_progress';
  function quizDoneList() {
    try {
      const list = JSON.parse(localStorage.getItem(QUIZ_KEY) || '[]');
      return Array.isArray(list) ? list.filter(k => typeof k === 'string') : [];
    } catch (e) { return []; }
  }
  function quizIsDone(source, id) { return quizDoneList().includes(`${source}/${id}`); }
  function quizMarkDone(source, id) {
    const list = quizDoneList();
    const key = `${source}/${id}`;
    if (list.includes(key)) return;
    list.push(key);
    try { localStorage.setItem(QUIZ_KEY, JSON.stringify(list)); } catch (e) {}
  }

  /* ============================================================
     ПАМЫЛКІ
     ============================================================ */
  function showError(page, message) {
    page.innerHTML = `
      <div class="container">
        <div class="status status--error">
          ${esc(message)}<br><br>
          <a href="#/">${esc(I18N.t('errorGoHome'))}</a>
        </div>
      </div>`;
  }

  /* ============================================================
     АКНО «ПАДЗЯЛІЦЦА»
     ============================================================ */
  const PHONE_PATH = 'M6.62 10.79c1.44 2.83 3.76 5.14 6.59 6.59l2.2-2.2c.27-.27.67-.36 1.02-.24' +
    ' 1.12.37 2.33.57 3.57.57.55 0 1 .45 1 1V20c0 .55-.45 1-1 1-9.39 0-17-7.61-17-17 0-.55.45-1 1-1h3.5' +
    'c.55 0 1 .45 1 1 0 1.25.2 2.45.57 3.57.11.35.03.74-.25 1.02l-2.2 2.2z';

  const SHARE_NETWORKS = [
    { id: 'telegram', name: 'Telegram', color: '#2aabee',
      href: (url, title) => `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(title)}`,
      icon: (c) => `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="#fff" d="M21.9 4.1 3 11.5c-.9.3-.9 1.4 0 1.7l4.5 1.5 1.7 5.1c.2.7 1.1.9 1.6.3l2.3-2.4 4.7 3.5c.6.4 1.4.1 1.5-.6l3.3-15.1c.2-.9-.6-1.6-1.4-1.4Z"/><path fill="${c}" d="m9.7 14.3 8.6-6.1-7 7-.3 3.2z"/></svg>` },
    { id: 'viber', name: 'Viber', color: '#7360f2',
      href: (url, title) => `viber://forward?text=${encodeURIComponent(title + ' ' + url)}`,
      icon: () => `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="#fff" d="${PHONE_PATH}"/></svg>` },
    { id: 'whatsapp', name: 'WhatsApp', color: '#25d366',
      href: (url, title) => `https://api.whatsapp.com/send?text=${encodeURIComponent(title + ' ' + url)}`,
      icon: (c) => `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="#fff" d="M12 2.9a9.1 9.1 0 0 0-7.8 13.6L2.8 21.2l4.8-1.3A9.1 9.1 0 1 0 12 2.9Z"/><g transform="translate(4.7 4.7) scale(0.61)"><path fill="${c}" d="${PHONE_PATH}"/></g></svg>` },
    { id: 'vk', name: 'VK', color: '#4c75a3',
      href: (url, title) => `https://vk.com/share.php?url=${encodeURIComponent(url)}&title=${encodeURIComponent(title)}`,
      icon: () => `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><text x="12" y="16.4" text-anchor="middle" font-family="Roboto, Arial, sans-serif" font-size="10.5" font-weight="700" fill="#fff">VK</text></svg>` },
    { id: 'facebook', name: 'Facebook', color: '#1877f2',
      href: (url) => `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`,
      icon: () => `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><text x="12" y="17.4" text-anchor="middle" font-family="Roboto, Arial, sans-serif" font-size="16" font-weight="700" fill="#fff">f</text></svg>` },
    { id: 'x', name: 'X', color: '#10151c',
      href: (url, title) => `https://twitter.com/intent/tweet?url=${encodeURIComponent(url)}&text=${encodeURIComponent(title)}`,
      icon: () => `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="#fff" d="M4.4 3.5h4.4l3.9 5.4 4.5-5.4h2.5l-6 7.1 6.4 9.9h-4.4l-4.2-5.7-4.8 5.7H4.2l6.4-7.6z"/></svg>` },
    { id: 'email', name: 'E-mail', color: '#6b5f57',
      href: (url, title) => `mailto:?subject=${encodeURIComponent(title)}&body=${encodeURIComponent(url)}`,
      icon: () => `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><rect x="3" y="5.5" width="18" height="13" rx="2.5" fill="none" stroke="#fff" stroke-width="1.7"/><path d="M4.6 7.4 12 12.8l7.4-5.4" fill="none" stroke="#fff" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>` },
  ];

  let _shareModal = null;
  let _shareButton = null;

  const NATIVE_SHARE_ICON = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v11"/><path d="m7.8 7.2 4.2-4.2 4.2 4.2"/><path d="M5.5 12.5v6a1.5 1.5 0 0 0 1.5 1.5h10a1.5 1.5 0 0 0 1.5-1.5v-6"/></svg>`;

  function ensureShareModal() {
    if (_shareModal) return _shareModal;
    const modal = document.createElement('div');
    modal.className = 'share-modal';
    modal.hidden = true;

    const backdrop = document.createElement('div');
    backdrop.className = 'share-modal__backdrop';

    const dialog = document.createElement('div');
    dialog.className = 'share-modal__dialog';
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-labelledby', 'shareModalLabel');

    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'share-modal__close';
    close.innerHTML = ICONS.close;

    const qr = document.createElement('div');
    qr.className = 'share-modal__qr';
    const hint = document.createElement('p');
    hint.className = 'share-modal__hint';
    const divider = document.createElement('hr');
    divider.className = 'share-modal__divider';
    const label = document.createElement('h2');
    label.className = 'share-modal__label';
    label.id = 'shareModalLabel';
    const socials = document.createElement('div');
    socials.className = 'share-modal__socials';
    const copy = document.createElement('button');
    copy.type = 'button';
    copy.className = 'share-modal__copy';
    copy.innerHTML = ICONS.link;
    const copyText = document.createElement('span');
    copyText.className = 'share-modal__copy-label';
    copy.appendChild(copyText);
    copy.addEventListener('click', async () => {
      try { await copyToClipboard(location.href); closeShareModal(); showToast(I18N.t('linkCopied')); }
      catch (e) { showToast(I18N.t('shareFailed')); }
    });

    dialog.append(close, qr, hint, divider, label, socials, copy);
    modal.append(backdrop, dialog);
    document.body.appendChild(modal);

    backdrop.addEventListener('click', closeShareModal);
    close.addEventListener('click', closeShareModal);
    _shareModal = modal;
    return modal;
  }

  function fillShareModal(modal) {
    const url = location.href;
    const title = document.title;
    modal.querySelector('.share-modal__close').setAttribute('aria-label', I18N.t('shareClose'));
    modal.querySelector('.share-modal__hint').textContent = I18N.t('qrHint');
    modal.querySelector('.share-modal__label').textContent = I18N.t('shareTo');
    modal.querySelector('.share-modal__copy-label').textContent = I18N.t('shareCopyLink');

    const qr = modal.querySelector('.share-modal__qr');
    qr.innerHTML = '';
    const svg = qrSvg(url);
    if (svg) qr.innerHTML = svg;
    else {
      const p = document.createElement('p');
      p.className = 'share-modal__error';
      p.textContent = I18N.t('qrUnavailable');
      qr.appendChild(p);
    }

    const socials = modal.querySelector('.share-modal__socials');
    socials.innerHTML = '';
    SHARE_NETWORKS.forEach(net => {
      const a = document.createElement('a');
      a.className = 'share-social';
      a.href = net.href(url, title);
      if (net.id !== 'email') { a.target = '_blank'; a.rel = 'noopener noreferrer'; }
      a.setAttribute('aria-label', I18N.t('shareToNetwork', { network: net.name }));
      const icon = document.createElement('span');
      icon.className = 'share-social__icon';
      icon.style.background = net.color;
      icon.innerHTML = net.icon(net.color);
      const name = document.createElement('span');
      name.className = 'share-social__name';
      name.textContent = net.name;
      a.append(icon, name);
      socials.appendChild(a);
    });

    if (navigator.share) {
      const more = document.createElement('button');
      more.type = 'button';
      more.className = 'share-social share-social--native';
      more.setAttribute('aria-label', I18N.t('shareMore'));
      more.addEventListener('click', async () => {
        try { await navigator.share({ title, url }); closeShareModal(); } catch (e) {}
      });
      const icon = document.createElement('span');
      icon.className = 'share-social__icon';
      icon.style.background = 'var(--text)';
      icon.innerHTML = NATIVE_SHARE_ICON;
      const name = document.createElement('span');
      name.className = 'share-social__name';
      name.textContent = I18N.t('shareMore');
      more.append(icon, name);
      socials.appendChild(more);
    }
  }

  function openShareModal(trigger) {
    const modal = ensureShareModal();
    fillShareModal(modal);
    modal.hidden = false;
    document.body.classList.add('share-open');
    if (trigger) trigger.setAttribute('aria-expanded', 'true');
    modal.querySelector('.share-modal__close').focus();
    document.addEventListener('keydown', onShareKeydown);
  }

  function closeShareModal() {
    if (!_shareModal || _shareModal.hidden) return;
    _shareModal.hidden = true;
    document.body.classList.remove('share-open');
    document.removeEventListener('keydown', onShareKeydown);
    if (_shareButton && !_shareButton.hidden) {
      _shareButton.setAttribute('aria-expanded', 'false');
      _shareButton.focus();
    }
  }

  function onShareKeydown(e) {
    if (!_shareModal || _shareModal.hidden) return;
    if (e.key === 'Escape') { e.preventDefault(); closeShareModal(); return; }
    if (e.key !== 'Tab') return;
    const items = _shareModal.querySelectorAll('button, a[href]');
    if (!items.length) return;
    const first = items[0], last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }

  async function copyToClipboard(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return;
    }
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-1000px';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    if (!ok) throw new Error('copy failed');
  }

  function qrSvg(text) {
    if (typeof qrcode !== 'function') return null;
    try {
      const qr = qrcode(0, 'M');
      qr.addData(text, 'Byte');
      qr.make();
      return qr.createSvgTag({ cellSize: 4, margin: 8, scalable: true, title: I18N.t('qrTitle'), alt: I18N.t('qrAlt') });
    } catch (e) { return null; }
  }

  /* ============================================================
     ЗАПУСК
     ============================================================ */
  function onInternalLinkClick(event) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    const link = target.closest('a[href]');
    if (!link || link.target || link.hasAttribute('download')) return;

    const href = link.getAttribute('href');
    if (!href) return;
    const url = new URL(link.href, location.href);
    if (url.origin !== location.origin || !url.hash.startsWith('#/')) return;
    const path = url.pathname.replace(/\/+$/, '');
    if (path && !/\/index\.html?$/i.test(path)) return;

    event.preventDefault();
    if (location.hash === url.hash) navigate(parseRoute());
    else location.hash = url.hash;
  }

  function init() {
    buildShell();
    initScrollChrome();
    if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
    document.addEventListener('click', onInternalLinkClick);
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', event => {
        if (event.data && event.data.type === 'CACHE_DONE') {
          showToast(I18N.t('audioQueueSaved', { n: event.data.done }));
        }
      });
    }
    window.addEventListener('hashchange', () => navigate(parseRoute()));
    navigate(parseRoute());
  }

  document.readyState === 'loading'
    ? document.addEventListener('DOMContentLoaded', init)
    : init();
})();
