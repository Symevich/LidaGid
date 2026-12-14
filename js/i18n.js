/* ============================================================
   i18n.js — слоўнік ЛідаГіда
   Тры мовы: 'be' (беларуская), 'ru' (русский), 'en' (English).
   Усе тэксты інтэрфейсу жывуць тут, каб іх можна было правяраць
   і перакладаць асобна ад кода.
   ============================================================ */

const I18N = (() => {
  const STORAGE_KEY = 'lidagid_lang';
  const SUPPORTED   = ['be', 'ru', 'en'];
  const DEFAULT     = 'be';

  const STRINGS = {
    /* ─────────────────────────── БЕЛАРУСКАЯ ─────────────────────────── */
    be: {
      appTitle:          'Аўдыёгід па горадзе Ліда',
      sights:            'Славутасці',
      enterprises:       'Прадпрыемствы',
      people:            'Вядомыя людзі',
      sightsTitle:       'Славутасці Ліды',
      enterprisesTitle:  'Прадпрыемствы Ліды',
      peopleTitle:       'Вядомыя людзі Ліды',
      back:              'Назад',
      loading:           'Загрузка дадзеных…',
      loadingObj:        'Загрузка матэрыялу…',
      errorLoad:         'Не ўдалося загрузіць дадзеныя. Паспрабуйце абнавіць старонку.',
      errorObj:          'Памылка загрузкі дадзеных. Паспрабуйце пазней.',
      errorNotFound:     'Матэрыял не знойдзены.',
      errorGoHome:       'Вярнуцца на галоўную',
      empty:             'Тут пакуль няма матэрыялаў.',
      noDesc:            '<p>Апісанне адсутнічае.</p>',
      noTitle:           'Без назвы',
      audioNotSupported: 'Ваш браузер не падтрымлівае аўдыёэлемент.',
      pageTitle:         '| ЛідаГід',
      retry:             'Паўтарыць',
      brand:             'ЛідаГід',

      /* ── Навігацыя ── */
      navHome:           'Галоўная',
      navSights:         'Славутасці',
      navEnterprises:    'Прадпрыемствы',
      navPeople:         'Людзі',
      navRoutes:         'Маршруты',
      navMap:            'Карта',
      navSections:       'Раздзелы гіда',

      /* ── Галоўная ── */
      homeEyebrow:       'Аўдыёгід па горадзе',
      homeTitle:         'Ліда',
      homeLead:          'Славутасці, прадпрыемствы і людзі горада — у адным гідзе.',
      citiesTitle:       'Гарады Гродзенскай вобласці',
      citySights:        'Славутасці: {count}',
      cityMapTitle:      'Карта: {city}',
      cityNotFound:      'Горад не знойдзены.',
      sightsDesc:        'Замкі, храмы, помнікі і мясціны, з якіх пачынаецца Ліда.',
      enterprisesDesc:   'Прадпрыемствы, якія фарміруюць эканоміку і вобраз горада.',
      peopleDesc:        'Людзі, чые імёны і справы звязаны з Лідай.',
      countSights:       '{n} славутасцяў',
      countEnterprises:  '{n} прадпрыемстваў',
      countPeople:       '{n} чалавек',
      badgeSights:       'Візітоўка Ліды',
      badgeEnterprises:  'З Ліды',
      badgePeople:       'З Ліды',
      sourceSights:      'Славутасць',
      sourceEnterprises: 'Прадпрыемства',
      sourcePeople:      'Чалавек',
      sightsLead:        'Мясціны, з якіх пачынаецца знаёмства з Лідай.',
      enterprisesLead:   'Прадпрыемствы, якія ствараюць працоўную гісторыю горада.',
      peopleLead:        'Людзі, чые лёсы і справы пакінулі след у Лідзе.',

      /* ── Аб'ект ── */
      howToGet:          'Як дабрацца',
      audioPlay:         'Прайграць',
      audioPause:        'Пауза',
      audioBack15:       'Назад на 15 секунд',
      audioFwd15:        'Наперад на 15 секунд',
      audioSpeed:        'Хуткасць',
      audioQueueTitle:   'Аўдыягіст',
      audioQueueLead:    'Слухайце аб’екты па парадку.',
      audioQueueStart:   'Уключыць',
      audioQueueSave:    'Спампаваць аўдыё',
      audioQueueSaving:  'Захоўваем аўдыё для офлайна…',
      audioQueueSaved:   'Аўдыё захавана для офлайна: {n}',
      audioQueueOffline: 'Афлайн-захаванне даступнае пасля першай загрузкі сайта.',
      audioQueueClose:   'Закрыць плэйліст',
      audioQueuePrev:    'Папярэдні трэк',
      audioQueueNext:    'Наступны трэк',
      audioDownload:     'Спампаваць аўдыё',
      badgeFirst:        'Першы крок',
      badgeLida:         'Лідскі даследчык',
      badgeRegion:       'Вандроўнік',
      badgeAll:          'Увесь рэгіён',
      badgeAudio:        'Аўдыяфіл',

      /* ── Квіз ── */
      quizTitle:         'Праверце сябе',
      quizCorrect:       'Правільна!',
      quizWrong:         'Няправільна.',
      quizAnswer:        'Правільны адказ: {answer}',

      /* ── Галерэя ── */
      galleryLabel:      'Фотаздымкі: {total}',
      galleryAlt:        '{title} — фота {n} з {total}',
      galleryGoTo:       'Паказаць фота {n} з {total}',
      galleryPrev:       'Папярэдняе фота',
      galleryNext:       'Наступнае фота',

      /* ── Падзяліцца ── */
      share:             'Падзяліцца',
      shareAria:         'Падзяліцца спасылкай на гэтую старонку',
      shareTo:           'Падзяліцца ў…',
      shareToNetwork:    'Падзяліцца ў {network}',
      shareCopyLink:     'Скапіяваць спасылку',
      shareMore:         'Яшчэ…',
      shareClose:        'Зачыніць акно',
      qrAlt:             'QR-код са спасылкай на гэтую старонку',
      qrTitle:           'Спасылка на старонку',
      qrHint:            'Навядзіце камеру тэлефона на код, каб адкрыць старонку',
      qrUnavailable:     'Не ўдалося згенераваць QR-код.',
      linkCopied:        'Спасылка скапіравана',
      shareFailed:       'Не ўдалося скапіяваць спасылку',

      /* ── Карта ── */
      homeMapTitle:      'Ліда на карце',
      openBigMap:        'Адкрыць вялікую карту',
      mapTitle:          'Карта Ліды',
      mapMyLocation:     'Маё месцазнаходжанне',
      mapOffline:        'Карта недаступная без інтэрнэту',
      mapLocateError:    'Не ўдалося вызначыць месцазнаходжанне',
      mapOpen:           'Адкрыць',
      mapAll:            'Усе',
      mapSights:         'Славутасці',
      mapEnterprises:    'Прадпрыемствы',
      mapPeople:         'Людзі',
      mapLegend:         'Легенда',

      /* ── Маршруты ── */
      homeRoutesTitle:   'Маршруты па Лідзе',
      routesEyebrow:     'Маршруты',
      routesTitle:       'Маршруты Ліды',
      routesLead:        'Гатовыя пешаходныя маршруты па гістарычным цэнтры Ліды з картай, аўдыягідам і падрабязнымі прыпынкамі.',
      routeEyebrow:      'Пешаходны маршрут',
      routeNotFound:     'Маршрут не знойдзены.',
      routeOpen:         'Адкрыць маршрут',
      routeStatStops:    'Пункты',
      routeStatDistance: 'Даўжыня',
      routeStatWalk:     'Ход',
      routeStatWithStops:'З аглядам',
      routeStopsCount:   "{n} аб'ектаў",
      routeMapTitle:     'Карта маршруту',
      routeStopsTitle:   'Пункты маршруту',
      routeAudioTitle:   'Аўдыягіст маршруту',
      routeAudioLead:    'Слухайце пункты маршруту па парадку.',
      routeStartPoint:   'Пачатак маршруту',
      routeLegToNext:    'Да наступнага пункта: {distance} · {time}',
      routeLegToReturn:  'Вяртанне да замка: {distance} · {time}',
      routeWalkMin:      '{n} хв',
      routeKm:           '{value} км',
      routeMeters:       '{value} м',
      routeStopLabel:    'Пункт {n}',
      routeFinishLabel:  'Фініш',
      routeDisclaimer:   'Разліковы маршрут па карце: яго яшчэ не праходзілі пешшу, таму час і адлегласці могуць крыху адрознівацца.',
    },

    /* ─────────────────────────── РУССКИЙ ─────────────────────────── */
    ru: {
      appTitle:          'Аудиогид по городу Лида',
      sights:            'Достопримечательности',
      enterprises:       'Предприятия',
      people:            'Известные люди',
      sightsTitle:       'Достопримечательности Лиды',
      enterprisesTitle:  'Предприятия Лиды',
      peopleTitle:       'Известные люди Лиды',
      back:              'Назад',
      loading:           'Загрузка данных…',
      loadingObj:        'Загрузка материала…',
      errorLoad:         'Не удалось загрузить данные. Попробуйте обновить страницу.',
      errorObj:          'Ошибка загрузки данных. Попробуйте позже.',
      errorNotFound:     'Материал не найден.',
      errorGoHome:       'Вернуться на главную',
      empty:             'Здесь пока нет материалов.',
      noDesc:            '<p>Описание отсутствует.</p>',
      noTitle:           'Без названия',
      audioNotSupported: 'Ваш браузер не поддерживает аудиоэлемент.',
      pageTitle:         '| ЛидаГид',
      retry:             'Повторить',
      brand:             'ЛидаГид',

      navHome:           'Главная',
      navSights:         'Достопримечательности',
      navEnterprises:    'Предприятия',
      navPeople:         'Люди',
      navRoutes:         'Маршруты',
      navMap:            'Карта',
      navSections:       'Разделы гида',

      homeEyebrow:       'Аудиогид по городу',
      homeTitle:         'Лида',
      homeLead:          'Достопримечательности, предприятия и люди города — в одном гиде.',
      citiesTitle:       'Города Гродненской области',
      citySights:        'Достопримечательности: {count}',
      cityMapTitle:      'Карта: {city}',
      cityNotFound:      'Город не найден.',
      sightsDesc:        'Замки, храмы, памятники и места, с которых начинается Лида.',
      enterprisesDesc:   'Предприятия, которые формируют экономику и облик города.',
      peopleDesc:        'Люди, чьи имена и дела связаны с Лидой.',
      countSights:       '{n} достопримечательностей',
      countEnterprises:  '{n} предприятий',
      countPeople:       '{n} человек',
      badgeSights:       'Визитка Лиды',
      badgeEnterprises:  'Из Лиды',
      badgePeople:       'Из Лиды',
      sourceSights:      'Достопримечательность',
      sourceEnterprises: 'Предприятие',
      sourcePeople:      'Человек',
      sightsLead:        'Места, с которых начинается знакомство с Лидой.',
      enterprisesLead:   'Предприятия, которые создают трудовую историю города.',
      peopleLead:        'Люди, чьи судьбы и дела оставили след в Лиде.',

      howToGet:          'Как добраться',
      audioPlay:         'Воспроизвести',
      audioPause:        'Пауза',
      audioBack15:       'Назад на 15 секунд',
      audioFwd15:        'Вперёд на 15 секунд',
      audioSpeed:        'Скорость',
      audioQueueTitle:   'Аудиогид',
      audioQueueLead:    'Слушайте объекты по порядку.',
      audioQueueStart:   'Включить',
      audioQueueSave:    'Скачать аудио',
      audioQueueSaving:  'Сохраняем аудио для офлайна…',
      audioQueueSaved:   'Аудио сохранено для офлайна: {n}',
      audioQueueOffline: 'Офлайн-сохранение доступно после первой загрузки сайта.',
      audioQueueClose:   'Закрыть плейлист',
      audioQueuePrev:    'Предыдущий трек',
      audioQueueNext:    'Следующий трек',
      audioDownload:     'Скачать аудио',
      badgeFirst:        'Первый шаг',
      badgeLida:         'Лидский исследователь',
      badgeRegion:       'Путешественник',
      badgeAll:          'Весь регион',
      badgeAudio:        'Аудиофил',

      quizTitle:         'Проверьте себя',
      quizCorrect:       'Правильно!',
      quizWrong:         'Неправильно.',
      quizAnswer:        'Правильный ответ: {answer}',

      galleryLabel:      'Фотографии: {total}',
      galleryAlt:        '{title} — фото {n} из {total}',
      galleryGoTo:       'Показать фото {n} из {total}',
      galleryPrev:       'Предыдущее фото',
      galleryNext:       'Следующее фото',

      share:             'Поделиться',
      shareAria:         'Поделиться ссылкой на эту страницу',
      shareTo:           'Поделиться в…',
      shareToNetwork:    'Поделиться в {network}',
      shareCopyLink:     'Скопировать ссылку',
      shareMore:         'Ещё…',
      shareClose:        'Закрыть окно',
      qrAlt:             'QR-код со ссылкой на эту страницу',
      qrTitle:           'Ссылка на страницу',
      qrHint:            'Наведите камеру телефона на код, чтобы открыть страницу',
      qrUnavailable:     'Не удалось сгенерировать QR-код.',
      linkCopied:        'Ссылка скопирована',
      shareFailed:       'Не удалось скопировать ссылку',

      homeMapTitle:      'Лида на карте',
      openBigMap:        'Открыть большую карту',
      mapTitle:          'Карта Лиды',
      mapMyLocation:     'Моё местоположение',
      mapOffline:        'Карта недоступна без интернета',
      mapLocateError:    'Не удалось определить местоположение',
      mapOpen:           'Открыть',
      mapAll:            'Все',
      mapSights:         'Достопримечательности',
      mapEnterprises:    'Предприятия',
      mapPeople:         'Люди',
      mapLegend:         'Легенда',

      /* ── Маршруты ── */
      homeRoutesTitle:   'Маршруты по Лиде',
      routesEyebrow:     'Маршруты',
      routesTitle:       'Маршруты Лиды',
      routesLead:        'Готовые пешеходные маршруты по историческому центру Лиды с картой, аудиогидом и подробными остановками.',
      routeEyebrow:      'Пешеходный маршрут',
      routeNotFound:     'Маршрут не найден.',
      routeOpen:         'Открыть маршрут',
      routeStatStops:    'Точки',
      routeStatDistance: 'Длина',
      routeStatWalk:     'Ходьба',
      routeStatWithStops:'С осмотром',
      routeStopsCount:   '{n} объектов',
      routeMapTitle:     'Карта маршрута',
      routeStopsTitle:   'Точки маршрута',
      routeAudioTitle:   'Аудиогид маршрута',
      routeAudioLead:    'Слушайте точки маршрута по порядку.',
      routeStartPoint:   'Начало маршрута',
      routeLegToNext:    'До следующей точки: {distance} · {time}',
      routeLegToReturn:  'Возвращение к замку: {distance} · {time}',
      routeWalkMin:      '{n} мин',
      routeKm:           '{value} км',
      routeMeters:       '{value} м',
      routeStopLabel:    'Точка {n}',
      routeFinishLabel:  'Финиш',
      routeDisclaimer:   'Расчётный маршрут по карте: его ещё не проходили пешком, поэтому время и расстояния могут немного отличаться.',
    },

    /* ─────────────────────────── ENGLISH ─────────────────────────── */
    en: {
      appTitle:          'Audio guide to the city of Lida',
      sights:            'Sights',
      enterprises:       'Enterprises',
      people:            'Famous people',
      sightsTitle:       'Sights of Lida',
      enterprisesTitle:  'Lida Enterprises',
      peopleTitle:       'Famous People of Lida',
      back:              'Back',
      loading:           'Loading data…',
      loadingObj:        'Loading the article…',
      errorLoad:         'Could not load the data. Try refreshing the page.',
      errorObj:          'Could not load the data. Please try again later.',
      errorNotFound:     'The article was not found.',
      errorGoHome:       'Back to the home page',
      empty:             'There is nothing here yet.',
      noDesc:            '<p>No description available.</p>',
      noTitle:           'Untitled',
      audioNotSupported: 'Your browser does not support the audio element.',
      pageTitle:         '| LidaGid',
      retry:             'Retry',
      brand:             'LidaGid',

      navHome:           'Home',
      navSights:         'Sights',
      navEnterprises:    'Enterprises',
      navPeople:         'People',
      navRoutes:         'Routes',
      navMap:            'Map',
      navSections:       'Guide sections',

      homeEyebrow:       'Audio guide to the city',
      homeTitle:         'Lida',
      homeLead:          'Sights, enterprises and people of the city in one guide.',
      citiesTitle:       'Towns of Grodno Region',
      citySights:        'Sights: {count}',
      cityMapTitle:      'Map: {city}',
      cityNotFound:      'Town not found.',
      sightsDesc:        'Castles, churches, monuments and places that tell the story of Lida.',
      enterprisesDesc:   'The enterprises that shape the city’s economy and character.',
      peopleDesc:        'People whose names and deeds are linked to Lida.',
      countSights:       '{n} sights',
      countEnterprises:  '{n} enterprises',
      countPeople:       '{n} people',
      badgeSights:       'Lida’s landmark',
      badgeEnterprises:  'From Lida',
      badgePeople:       'From Lida',
      sourceSights:      'Sight',
      sourceEnterprises: 'Enterprise',
      sourcePeople:      'Person',
      sightsLead:        'The places where a visit to Lida begins.',
      enterprisesLead:   'The enterprises that write the city’s working history.',
      peopleLead:        'People whose lives and work left a mark on Lida.',

      howToGet:          'How to get there',
      audioPlay:         'Play',
      audioPause:        'Pause',
      audioBack15:       'Back 15 seconds',
      audioFwd15:        'Forward 15 seconds',
      audioSpeed:        'Speed',
      audioQueueTitle:   'Audio guide',
      audioQueueLead:    'Listen to the objects in order.',
      audioQueueStart:   'Play all',
      audioQueueSave:    'Download audio',
      audioQueueSaving:  'Saving audio for offline use…',
      audioQueueSaved:   'Audio saved for offline use: {n}',
      audioQueueOffline: 'Offline saving is available after the first site load.',
      audioQueueClose:   'Close playlist',
      audioQueuePrev:    'Previous track',
      audioQueueNext:    'Next track',
      audioDownload:     'Download audio',
      badgeFirst:        'First step',
      badgeLida:         'Lida explorer',
      badgeRegion:       'Traveller',
      badgeAll:          'Whole region',
      badgeAudio:        'Audio lover',

      quizTitle:         'Test yourself',
      quizCorrect:       'Correct!',
      quizWrong:         'Not quite.',
      quizAnswer:        'The correct answer is: {answer}',

      galleryLabel:      'Photos: {total}',
      galleryAlt:        '{title} — photo {n} of {total}',
      galleryGoTo:       'Show photo {n} of {total}',
      galleryPrev:       'Previous photo',
      galleryNext:       'Next photo',

      share:             'Share',
      shareAria:         'Share a link to this page',
      shareTo:           'Share to…',
      shareToNetwork:    'Share to {network}',
      shareCopyLink:     'Copy the link',
      shareMore:         'More…',
      shareClose:        'Close the window',
      qrAlt:             'QR code with the link to this page',
      qrTitle:           'Link to the page',
      qrHint:            'Point your phone camera at the code to open the page',
      qrUnavailable:     'Could not generate the QR code.',
      linkCopied:        'Link copied',
      shareFailed:       'Could not copy the link',

      homeMapTitle:      'Lida on the map',
      openBigMap:        'Open the big map',
      mapTitle:          'Map of Lida',
      mapMyLocation:     'My location',
      mapOffline:        'The map is unavailable offline',
      mapLocateError:    'Could not determine your location',
      mapOpen:           'Open',
      mapAll:            'All',
      mapSights:         'Sights',
      mapEnterprises:    'Enterprises',
      mapPeople:         'People',
      mapLegend:         'Legend',

      /* ── Routes ── */
      homeRoutesTitle:   'Routes through Lida',
      routesEyebrow:     'Routes',
      routesTitle:       'Routes of Lida',
      routesLead:        'Ready-made walking routes through historic central Lida with a map, audio guide and detailed stops.',
      routeEyebrow:      'Walking route',
      routeNotFound:     'Route not found.',
      routeOpen:         'Open route',
      routeStatStops:    'Stops',
      routeStatDistance: 'Length',
      routeStatWalk:     'Walking',
      routeStatWithStops:'With stops',
      routeStopsCount:   '{n} stops',
      routeMapTitle:     'Route map',
      routeStopsTitle:   'Route stops',
      routeAudioTitle:   'Route audio guide',
      routeAudioLead:    'Listen to the stops in order.',
      routeStartPoint:   'Start of the route',
      routeLegToNext:    'To the next stop: {distance} · {time}',
      routeLegToReturn:  'Back to the castle: {distance} · {time}',
      routeWalkMin:      '{n} min',
      routeKm:           '{value} km',
      routeMeters:       '{value} m',
      routeStopLabel:    'Stop {n}',
      routeFinishLabel:  'Finish',
      routeDisclaimer:   'The route is calculated from the map; it has not yet been walked, so times and distances may vary slightly.',
    },
  };

  const LABELS = { be: 'Беларуская', ru: 'Русский', en: 'English' };

  function get() {
    try {
      const s = localStorage.getItem(STORAGE_KEY);
      return SUPPORTED.includes(s) ? s : DEFAULT;
    } catch (e) { return DEFAULT; }
  }

  function set(lang) {
    if (!SUPPORTED.includes(lang)) return;
    try { localStorage.setItem(STORAGE_KEY, lang); } catch (e) {}
  }

  function t(key, vars) {
    const lang  = get();
    const value = (STRINGS[lang] && STRINGS[lang][key]) || STRINGS[DEFAULT][key] || key;
    if (!vars) return value;
    return String(value).replace(/\{(\w+)\}/g, (match, name) =>
      Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : match
    );
  }

  function dataFile(source) {
    const lang = get();
    return lang === 'be' ? `${source}.json` : `${source}.${lang}.json`;
  }

  function renderToggle() {
    const current = get();

    const wrapper = document.createElement('div');
    wrapper.className = 'lang-switcher';

    wrapper.innerHTML = `
      <button class="lang-switcher__trigger"
              id="langTrigger"
              aria-haspopup="listbox"
              aria-expanded="false">
        <svg class="lang-switcher__globe" width="16" height="16" viewBox="0 0 16 16"
             fill="none" aria-hidden="true">
          <circle cx="8" cy="8" r="7" stroke="currentColor" stroke-width="1.4"/>
          <ellipse cx="8" cy="8" rx="3" ry="7" stroke="currentColor" stroke-width="1.4"/>
          <line x1="1" y1="6" x2="15" y2="6" stroke="currentColor" stroke-width="1.4"/>
          <line x1="1" y1="10" x2="15" y2="10" stroke="currentColor" stroke-width="1.4"/>
        </svg>
        <span class="lang-switcher__label">${LABELS[current]}</span>
        <svg class="lang-switcher__caret" width="10" height="10" viewBox="0 0 10 10"
             fill="none" aria-hidden="true">
          <path d="M2 3.5L5 6.5L8 3.5" stroke="currentColor" stroke-width="1.4"
                stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
      </button>
      <ul class="lang-switcher__dropdown" id="langDropdown"
          role="listbox" aria-label="Select language" aria-hidden="true">
        ${SUPPORTED.map(lang => `
          <li class="lang-switcher__option${lang === current ? ' lang-switcher__option--active' : ''}"
              role="option" aria-selected="${lang === current}"
              tabindex="-1" data-lang="${lang}">
            ${LABELS[lang]}
          </li>`).join('')}
      </ul>
    `;

    const trigger  = wrapper.querySelector('#langTrigger');
    const dropdown = wrapper.querySelector('#langDropdown');
    const options  = Array.from(dropdown.querySelectorAll('.lang-switcher__option'));

    const open = () => {
      dropdown.classList.add('lang-switcher__dropdown--open');
      dropdown.setAttribute('aria-hidden', 'false');
      wrapper.classList.add('lang-switcher--open');
      trigger.setAttribute('aria-expanded', 'true');
      (dropdown.querySelector('.lang-switcher__option--active') || options[0]).focus();
    };
    const close = () => {
      dropdown.classList.remove('lang-switcher__dropdown--open');
      dropdown.setAttribute('aria-hidden', 'true');
      wrapper.classList.remove('lang-switcher--open');
      trigger.setAttribute('aria-expanded', 'false');
    };
    const pick = (lang) => {
      if (lang !== current) { set(lang); location.reload(); }
      close();
    };

    trigger.addEventListener('click', e => {
      e.stopPropagation();
      dropdown.classList.contains('lang-switcher__dropdown--open') ? close() : open();
    });

    dropdown.addEventListener('keydown', e => {
      const i = options.indexOf(document.activeElement);
      if      (e.key === 'ArrowDown') { e.preventDefault(); options[(i + 1) % options.length].focus(); }
      else if (e.key === 'ArrowUp')   { e.preventDefault(); options[(i - 1 + options.length) % options.length].focus(); }
      else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (document.activeElement.dataset.lang) pick(document.activeElement.dataset.lang); }
      else if (e.key === 'Escape')    { close(); trigger.focus(); }
    });

    trigger.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
    options.forEach(o => o.addEventListener('click', () => pick(o.dataset.lang)));
    document.addEventListener('click', close);

    return wrapper;
  }

  return { get, set, t, dataFile, renderToggle };
})();
