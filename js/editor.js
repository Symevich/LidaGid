/* ============================================================
   LidaGid visual editor — local design mode

   Open:  http://localhost:8099/?edit=1
   Save:  tools/.tmp/design-draft.json (+ .html, .md)

   The editor changes the live DOM only. It never edits source files
   directly; "Захаваць" sends a design draft to the local helper server.
   ============================================================ */

(function () {
  'use strict';

  if (window.__lidagidEditor) return;
  window.__lidagidEditor = true;

  const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1']);
  if (!LOCAL_HOSTS.has(location.hostname)) {
    console.warn('[LidaGid editor] visual editor is available only on localhost');
    return;
  }

  const state = {
    root: null,
    panel: null,
    selected: null,
    hovered: null,
    panelCollapsed: false,
    navMode: false,
    note: '',
    ops: [],
    undo: [],
    redo: [],
    seq: 0,
    dirty: false,
    saveAvailable: null,
    allowExit: false,
    syncing: false,
    drag: null,
    hidden: [],
    originalStyles: new WeakMap(),
    originalText: new WeakMap(),
    originalBodyClass: '',
    fieldInputs: Object.create(null),
    crumbEls: [],
    observer: null,
  };

  const ui = {};

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  const app = () => document.getElementById('app');

  /* ── Helpers ───────────────────────────────────────────── */

  function cssEscape(value) {
    if (window.CSS && typeof CSS.escape === 'function') return CSS.escape(String(value));
    return String(value).replace(/[^a-zA-Z0-9_-]/g, '\\$&');
  }

  function shortLabel(el) {
    if (!el) return '';
    let out = el.tagName ? el.tagName.toLowerCase() : '?';
    if (el.id) out += '#' + el.id;
    const classes = el.classList ? Array.from(el.classList).filter(c => !c.startsWith('le-')).slice(0, 2) : [];
    if (classes.length) out += '.' + classes.join('.');
    return out;
  }

  function textSnippet(el, max = 42) {
    if (!el) return '';
    const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
    return text.length > max ? text.slice(0, max - 1) + '…' : text;
  }

  function labelOf(el) {
    const text = textSnippet(el);
    return shortLabel(el) + (text ? ' — ' + text : '');
  }

  function pathOf(el) {
    const root = document.body;
    if (!el || el === root) return 'body';
    const parts = [];
    let node = el;
    while (node && node !== root && node.parentElement) {
      let part = node.tagName.toLowerCase();
      if (node.id) {
        part += '#' + cssEscape(node.id);
      } else {
        const classes = Array.from(node.classList || []).filter(c => !c.startsWith('le-')).slice(0, 2);
        if (classes.length) part += '.' + classes.map(cssEscape).join('.');
        const parent = node.parentElement;
        if (parent) {
          const siblings = Array.from(parent.children).filter(x => x.tagName === node.tagName);
          if (siblings.length > 1) part += ':nth-of-type(' + (siblings.indexOf(node) + 1) + ')';
        }
      }
      parts.unshift(part);
      node = node.parentElement;
    }
    return 'body > ' + parts.join(' > ');
  }

  function colorToHex(value) {
    if (!value) return '#000000';
    const v = String(value).trim();
    if (/^#[0-9a-f]{6}$/i.test(v)) return v;
    if (/^#[0-9a-f]{3}$/i.test(v)) return '#' + v.slice(1).split('').map(c => c + c).join('');
    const probe = document.createElement('span');
    probe.style.color = v;
    if (!probe.style.color) return '#000000';
    document.body.appendChild(probe);
    const computed = getComputedStyle(probe).color;
    probe.remove();
    const m = computed.match(/rgba?\((\d+)[,\s]+(\d+)[,\s]+(\d+)/i);
    if (!m) return '#000000';
    return '#' + [m[1], m[2], m[3]].map(n => Number(n).toString(16).padStart(2, '0')).join('');
  }

  function isTextLeaf(el) {
    if (!el) return false;
    return Array.from(el.childNodes).every(node =>
      node.nodeType === Node.TEXT_NODE || (node.nodeType === Node.ELEMENT_NODE && node.tagName === 'BR')
    );
  }

  function isTypingTarget(target) {
    return !!(target && target.closest && target.closest('input, textarea, select, [contenteditable="true"]'));
  }

  function ensureOriginal(el) {
    if (!state.originalStyles.has(el)) {
      state.originalStyles.set(el, { style: el.getAttribute('style') || '' });
    }
    if (!state.originalText.has(el)) {
      state.originalText.set(el, el.textContent);
    }
  }

  function originalProperty(el, prop) {
    const original = state.originalStyles.get(el);
    if (!original) return { value: '', priority: '' };
    const probe = document.createElement('div');
    if (original.style) probe.setAttribute('style', original.style);
    return {
      value: probe.style.getPropertyValue(prop),
      priority: probe.style.getPropertyPriority(prop),
    };
  }

  function setInline(el, prop, value, priority) {
    if (value) el.style.setProperty(prop, value, priority || '');
    else el.style.removeProperty(prop);
  }

  function markDirty() {
    state.dirty = true;
    updateSaveState();
  }

  function updateSaveState() {
    if (!ui.saveState) return;
    ui.saveState.textContent = state.dirty ? 'ёсць змены' : 'без змен';
    ui.saveState.classList.toggle('is-clean', !state.dirty);
  }

  function toast(message, kind) {
    if (!ui.toasts) return;
    const item = document.createElement('div');
    item.className = 'le-toast' + (kind ? ' le-toast--' + kind : '');
    item.textContent = message;
    ui.toasts.appendChild(item);
    while (ui.toasts.children.length > 3) ui.toasts.firstElementChild.remove();
    setTimeout(() => item.remove(), kind === 'err' ? 6500 : 4200);
  }

  /* ── UI ────────────────────────────────────────────────── */

  const GROUPS = [
    {
      id: 'box',
      title: 'Памеры і водступы',
      open: true,
      fields: [
        { prop: 'display', label: 'Display', type: 'select', options: ['block', 'flex', 'grid', 'inline', 'inline-block', 'inline-flex'] },
        { prop: 'position', label: 'Position', type: 'select', options: ['static', 'relative', 'absolute', 'fixed', 'sticky'] },
        { prop: 'width', label: 'Шырыня', type: 'text' },
        { prop: 'max-width', label: 'Макс. шырыня', type: 'text' },
        { prop: 'height', label: 'Вышыня', type: 'text' },
        { prop: 'min-height', label: 'Мін. вышыня', type: 'text' },
        { prop: 'padding', label: 'Унутр. водступ', type: 'text' },
        { prop: 'margin', label: 'Знешні водступ', type: 'text' },
        { prop: 'gap', label: 'Gap', type: 'text' },
      ],
    },
    {
      id: 'flex',
      title: 'Flex / Grid',
      open: false,
      fields: [
        { prop: 'flex-direction', label: 'Кірунак', type: 'select', options: ['row', 'row-reverse', 'column', 'column-reverse'] },
        { prop: 'flex-wrap', label: 'Перанос', type: 'select', options: ['nowrap', 'wrap', 'wrap-reverse'] },
        { prop: 'align-items', label: 'Выраўн. верт.', type: 'select', options: ['stretch', 'flex-start', 'center', 'flex-end', 'baseline'] },
        { prop: 'justify-content', label: 'Выраўн. гар.', type: 'select', options: ['flex-start', 'center', 'flex-end', 'space-between', 'space-around', 'space-evenly'] },
        { prop: 'grid-template-columns', label: 'Grid калонкі', type: 'text' },
      ],
    },
    {
      id: 'type',
      title: 'Тыпаграфіка',
      open: false,
      fields: [
        { prop: 'font-size', label: 'Памер шрыфта', type: 'text' },
        { prop: 'font-weight', label: 'Тоўшчыня', type: 'text' },
        { prop: 'line-height', label: 'Міжрадок', type: 'text' },
        { prop: 'letter-spacing', label: 'Міжлітары', type: 'text' },
        { prop: 'text-align', label: 'Выраўн. тэксту', type: 'select', options: ['left', 'center', 'right', 'justify', 'start', 'end'] },
        { prop: 'text-transform', label: 'Рэгістр', type: 'select', options: ['none', 'uppercase', 'lowercase', 'capitalize'] },
        { prop: 'color', label: 'Колер тэксту', type: 'color' },
      ],
    },
    {
      id: 'look',
      title: 'Выгляд',
      open: false,
      fields: [
        { prop: 'background-color', label: 'Фон', type: 'color' },
        { prop: 'border', label: 'Рамка', type: 'text' },
        { prop: 'border-radius', label: 'Закругленне', type: 'text' },
        { prop: 'box-shadow', label: 'Цень', type: 'text' },
        { prop: 'opacity', label: 'Празрыстасць', type: 'text' },
        { prop: 'overflow', label: 'Перапаўненне', type: 'select', options: ['visible', 'hidden', 'auto', 'scroll', 'clip'] },
        { prop: 'z-index', label: 'z-index', type: 'text' },
      ],
    },
    {
      id: 'position',
      title: 'Пазіцыя',
      open: false,
      fields: [
        { prop: 'top', label: 'Top', type: 'text' },
        { prop: 'right', label: 'Right', type: 'text' },
        { prop: 'bottom', label: 'Bottom', type: 'text' },
        { prop: 'left', label: 'Left', type: 'text' },
      ],
    },
  ];

  const ACTIONS = [
    ['up', '↑', 'Перамясціць вышэй'],
    ['down', '↓', 'Перамясціць ніжэй'],
    ['duplicate', '⧉', 'Дубляваць'],
    ['hide', '◌', 'Схаваць'],
    ['delete', '🗑', 'Выдаліць'],
  ];

  function buildUI() {
    const root = document.createElement('div');
    root.id = 'le-ui';
    root.innerHTML = `
      <div class="le-panel" id="lePanel">
        <div class="le-panel__head">
          <div class="le-brand">
            <span class="le-dot" aria-hidden="true"></span>
            <strong>Рэдактар</strong>
          </div>
          <div class="le-head-actions">
            <button class="le-icon" type="button" data-act="undo" title="Адмяніць (Ctrl+Z)" aria-label="Адмяніць">↶</button>
            <button class="le-icon" type="button" data-act="redo" title="Паўтарыць (Ctrl+Shift+Z)" aria-label="Паўтарыць">↷</button>
            <button class="le-icon" type="button" data-act="help" title="Як карыстацца" aria-label="Дапамога">?</button>
            <button class="le-icon" type="button" data-act="collapse" title="Згарнуць панэль" aria-label="Згарнуць">—</button>
            <button class="le-save" type="button" data-act="save">Захаваць</button>
          </div>
        </div>
        <div class="le-status">
          <div class="le-status__left">
            <span class="le-mode__text" id="leModeText">лакальны рэжым</span>
            <button class="le-navbtn" type="button" data-act="navmode" title="Дазволіць звычайныя клікі па сайце">Пераходы</button>
          </div>
          <span class="le-save-state" id="leSaveState">без змен</span>
        </div>
        <div class="le-panel__body" id="leBody">
          <div class="le-empty" id="leEmpty">
            <strong>Клікніце на любы элемент сайта.</strong><br />
            Далей мяняйце тэкст, памеры, колеры і водступы ў панэлі.<br />
            Каб перамясціць блок, цягніце за аранжавую кропку.
          </div>
          <div class="le-inspector" id="leInspector" hidden>
            <div class="le-crumb" id="leCrumb"></div>
            <div class="le-tagline">
              <code id="leTag"></code>
              <span id="leTextHint"></span>
            </div>
            <div class="le-actions" id="leActions">
              ${ACTIONS.map(([act, icon, title]) => `<button class="le-icon" type="button" data-act="${act}" title="${title}" aria-label="${title}">${icon}</button>`).join('')}
              <button class="le-icon" type="button" data-act="reset-all" title="Скінуць усе стылі элемента" aria-label="Скінуць усе стылі">↺</button>
            </div>
            <details class="le-group" open>
              <summary>Тэкст</summary>
              <div class="le-group__body">
                <label class="le-field le-field--full">
                  <span>Змест</span>
                  <textarea id="leText" data-le-text placeholder="Тэкст элемента…"></textarea>
                  <span class="le-field__hint" id="leTextHint2"></span>
                </label>
                <div class="le-apply-row">
                  <button class="le-btn le-btn--primary" type="button" data-act="apply-text">Прымяніць тэкст</button>
                  <button class="le-btn" type="button" data-act="reset-text">Вярнуць</button>
                </div>
              </div>
            </details>
            <div id="leGroups"></div>
          </div>
          <div class="le-note">
            <label for="leNote">Каментар для AI</label>
            <textarea id="leNote" placeholder="Напрыклад: зрабіць картку шырэйшай, прыбраць подпіс, перанесці блок вышэй…"></textarea>
          </div>
          <div class="le-hidden" id="leHidden" hidden>
            <h4>Схаваныя элементы</h4>
            <div id="leHiddenList"></div>
          </div>
        </div>
        <div class="le-panel__foot">
          <button type="button" data-act="reset-page">Скінуць змены</button>
          <button type="button" data-act="exit">Выйсці з рэдактара</button>
        </div>
      </div>

      <div class="le-collapsed" id="leCollapsed" hidden>
        <strong>Рэдактар</strong>
        <button class="le-save" type="button" data-act="save">Захаваць</button>
        <button class="le-icon" type="button" data-act="expand" title="Разгарнуць панэль" aria-label="Разгарнуць">▣</button>
      </div>

      <div class="le-navbadge" id="leNavBadge" hidden>
        <span>Пераходы · клікі свабодныя</span>
        <button type="button" data-act="navmode">Вярнуцца да праўкі</button>
      </div>

      <div class="le-outline" id="leOutline" hidden>
        <span class="le-outline__label" id="leOutlineLabel"></span>
        <button class="le-drag" id="leDrag" type="button" title="Перацягнуць элемент" aria-label="Перацягнуць элемент">⠿</button>
      </div>
      <div class="le-hover" id="leHover" hidden></div>
      <div class="le-drop-line" id="leDropLine" hidden></div>
      <div class="le-toasts" id="leToasts" aria-live="polite"></div>

      <div class="le-modal" id="leHelp" hidden>
        <div class="le-help" role="dialog" aria-modal="true" aria-labelledby="leHelpTitle">
          <div class="le-help__head">
            <h2 id="leHelpTitle">Як карыстацца рэдактарам</h2>
            <button class="le-icon" type="button" data-act="close-help" aria-label="Закрыць">×</button>
          </div>
          <p>Гэта лакальны рэжым праўкі. Ён не змяняе публічны сайт, пакуль вы не захаваеце чарнавік.</p>
          <ol>
            <li><b>Клікніце</b> на элемент у сайце — ён падсвеціцца, а справа з’явяцца яго ўласцівасці.</li>
            <li>Мяняйце <b>тэкст</b>, памеры, колеры, водступы, рамкі. Змены адразу бачныя на старонцы.</li>
            <li>Каб <b>перамясціць</b> блок, цягніце за аранжавую кропку ў правым верхнім куце. Або карыстайцеся стрэлкамі ↑ ↓.</li>
            <li>Кнопкі <b>⧉</b>, <b>◌</b> і <b>🗑</b> дублююць, хаваюць і выдаляюць элемент. Усё можна адмяніць праз <kbd>Ctrl</kbd> + <kbd>Z</kbd>.</li>
            <li>Напішыце <b>каментар для AI</b>, калі трэба патлумачыць задуму.</li>
            <li>Каб перайсці на іншую старонку або націснуць кнопку сайта, уключыце <b>«Пераходы»</b> ўверсе панэлі. Пакуль рэжым уключаны, клікі праходзяць як звычайна; вярнуцца да праўкі можна кнопкай унізе злева.</li>
            <li>Націсніце <b>Захаваць</b>. Чарнавік з’явіцца ў <code>tools/.tmp/design-draft.json</code>, а таксама ў <code>.html</code> і <code>.md</code>.</li>
            <li>Скажыце AI: «гатова, чытай draft» — і ён перанясе праўкі ў код.</li>
          </ol>
          <p><b>Гарачыя клавішы:</b> <kbd>Ctrl</kbd>+<kbd>S</kbd> — захаваць, <kbd>Ctrl</kbd>+<kbd>Z</kbd> — адмяніць, <kbd>Esc</kbd> — зняць выбар.</p>
          <p>Калі адкрыць сайт праз звычайны <code>python -m http.server</code>, захаванне на сервер не будзе даступнае — тады JSON спампаваецца ў браўзер. Для поўнага рэжыму запускайце <code>python tools/editor_server.py</code>.</p>
          <div class="le-help__foot">
            <button class="le-btn le-btn--primary" type="button" data-act="close-help">Зразумела</button>
          </div>
        </div>
      </div>
    `;

    document.body.appendChild(root);
    state.root = root;
    ui.root = root;

    ui.panel = $('#lePanel', root);
    ui.collapsed = $('#leCollapsed', root);
    ui.navBadge = $('#leNavBadge', root);
    ui.navBtn = $('[data-act="navmode"]', ui.panel);
    ui.outline = $('#leOutline', root);
    ui.outlineLabel = $('#leOutlineLabel', root);
    ui.drag = $('#leDrag', root);
    ui.hover = $('#leHover', root);
    ui.dropLine = $('#leDropLine', root);
    ui.toasts = $('#leToasts', root);
    ui.help = $('#leHelp', root);
    ui.empty = $('#leEmpty', root);
    ui.inspector = $('#leInspector', root);
    ui.groups = $('#leGroups', root);
    ui.crumb = $('#leCrumb', root);
    ui.tag = $('#leTag', root);
    ui.textHint = $('#leTextHint', root);
    ui.text = $('#leText', root);
    ui.textHint2 = $('#leTextHint2', root);
    ui.note = $('#leNote', root);
    ui.hidden = $('#leHidden', root);
    ui.hiddenList = $('#leHiddenList', root);
    ui.saveState = $('#leSaveState', root);
    ui.modeText = $('#leModeText', root);

    GROUPS.forEach(group => {
      const details = document.createElement('details');
      details.className = 'le-group';
      details.open = !!group.open;
      const summary = document.createElement('summary');
      summary.textContent = group.title;
      const body = document.createElement('div');
      body.className = 'le-group__body';
      group.fields.forEach(field => body.appendChild(buildField(field)));
      details.append(summary, body);
      ui.groups.appendChild(details);
    });

    ui.saveState.textContent = 'без змен';
  }

  function fieldWrap(def) {
    const wrap = document.createElement('div');
    wrap.className = 'le-field' + (def.full ? ' le-field--full' : '');
    const label = document.createElement('span');
    label.textContent = def.label;
    wrap.appendChild(label);

    let holder;
    let input;
    let colorInput = null;

    if (def.type === 'select') {
      holder = document.createElement('div');
      holder.className = 'le-field__wrap';
      input = document.createElement('select');
      input.dataset.prop = def.prop;
      const auto = document.createElement('option');
      auto.value = '';
      auto.textContent = '— auto —';
      input.appendChild(auto);
      def.options.forEach(value => {
        const option = document.createElement('option');
        option.value = value;
        option.textContent = value;
        input.appendChild(option);
      });
    } else if (def.type === 'color') {
      holder = document.createElement('div');
      holder.className = 'le-color';
      colorInput = document.createElement('input');
      colorInput.type = 'color';
      colorInput.value = '#000000';
      colorInput.setAttribute('aria-label', def.label + ' — палітра');
      colorInput.dataset.colorProp = def.prop;
      input = document.createElement('input');
      input.type = 'text';
      input.dataset.prop = def.prop;
      input.spellcheck = false;
      holder.append(colorInput, input);
    } else {
      holder = document.createElement('div');
      holder.className = 'le-field__wrap';
      input = document.createElement('input');
      input.type = 'text';
      input.dataset.prop = def.prop;
      input.spellcheck = false;
    }

    if (!holder.contains(input)) holder.appendChild(input);

    const reset = document.createElement('button');
    reset.type = 'button';
    reset.className = 'le-reset';
    reset.textContent = '×';
    reset.title = 'Вярнуць значэнне са стыляў';
    reset.hidden = true;
    reset.addEventListener('click', event => {
      event.preventDefault();
      event.stopPropagation();
      resetProperty(def.prop);
    });

    holder.appendChild(reset);
    wrap.appendChild(holder);

    input.addEventListener('change', () => {
      if (colorInput) colorInput.value = colorToHex(input.value || getComputedStyle(state.selected).getPropertyValue(def.prop));
      applyField(def.prop, input.value);
    });
    input.addEventListener('keydown', event => {
      if (event.key === 'Enter' && input.tagName !== 'TEXTAREA') {
        event.preventDefault();
        input.blur();
      }
    });
    input.addEventListener('focus', () => {
      if (input.type === 'text') input.select();
    });

    if (colorInput) {
      colorInput.addEventListener('change', () => {
        input.value = colorInput.value;
        applyField(def.prop, colorInput.value);
      });
    }

    state.fieldInputs[def.prop] = { def, input, reset, colorInput, holder };
    return wrap;
  }

  function buildField(def) {
    return fieldWrap(def);
  }

  /* ── Inspector ─────────────────────────────────────────── */

  function setFieldState(prop, inline, computed) {
    const field = state.fieldInputs[prop];
    if (!field) return;
    const { def, input, reset, colorInput } = field;
    if (def.type === 'select') {
      const value = inline || computed;
      if (value && !Array.from(input.options).some(option => option.value === value)) {
        const option = document.createElement('option');
        option.value = value;
        option.textContent = value;
        input.appendChild(option);
      }
      input.value = value || '';
    } else {
      input.value = inline || '';
    }
    input.placeholder = computed || '—';
    input.classList.toggle('is-set', !!inline);
    reset.hidden = !inline;
    if (colorInput) {
      colorInput.value = colorToHex(inline || computed);
      colorInput.title = computed || '';
    }
  }

  function populateInspector() {
    const el = state.selected;
    if (!el) return;
    state.syncing = true;
    const computed = getComputedStyle(el);

    Object.keys(state.fieldInputs).forEach(prop => {
      setFieldState(prop, el.style.getPropertyValue(prop), computed.getPropertyValue(prop));
    });

    const leaf = isTextLeaf(el);
    ui.text.value = leaf ? el.textContent : '';
    ui.text.disabled = !leaf;
    ui.textHint.textContent = leaf ? '' : 'У гэтым элементе ёсць унутраныя блокі — выберыце ўнутраны элемент.';
    ui.textHint2.textContent = leaf ? 'Enter або кнопка «Прымяніць».' : 'Тэкст недаступны для кантэйнера.';

    state.syncing = false;
  }

  function applyField(prop, raw) {
    if (state.syncing || !state.selected) return;
    const el = state.selected;
    const value = String(raw == null ? '' : raw).trim();

    ensureOriginal(el);
    const before = { value: el.style.getPropertyValue(prop), priority: el.style.getPropertyPriority(prop) };
    const original = originalProperty(el, prop);
    let after;
    if (!value) {
      after = { value: original.value, priority: original.priority };
    } else {
      after = { value, priority: '' };
    }
    if (before.value === after.value && before.priority === after.priority) return;

    setInline(el, prop, after.value, after.priority);
    const field = state.fieldInputs[prop];
    if (field) {
      field.input.value = after.value === original.value ? '' : after.value;
      field.input.classList.toggle('is-set', !!el.style.getPropertyValue(prop) && el.style.getPropertyValue(prop) !== original.value);
      field.reset.hidden = !el.style.getPropertyValue(prop) || el.style.getPropertyValue(prop) === original.value;
      if (field.colorInput) field.colorInput.value = colorToHex(el.style.getPropertyValue(prop) || getComputedStyle(el).getPropertyValue(prop));
      field.input.placeholder = getComputedStyle(el).getPropertyValue(prop) || '—';
    }

    pushCommand({
      op: {
        op: 'style',
        path: pathOf(el),
        label: labelOf(el),
        prop,
        before: before.value,
        beforePriority: before.priority,
        after: after.value,
        afterPriority: after.priority,
      },
      undo: () => setInline(el, prop, before.value, before.priority),
      redo: () => setInline(el, prop, after.value, after.priority),
      focus: () => el,
    });

    updateOutline();
    markDirty();
  }

  function resetProperty(prop) {
    if (!state.selected) return;
    const el = state.selected;
    ensureOriginal(el);
    const before = { value: el.style.getPropertyValue(prop), priority: el.style.getPropertyPriority(prop) };
    const original = originalProperty(el, prop);
    if (before.value === original.value && before.priority === original.priority) {
      populateInspector();
      return;
    }
    setInline(el, prop, original.value, original.priority);
    populateInspector();
    pushCommand({
      op: { op: 'style', path: pathOf(el), label: labelOf(el), prop, before: before.value, after: original.value, reset: true },
      undo: () => setInline(el, prop, before.value, before.priority),
      redo: () => setInline(el, prop, original.value, original.priority),
      focus: () => el,
    });
    updateOutline();
    markDirty();
  }

  function resetAllStyles() {
    const el = state.selected;
    if (!el) return;
    ensureOriginal(el);
    const before = el.getAttribute('style') || '';
    const after = state.originalStyles.get(el).style;
    if (before === after) {
      toast('Няма чаго скідваць.');
      return;
    }
    if (after) el.setAttribute('style', after);
    else el.removeAttribute('style');
    pushCommand({
      op: { op: 'style-all', path: pathOf(el), label: labelOf(el), before, after },
      undo: () => { if (before) el.setAttribute('style', before); else el.removeAttribute('style'); },
      redo: () => { if (after) el.setAttribute('style', after); else el.removeAttribute('style'); },
      focus: () => el,
    });
    populateInspector();
    updateOutline();
    markDirty();
  }

  function applyText() {
    const el = state.selected;
    if (!el || !isTextLeaf(el)) return;
    const before = el.textContent;
    const after = ui.text.value;
    if (before === after) return;
    ensureOriginal(el);
    el.textContent = after;
    pushCommand({
      op: { op: 'text', path: pathOf(el), label: labelOf(el), before, after },
      undo: () => { el.textContent = before; },
      redo: () => { el.textContent = after; },
      focus: () => el,
    });
    populateInspector();
    updateOutline();
    markDirty();
  }

  function resetText() {
    const el = state.selected;
    if (!el || !isTextLeaf(el)) return;
    const before = el.textContent;
    const after = state.originalText.has(el) ? state.originalText.get(el) : before;
    if (before === after) return;
    el.textContent = after;
    ui.text.value = after;
    pushCommand({
      op: { op: 'text', path: pathOf(el), label: labelOf(el), before, after },
      undo: () => { el.textContent = before; },
      redo: () => { el.textContent = after; },
      focus: () => el,
    });
    populateInspector();
    updateOutline();
    markDirty();
  }

  /* ── History ───────────────────────────────────────────── */

  function pushCommand(cmd) {
    cmd.op.id = ++state.seq;
    state.undo.push(cmd);
    if (state.undo.length > 60) state.undo.shift();
    state.redo.length = 0;
    state.ops.push(cmd.op);
    updateHistoryButtons();
  }

  function undo() {
    const cmd = state.undo.pop();
    if (!cmd) return;
    cmd.undo();
    state.ops = state.ops.filter(op => op.id !== cmd.op.id);
    state.redo.push(cmd);
    refreshAfterHistory(cmd);
    markDirty();
  }

  function redo() {
    const cmd = state.redo.pop();
    if (!cmd) return;
    cmd.redo();
    state.undo.push(cmd);
    state.ops.push(cmd.op);
    refreshAfterHistory(cmd);
    markDirty();
  }

  function refreshAfterHistory(cmd) {
    updateHistoryButtons();
    const focus = typeof cmd.focus === 'function' ? cmd.focus() : null;
    if (focus && document.contains(focus)) select(focus);
    else if (state.selected && !document.contains(state.selected)) select(null);
    else {
      populateInspector();
      updateOutline();
    }
    renderHidden();
  }

  function updateHistoryButtons() {
    const undoBtn = ui.panel && ui.panel.querySelector('[data-act="undo"]');
    const redoBtn = ui.panel && ui.panel.querySelector('[data-act="redo"]');
    if (undoBtn) undoBtn.disabled = !state.undo.length;
    if (redoBtn) redoBtn.disabled = !state.redo.length;
  }

  /* ── Selection ─────────────────────────────────────────── */

  function pickElement(target) {
    if (!target || !(target instanceof Element)) return null;
    if (target.closest('#le-ui')) return null;
    if (target === document.body || target === document.documentElement) return null;
    if (target.closest('script, style, link, meta, noscript')) return null;
    if (!document.body.contains(target)) return null;

    if (target.closest('.leaflet-container')) return target.closest('.leaflet-container');
    if (target.ownerSVGElement) {
      const button = target.closest('button, a, .chip, .sight-row, .city-item');
      return button || target.ownerSVGElement;
    }
    return target;
  }

  function select(el) {
    if (el && !document.body.contains(el)) el = null;
    state.selected = el;
    updateOutline();
    if (!el) {
      ui.empty.hidden = false;
      ui.inspector.hidden = true;
      ui.text.value = '';
      return;
    }
    ui.empty.hidden = true;
    ui.inspector.hidden = false;
    ui.tag.textContent = shortLabel(el);
    ui.textHint.textContent = textSnippet(el, 60);
    buildCrumb(el);
    populateInspector();
    updateActionButtons();
    ensureSelectionVisible(el);
  }

  function ensureSelectionVisible(el) {
    if (!ui.panel || ui.panel.hidden || window.innerWidth > 760) return;
    const panelRect = ui.panel.getBoundingClientRect();
    const bar = document.querySelector('.topbar');
    const topLimit = (bar ? bar.getBoundingClientRect().bottom : 0) + 12;
    const rect = el.getBoundingClientRect();
    if (rect.top < topLimit - 4) {
      window.scrollBy(0, rect.top - topLimit);
    } else if (rect.top > panelRect.top - 24) {
      window.scrollBy(0, rect.top - topLimit - 12);
    }
  }

  function updateActionButtons() {
    const buttons = $$('[data-act="up"],[data-act="down"],[data-act="duplicate"],[data-act="hide"],[data-act="delete"],[data-act="reset-all"]', ui.panel);
    buttons.forEach(button => { button.disabled = !state.selected; });
  }

  function buildCrumb(el) {
    ui.crumb.innerHTML = '';
    state.crumbEls = [];
    const chain = [];
    let node = el;
    while (node && node !== document.body) {
      chain.unshift(node);
      node = node.parentElement;
    }
    const rootButton = document.createElement('button');
    rootButton.type = 'button';
    rootButton.textContent = 'body';
    rootButton.title = 'body';
    rootButton.addEventListener('click', event => {
      event.stopPropagation();
      select(null);
    });
    ui.crumb.appendChild(rootButton);

    const max = 4;
    const visible = chain.length > max ? chain.slice(-max) : chain;
    if (chain.length > max) {
      const dots = document.createElement('span');
      dots.textContent = '…';
      ui.crumb.appendChild(dots);
    }
    visible.forEach(item => {
      const sep = document.createElement('span');
      sep.textContent = '›';
      ui.crumb.appendChild(sep);
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = shortLabel(item).slice(0, 24);
      button.title = pathOf(item);
      button.addEventListener('click', event => {
        event.stopPropagation();
        select(item);
      });
      ui.crumb.appendChild(button);
      state.crumbEls.push(item);
    });
  }

  function updateOutline() {
    if (!ui.outline) return;
    const el = state.selected;
    if (!el || !document.contains(el)) {
      ui.outline.hidden = true;
      ui.hover.hidden = true;
      return;
    }
    const rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) {
      ui.outline.hidden = true;
      return;
    }
    ui.outline.hidden = false;
    ui.outline.style.left = rect.left + 'px';
    ui.outline.style.top = rect.top + 'px';
    ui.outline.style.width = rect.width + 'px';
    ui.outline.style.height = rect.height + 'px';
    ui.outlineLabel.textContent = shortLabel(el);
    ui.drag.style.top = rect.top < 28 ? '4px' : '-15px';
    ui.drag.style.right = '-15px';
  }

  function updateHover(target) {
    if (!ui.hover) return;
    const el = target && target !== state.selected ? pickElement(target) : null;
    if (!el) {
      ui.hover.hidden = true;
      state.hovered = null;
      return;
    }
    const rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) {
      ui.hover.hidden = true;
      return;
    }
    state.hovered = el;
    ui.hover.hidden = false;
    ui.hover.style.left = rect.left + 'px';
    ui.hover.style.top = rect.top + 'px';
    ui.hover.style.width = rect.width + 'px';
    ui.hover.style.height = rect.height + 'px';
  }

  /* ── Moving, deleting, hiding ──────────────────────────── */

  function elementSiblings(el) {
    const parent = el.parentElement;
    return parent ? Array.from(parent.children).filter(node => node.nodeType === Node.ELEMENT_NODE) : [];
  }

  function moveSelected(direction) {
    const el = state.selected;
    if (!el) return;
    const siblings = elementSiblings(el);
    const index = siblings.indexOf(el);
    const target = siblings[index + direction];
    if (!target) {
      toast(direction < 0 ? 'Элемент ужо першы.' : 'Элемент ужо апошні.');
      return;
    }
    performMove(el, target, direction < 0);
  }

  function performMove(el, target, before) {
    if (!el || !target || el === target) return;
    const parent = el.parentElement;
    if (!parent || target.parentElement !== parent) return;
    const ref = before ? target : target.nextSibling;
    if (ref === el || (before && target.previousSibling === el)) {
      return;
    }
    const oldNext = el.nextSibling;
    const oldParent = parent;
    const from = Array.from(parent.children).indexOf(el);
    parent.insertBefore(el, ref);
    const to = Array.from(parent.children).indexOf(el);
    const cmd = {
      op: {
        op: 'move',
        path: pathOf(el),
        label: labelOf(el),
        parent: pathOf(parent),
        from,
        to,
        before: before ? 'target' : 'after-target',
      },
      undo: () => {
        if (oldParent.contains(el)) oldParent.insertBefore(el, oldNext);
      },
      redo: () => {
        if (parent.contains(el)) parent.insertBefore(el, ref);
      },
      focus: () => el,
    };
    pushCommand(cmd);
    select(el);
    markDirty();
    toast('Элемент перамешчаны.');
  }

  function deleteSelected() {
    const el = state.selected;
    if (!el) return;
    const parent = el.parentElement;
    if (!parent) return;
    const index = Array.from(parent.children).indexOf(el);
    const html = el.outerHTML;
    const path = pathOf(el);
    const label = labelOf(el);
    const next = el.nextElementSibling;
    el.remove();
    const cmd = {
      op: { op: 'delete', path, label, parent: pathOf(parent), html: html.slice(0, 4000) },
      undo: () => {
        const template = document.createElement('template');
        template.innerHTML = html.trim();
        const node = template.content.firstElementChild;
        if (!node) return;
        parent.insertBefore(node, parent.children[index] || null);
        cmd.focus = () => node;
        select(node);
      },
      redo: () => {
        const node = parent.children[index];
        if (node) node.remove();
        cmd.focus = () => parent === app() ? null : parent;
        select(parent === app() ? null : parent);
      },
      focus: () => null,
    };
    pushCommand(cmd);
    if (next && document.contains(next)) select(next);
    else select(parent === app() ? null : parent);
    markDirty();
    toast('Элемент выдалены. Ctrl+Z вяртае.');
  }

  function duplicateSelected() {
    const el = state.selected;
    if (!el) return;
    const clone = el.cloneNode(true);
    clone.removeAttribute('id');
    clone.removeAttribute('data-le-dragging');
    clone.removeAttribute('data-le-clone');
    clone.querySelectorAll('[id]').forEach(node => node.removeAttribute('id'));
    clone.querySelectorAll('[data-le-clone]').forEach(node => node.removeAttribute('data-le-clone'));
    const marker = 'le-clone-' + (++state.seq);
    clone.setAttribute('data-le-clone', marker);
    el.after(clone);
    const parent = el.parentElement;
    const cmd = {
      op: { op: 'duplicate', path: pathOf(el), label: labelOf(el), parent: pathOf(parent) },
      undo: () => {
        const node = document.querySelector('[data-le-clone="' + marker + '"]');
        if (node) node.remove();
        select(el);
      },
      redo: () => {
        const existing = document.querySelector('[data-le-clone="' + marker + '"]');
        if (existing) {
          select(existing);
          return;
        }
        if (el.parentElement) el.after(clone);
        select(clone);
      },
      focus: () => document.querySelector('[data-le-clone="' + marker + '"]') || clone,
    };
    pushCommand(cmd);
    select(clone);
    markDirty();
    toast('Элемент дубляваны.');
  }

  function hideSelected() {
    const el = state.selected;
    if (!el) return;
    const entry = {
      el,
      path: pathOf(el),
      label: labelOf(el),
      before: el.style.getPropertyValue('display'),
      priority: el.style.getPropertyPriority('display'),
    };
    el.style.setProperty('display', 'none');
    state.hidden.push(entry);
    renderHidden();
    const cmd = {
      op: { op: 'hide', path: entry.path, label: entry.label },
      undo: () => {
        setInline(el, 'display', entry.before, entry.priority);
        state.hidden = state.hidden.filter(item => item !== entry);
        renderHidden();
      },
      redo: () => {
        el.style.setProperty('display', 'none');
        if (!state.hidden.includes(entry)) state.hidden.push(entry);
        renderHidden();
      },
      focus: () => el,
    };
    pushCommand(cmd);
    const parent = el.parentElement;
    select(parent === app() ? null : parent);
    markDirty();
    toast('Элемент схаваны. Вярнуць можна ўнізе панэлі.');
  }

  function restoreHidden(entry) {
    if (!entry || !entry.el || !document.contains(entry.el)) {
      state.hidden = state.hidden.filter(item => item !== entry);
      renderHidden();
      return;
    }
    const before = entry.el.style.getPropertyValue('display');
    const beforePriority = entry.el.style.getPropertyPriority('display');
    setInline(entry.el, 'display', entry.before, entry.priority);
    state.hidden = state.hidden.filter(item => item !== entry);
    renderHidden();
    pushCommand({
      op: { op: 'show', path: entry.path, label: entry.label },
      undo: () => { entry.el.style.setProperty('display', 'none'); if (!state.hidden.includes(entry)) state.hidden.push(entry); renderHidden(); },
      redo: () => { setInline(entry.el, 'display', entry.before, entry.priority); state.hidden = state.hidden.filter(item => item !== entry); renderHidden(); },
      focus: () => entry.el,
    });
    markDirty();
    toast('Элемент вернуты.');
  }

  function renderHidden() {
    if (!ui.hidden || !ui.hiddenList) return;
    state.hidden = state.hidden.filter(entry => entry.el && document.contains(entry.el));
    ui.hidden.hidden = state.hidden.length === 0;
    ui.hiddenList.innerHTML = '';
    state.hidden.forEach(entry => {
      const row = document.createElement('div');
      row.className = 'le-hidden__item';
      const label = document.createElement('span');
      label.textContent = entry.label || entry.path;
      label.title = entry.path;
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = 'вярнуць';
      button.addEventListener('click', event => {
        event.stopPropagation();
        restoreHidden(entry);
      });
      row.append(label, button);
      ui.hiddenList.appendChild(row);
    });
  }

  /* ── Drag and drop ─────────────────────────────────────── */

  function startDrag(event) {
    const el = state.selected;
    if (!el) return;
    event.preventDefault();
    event.stopPropagation();
    const rect = el.getBoundingClientRect();
    const ghost = el.cloneNode(true);
    ghost.removeAttribute('id');
    ghost.querySelectorAll('[id]').forEach(node => node.removeAttribute('id'));
    ghost.classList.add('le-drag-ghost');
    ghost.removeAttribute('data-le-dragging');
    ghost.style.width = rect.width + 'px';
    ghost.style.height = rect.height + 'px';
    ghost.style.left = rect.left + 'px';
    ghost.style.top = rect.top + 'px';
    document.body.appendChild(ghost);
    el.setAttribute('data-le-dragging', '');
    ui.dropLine.hidden = true;
    state.drag = {
      el,
      ghost,
      offsetX: event.clientX - rect.left,
      offsetY: event.clientY - rect.top,
      target: null,
      before: false,
      pointerId: event.pointerId,
    };
    window.addEventListener('pointermove', onDragMove, { passive: false });
    window.addEventListener('pointerup', onDragEnd, { once: true });
    window.addEventListener('pointercancel', onDragEnd, { once: true });
  }

  function findDropTarget(x, y) {
    const drag = state.drag;
    if (!drag) return null;
    const parent = drag.el.parentElement;
    if (!parent) return null;
    const under = document.elementFromPoint(x, y);
    if (!under || under.closest('#le-ui') || under.closest('.le-drag-ghost')) return null;

    let node = under;
    while (node && node.parentElement !== parent) node = node.parentElement;
    if (node && node !== drag.el) return node;

    const kids = Array.from(parent.children).filter(child =>
      child !== drag.el && child.getBoundingClientRect().height > 0
    );
    let best = null;
    let distance = Infinity;
    kids.forEach(child => {
      const rect = child.getBoundingClientRect();
      const d = Math.abs(y - (rect.top + rect.height / 2));
      if (d < distance) {
        distance = d;
        best = child;
      }
    });
    return best;
  }

  function onDragMove(event) {
    const drag = state.drag;
    if (!drag) return;
    event.preventDefault();
    drag.ghost.style.left = (event.clientX - drag.offsetX) + 'px';
    drag.ghost.style.top = (event.clientY - drag.offsetY) + 'px';

    if (event.clientY < 70) window.scrollBy(0, -14);
    else if (event.clientY > window.innerHeight - 70) window.scrollBy(0, 14);

    const target = findDropTarget(event.clientX, event.clientY);
    if (!target) {
      drag.target = null;
      ui.dropLine.hidden = true;
      return;
    }
    const rect = target.getBoundingClientRect();
    const before = event.clientY < rect.top + rect.height / 2;
    drag.target = target;
    drag.before = before;
    ui.dropLine.hidden = false;
    ui.dropLine.style.left = rect.left + 'px';
    ui.dropLine.style.width = rect.width + 'px';
    ui.dropLine.style.top = (before ? rect.top : rect.bottom) + 'px';
  }

  function onDragEnd() {
    const drag = state.drag;
    window.removeEventListener('pointermove', onDragMove);
    if (!drag) return;
    drag.ghost.remove();
    drag.el.removeAttribute('data-le-dragging');
    ui.dropLine.hidden = true;
    state.drag = null;
    if (drag.target) performMove(drag.el, drag.target, drag.before);
  }

  /* ── Save ──────────────────────────────────────────────── */

  function buildPayload() {
    let html = '';
    if (document.body) {
      const clone = document.body.cloneNode(true);
      clone.querySelectorAll('#le-ui, script, noscript, .le-drag-ghost').forEach(node => node.remove());
      clone.querySelectorAll('[data-le-dragging]').forEach(node => node.removeAttribute('data-le-dragging'));
      clone.querySelectorAll('[data-le-clone]').forEach(node => node.removeAttribute('data-le-clone'));
      html = clone.innerHTML;
    }
    return {
      editor: 'lidagid-visual-editor',
      version: 1,
      savedAt: new Date().toISOString(),
      url: location.href,
      route: location.hash || '#/',
      lang: document.documentElement.lang,
      title: document.title,
      viewport: {
        width: window.innerWidth,
        height: window.innerHeight,
        dpr: window.devicePixelRatio || 1,
      },
      note: state.note,
      selection: state.selected ? pathOf(state.selected) : null,
      operations: state.ops,
      hidden: state.hidden.map(entry => ({ path: entry.path, label: entry.label })),
      bodyClass: document.body.className.replace(/\ble-[\w-]+\b/g, '').replace(/\s+/g, ' ').trim(),
      html,
    };
  }

  async function saveDraft() {
    if (!app()) return;
    const button = $('[data-act="save"]', document);
    if (button) button.classList.add('is-busy');
    const payload = buildPayload();
    try {
      const response = await fetch('/__editor/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        cache: 'no-store',
      });
      if (!response.ok) throw new Error('HTTP ' + response.status);
      const data = await response.json();
      if (!data || !data.ok) throw new Error('save failed');
      state.dirty = false;
      updateSaveState();
      toast('Захавана: ' + (data.jsonPath || 'tools/.tmp/design-draft.json'), 'ok');
    } catch (error) {
      downloadPayload(payload);
      toast('Сервер захавання недаступны — JSON спампаваны.', 'warn');
    } finally {
      if (button) button.classList.remove('is-busy');
    }
  }

  function downloadPayload(payload) {
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'design-draft.json';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function checkSaveServer() {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2500);
      const response = await fetch('/__editor/ping', { cache: 'no-store', signal: controller.signal });
      clearTimeout(timer);
      if (!response.ok) throw new Error('no server');
      const data = await response.json();
      if (!data || !data.ok) throw new Error('no server');
      state.saveAvailable = true;
      if (!state.navMode) ui.modeText.textContent = 'лакальны рэжым · захаванне даступна';
    } catch (error) {
      state.saveAvailable = false;
      if (!state.navMode) ui.modeText.textContent = 'лакальны рэжым · толькі спампаванне';
    }
  }

  /* ── Actions and events ────────────────────────────────── */

  function collapsePanel(collapsed) {
    state.panelCollapsed = collapsed;
    ui.panel.hidden = collapsed;
    ui.collapsed.hidden = !collapsed;
  }

  function setNavMode(enabled) {
    state.navMode = !!enabled;
    document.body.classList.toggle('le-navmode', state.navMode);
    ui.navBadge.hidden = !state.navMode;
    if (state.navMode) {
      select(null);
      ui.panel.hidden = true;
      ui.collapsed.hidden = true;
      ui.navBtn.classList.add('is-active');
      ui.navBtn.textContent = 'Пераходы: укл.';
      toast('Клікі па сайце дазволены. Вярнуцца — кнопка ўнізе злева.', 'ok');
    } else {
      ui.panel.hidden = false;
      ui.collapsed.hidden = true;
      ui.navBtn.classList.remove('is-active');
      ui.navBtn.textContent = 'Пераходы';
      ui.modeText.textContent = state.saveAvailable
        ? 'лакальны рэжым · захаванне даступна'
        : 'лакальны рэжым · толькі спампаванне';
      toast('Зноў рэжым праўкі.', 'ok');
    }
  }

  function openHelp() {
    ui.help.hidden = false;
    const close = $('[data-act="close-help"]', ui.help);
    if (close) close.focus();
  }

  function closeHelp() {
    ui.help.hidden = true;
  }

  function exitEditor() {
    if (state.dirty && !confirm('Ёсць незахаваныя змены. Выйсці без захавання?')) return;
    state.allowExit = true;
    const url = new URL(location.href);
    url.searchParams.delete('edit');
    location.href = url.toString();
  }

  function resetPage() {
    if (state.dirty && !confirm('Скінуць усе змены і перазагрузіць старонку?')) return;
    state.allowExit = true;
    location.reload();
  }

  function onUiClick(event) {
    const action = event.target.closest('[data-act]');
    if (!action) return;
    event.preventDefault();
    event.stopPropagation();
    const act = action.dataset.act;
    if (act === 'undo') undo();
    else if (act === 'redo') redo();
    else if (act === 'save') saveDraft();
    else if (act === 'help') openHelp();
    else if (act === 'close-help') closeHelp();
    else if (act === 'collapse') collapsePanel(true);
    else if (act === 'expand') collapsePanel(false);
    else if (act === 'navmode') setNavMode(!state.navMode);
    else if (act === 'exit') exitEditor();
    else if (act === 'reset-page') resetPage();
    else if (act === 'up') moveSelected(-1);
    else if (act === 'down') moveSelected(1);
    else if (act === 'duplicate') duplicateSelected();
    else if (act === 'hide') hideSelected();
    else if (act === 'delete') deleteSelected();
    else if (act === 'reset-all') resetAllStyles();
    else if (act === 'apply-text') applyText();
    else if (act === 'reset-text') resetText();
  }

  function onDocumentClick(event) {
    if (event.target.closest('#le-ui')) return;
    if (state.navMode) return;
    if (!document.body.contains(event.target)) return;
    const selected = pickElement(event.target);
    const link = event.target.closest('a');
    if (link) {
      event.preventDefault();
      event.stopPropagation();
    }
    if (selected) {
      event.preventDefault();
      event.stopPropagation();
      select(selected);
      updateHover(null);
    }
  }

  function onPointerMove(event) {
    if (state.drag || state.navMode) return;
    const target = event.target;
    if (!(target instanceof Element) || target.closest('#le-ui')) {
      updateHover(null);
      return;
    }
    updateHover(target);
  }

  function onKeyDown(event) {
    if (event.key === 'Escape') {
      if (!ui.help.hidden) {
        closeHelp();
        return;
      }
      if (state.navMode) {
        setNavMode(false);
        return;
      }
      if (state.selected) {
        select(null);
        return;
      }
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
      event.preventDefault();
      saveDraft();
      return;
    }
    if (isTypingTarget(event.target) || (event.target instanceof Element && event.target.closest('#le-ui'))) return;
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
      event.preventDefault();
      if (event.shiftKey) redo();
      else undo();
      return;
    }
    if (event.altKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
      event.preventDefault();
      if (state.selected) moveSelected(event.key === 'ArrowUp' ? -1 : 1);
      return;
    }
    if (event.key === 'Delete' && state.selected) {
      event.preventDefault();
      deleteSelected();
    }
  }

  function onScroll() {
    if (ui.hover) ui.hover.hidden = true;
    if (state.selected) updateOutline();
  }

  function clearDevCaches() {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.getRegistrations()
        .then(registrations => registrations.forEach(registration => registration.unregister()))
        .catch(() => {});
    }
    if (window.caches && typeof caches.keys === 'function') {
      caches.keys()
        .then(keys => Promise.all(keys.filter(key => key.startsWith('lidagid-')).map(key => caches.delete(key))))
        .catch(() => {});
    }
  }

  function boot() {
    if (!app() || !document.querySelector('.topbar')) {
      setTimeout(boot, 250);
      return;
    }
    state.originalBodyClass = document.body.className;
    document.body.classList.add('le-editing');
    clearDevCaches();
    buildUI();
    ui.help.addEventListener('click', event => {
      if (event.target === ui.help) closeHelp();
    });
    ui.root.addEventListener('click', onUiClick);
    ui.drag.addEventListener('pointerdown', startDrag);
    ui.note.addEventListener('input', () => {
      state.note = ui.note.value;
      markDirty();
    });
    ui.text.addEventListener('keydown', event => {
      if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
        event.preventDefault();
        applyText();
      }
    });
    document.addEventListener('click', onDocumentClick, true);
    document.addEventListener('pointermove', onPointerMove, { passive: true });
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', () => {
      if (state.selected) updateOutline();
    });
    window.addEventListener('beforeunload', event => {
      if (state.dirty && !state.allowExit) {
        event.preventDefault();
        event.returnValue = '';
      }
    });

    state.observer = new MutationObserver(() => {
      if (state.selected && !document.contains(state.selected)) select(null);
      renderHidden();
      if (state.selected) updateOutline();
    });
    state.observer.observe(app(), { childList: true, subtree: true });

    select(null);
    updateHistoryButtons();
    checkSaveServer();
    updateSaveState();
    toast('Рэжым праўкі ўключаны. Клікніце на элемент.', 'ok');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
