/* ============================================================
   Шпион — клиент локальной игры для компании
   Связь с сервером: fetch для действий + SSE для обновлений.
   ============================================================ */

(() => {
  'use strict';

  // ============================================================
  //  КОНСТАНТЫ И УТИЛИТЫ
  // ============================================================

  const SESSION_KEY = 'spy-night-session-v2';
  const NAME_KEY = 'spy-night-name-v2';
  const MIN_PLAYERS = 3;
  const CHAT_MAX_LEN = 300;
  const CHAT_INTRO = {
    lobby: 'Общий чат комнаты — его видят все игроки. Поздоровайтесь и договоритесь о правилах.',
    discuss: 'Обсуждение в чате: задавайте вопросы по кругу. Шпион тоже читает и отвечает!',
    result: '',
  };
  const CHAT_EMPTY = {
    lobby: 'Пока тишина — напишите первым.',
    discuss: 'Напишите первое сообщение — например, вопрос следующему игроку.',
    result: 'Сообщений пока нет.',
  };
  const CONFETTI_COLORS = ['#ffd166', '#34d399', '#fb7185', '#8b5cf6', '#60a5fa', '#f97316', '#f472b6'];
  const CYR_TO_LAT = { А: 'A', В: 'B', С: 'C', Е: 'E', Н: 'H', К: 'K', М: 'M', Р: 'P', Т: 'T', У: 'Y', Х: 'X' };

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const pad2 = (n) => String(n).padStart(2, '0');

  function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, (ch) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[ch]));
  }

  function pluralWord(n, forms) {
    const n10 = Math.abs(n) % 10;
    const n100 = Math.abs(n) % 100;
    if (n10 === 1 && n100 !== 11) return forms[0];
    if (n10 >= 2 && n10 <= 4 && (n100 < 12 || n100 > 14)) return forms[1];
    return forms[2];
  }

  function normalizeCode(raw) {
    const mapped = Array.from(String(raw || ''))
      .map((ch) => CYR_TO_LAT[ch] || ch)
      .join('')
      .toUpperCase()
      .replace(/[^A-Z]/g, '');
    return mapped.slice(0, 4);
  }

  function cleanName(raw) {
    return String(raw || '').replace(/\s+/g, ' ').trim();
  }

  function hueFor(value) {
    const str = String(value || '');
    let hash = 0;
    for (let i = 0; i < str.length; i += 1) hash = (hash * 31 + str.charCodeAt(i)) % 360;
    return hash;
  }

  function firstLetter(name) {
    const chars = Array.from(String(name || '').trim());
    return (chars[0] || '?').toUpperCase();
  }

  function getPlayer(view, id) {
    if (!view || !Array.isArray(view.players)) return null;
    return view.players.find((p) => p.id === id) || null;
  }

  function applyWordSize(el, word, isTheme) {
    if (!el) return;
    if (isTheme) {
      el.dataset.size = 'theme';
      return;
    }
    const len = String(word || '').length;
    let size = 'lg';
    if (len > 24) size = 'xs';
    else if (len > 15) size = 'sm';
    else if (len > 9) size = 'md';
    el.dataset.size = size;
  }

  // ============================================================
  //  СОСТОЯНИЕ
  // ============================================================

  const state = {
    view: null,
    viewFingerprint: null,
    session: null,
    es: null,
    info: null,
    serverOffset: 0,
    phaseKey: null,
    screen: null,
    pollTimer: null,
    pollStartTimer: null,
    pollBusy: false,
    sseWatchdog: null,
    sseGotState: false,
    renderedChatSig: null,
    chatBusy: false,
    authTab: 'create',
    authBusy: false,
    loadingTimer: null,
    settingsBusy: false,
    startBusy: false,
    endDiscussBusy: false,
    voteBusy: false,
    votePendingTarget: null,
    guessSelected: null,
    guessBusy: false,
    nextBusy: false,
    finishBusy: false,
    joinUrl: '',
    qrCodeFor: null,
    toastTimer: null,
    confettiTimers: new WeakMap(),
  };

  // ---------- localStorage ----------

  function readSession() {
    try {
      const data = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
      if (data && typeof data.room === 'string' && typeof data.player === 'string') return data;
    } catch (err) { /* приватный режим и т.п. */ }
    return null;
  }

  function saveSession(session) {
    try { localStorage.setItem(SESSION_KEY, JSON.stringify(session)); } catch (err) { /* ок */ }
  }

  function clearSession() {
    try { localStorage.removeItem(SESSION_KEY); } catch (err) { /* ок */ }
  }

  function readName() {
    try { return localStorage.getItem(NAME_KEY) || ''; } catch (err) { return ''; }
  }

  function saveName(name) {
    try { localStorage.setItem(NAME_KEY, name); } catch (err) { /* ок */ }
  }

  // ============================================================
  //  ТОСТ, БАННЕР СВЯЗИ, СНЕГ, КОНФЕТТИ
  // ============================================================

  function showToast(message) {
    const el = $('#toast');
    if (!el) return;
    el.textContent = message;
    el.classList.add('is-visible');
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => el.classList.remove('is-visible'), 2400);
  }

  function setConnectionBanner(show) {
    const el = $('#connection-banner');
    if (!el) return;
    el.hidden = !show;
  }

  function initSnow() {
    const wrap = $('#snow');
    if (!wrap) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    for (let i = 0; i < 26; i += 1) {
      const flake = document.createElement('span');
      flake.className = 'snowflake';
      flake.textContent = Math.random() > 0.35 ? '❄' : '•';
      flake.setAttribute('aria-hidden', 'true');
      flake.style.left = `${(Math.random() * 100).toFixed(1)}%`;
      flake.style.fontSize = `${(8 + Math.random() * 10).toFixed(0)}px`;
      flake.style.opacity = (0.14 + Math.random() * 0.34).toFixed(2);
      flake.style.animationDuration = `${(9 + Math.random() * 14).toFixed(1)}s`;
      flake.style.animationDelay = `${(-Math.random() * 22).toFixed(1)}s`;
      flake.style.setProperty('--drift', `${(Math.random() * 90 - 45).toFixed(0)}px`);
      wrap.appendChild(flake);
    }
  }

  function launchConfetti(container) {
    if (!container) return;
    clearTimeout(state.confettiTimers.get(container));
    container.innerHTML = '';
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const fragment = document.createDocumentFragment();
    for (let i = 0; i < 44; i += 1) {
      const piece = document.createElement('i');
      const size = 6 + Math.random() * 6;
      piece.style.left = `${(Math.random() * 100).toFixed(1)}%`;
      piece.style.width = `${size.toFixed(0)}px`;
      piece.style.height = `${(size * (Math.random() > 0.5 ? 1.8 : 0.7)).toFixed(0)}px`;
      piece.style.background = CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)];
      piece.style.animationDuration = `${(2.4 + Math.random() * 1.9).toFixed(2)}s`;
      piece.style.animationDelay = `${(Math.random() * 0.6).toFixed(2)}s`;
      piece.style.setProperty('--dx', `${(Math.random() * 170 - 85).toFixed(0)}px`);
      if (Math.random() > 0.62) piece.style.borderRadius = '50%';
      fragment.appendChild(piece);
    }
    container.appendChild(fragment);
    state.confettiTimers.set(container, setTimeout(() => { container.innerHTML = ''; }, 5800));
  }

  // ============================================================
  //  ЭКРАНЫ
  // ============================================================

  function setActiveScreen(id) {
    if (state.screen === id) return;
    $$('.screen').forEach((screen) => screen.classList.toggle('is-active', screen.id === id));
    state.screen = id;
  }

  function showHome() {
    setActiveScreen('screen-home');
    window.scrollTo(0, 0);
  }

  function showLoading(text) {
    $('#loading-text').textContent = text || 'Подключаемся к комнате…';
    setActiveScreen('screen-loading');
  }

  function armLoadingTimeout() {
    clearTimeout(state.loadingTimer);
    state.loadingTimer = setTimeout(() => {
      if (state.screen === 'screen-loading') {
        handleSessionLost('Сервер не отвечает. Проверь, что он запущен, и попробуй снова.');
      }
    }, 8000);
  }

  function hideModal(id) {
    const el = document.getElementById(id);
    if (el) el.hidden = true;
  }

  function hideAllModals() {
    hideModal('role-modal');
    hideModal('vote-modal');
  }

  function clearRoomQueryParam() {
    try {
      if (location.search) history.replaceState(null, '', location.pathname);
    } catch (err) { /* ок */ }
  }

  // ============================================================
  //  СЕТЬ: HTTP-ДЕЙСТВИЯ, SSE, ВОССТАНОВЛЕНИЕ СЕССИИ
  // ============================================================

  async function postAction(payload) {
    try {
      const res = await fetch('/api/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        cache: 'no-store',
      });
      let data = null;
      try { data = await res.json(); } catch (err) { data = null; }
      if (!data || typeof data !== 'object') return { ok: false, error: 'Сервер вернул неожиданный ответ.' };
      return data;
    } catch (err) {
      return { ok: false, error: 'Нет связи с сервером. Проверь Wi-Fi и что сервер запущен.' };
    }
  }

  async function sessionAction(payload) {
    if (!state.session) return { ok: false, error: 'Сессия потеряна. Войди в комнату заново.' };
    const res = await postAction({ ...payload, room: state.session.room, player: state.session.player });
    // В режиме резервного опроса сразу подтягиваем состояние, не дожидаясь тика таймера.
    if (res && res.ok && state.pollTimer !== null) pollStateOnce();
    return res;
  }

  async function loadInfo() {
    try {
      const res = await fetch('/api/info', { cache: 'no-store' });
      const data = await res.json();
      if (data && data.ok) {
        state.info = data;
        if (state.view && state.view.phase === 'lobby' && state.screen === 'screen-lobby') {
          renderLobby(state.view, false);
        }
      }
    } catch (err) { /* не критично: QR просто не покажем */ }
  }

  // Перечитываем состояние вручную, когда браузер сообщил о возвращении сети.
  async function resyncState() {
    if (!state.session) return;
    const session = state.session;
    try {
      const res = await fetch(
        `/api/state?room=${encodeURIComponent(session.room)}&player=${encodeURIComponent(session.player)}`,
        { cache: 'no-store' },
      );
      const data = await res.json();
      if (!state.session || state.session.room !== session.room || state.session.player !== session.player) return;
      if (!data || !data.ok) {
        if (state.screen !== 'screen-home') {
          handleSessionLost((data && data.error) || 'Комната не найдена.');
        }
        return;
      }
      if (state.view && data.view.serverNow < state.view.serverNow) {
        setConnectionBanner(false);
        return;
      }
      setConnectionBanner(false);
      applyView(data.view);
    } catch (err) {
      if (state.view) setConnectionBanner(true);
    }
  }

  // ---------- Резервный опрос состояния ----------
  // Нужен там, где SSE не проходит до браузера: публичный HTTPS-туннель
  // (Cloudflare может буферизовать поток), «умные» прокси и т.п.
  // SSE-соединение при этом остаётся открытым — по нему сервер видит, что игрок в сети.

  function viewFingerprint(view) {
    // serverNow меняется при каждом запросе, а чат приходит отдельным потоком
    // и обновляется через renderChat без полной перерисовки экрана.
    return JSON.stringify(view, (key, value) => (
      key === 'serverNow' || key === 'chat' ? undefined : value
    ));
  }

  function chatSignature(view) {
    const chat = Array.isArray(view.chat) ? view.chat : [];
    if (!chat.length) return '0:0:0';
    return `${chat.length}:${chat[0].id}:${chat[chat.length - 1].id}`;
  }

  function resetChatUi() {
    state.renderedChatSig = null;
    state.chatBusy = false;
    $$('.chat-input').forEach((input) => { input.value = ''; });
  }

  function scrollActiveChatToBottom() {
    requestAnimationFrame(() => {
      const active = document.querySelector('.screen.is-active .chat-messages');
      if (active) active.scrollTop = active.scrollHeight;
    });
  }

  function buildChatMessage(message, myId) {
    const own = message.senderId === myId;
    const item = document.createElement('div');
    item.className = `chat-msg${own ? ' is-own' : ''}`;

    const avatar = document.createElement('span');
    avatar.className = 'avatar avatar--xs';
    avatar.style.setProperty('--hue', String(hueFor(message.senderId)));
    avatar.setAttribute('aria-hidden', 'true');
    avatar.textContent = firstLetter(message.senderName);

    const body = document.createElement('div');
    body.className = 'chat-msg__body';

    const meta = document.createElement('div');
    meta.className = 'chat-msg__meta';
    meta.textContent = own ? 'Ты' : message.senderName;

    const bubble = document.createElement('div');
    bubble.className = 'chat-msg__bubble';
    bubble.textContent = message.text;

    body.appendChild(meta);
    body.appendChild(bubble);
    item.appendChild(avatar);
    item.appendChild(body);
    return item;
  }

  function renderChat(view, chat) {
    const myId = view.you ? view.you.id : '';
    const containers = $$('.chat-messages[data-chat-variant]');
    containers.forEach((container) => {
      const variant = container.dataset.chatVariant || 'lobby';
      const nearBottom = container.scrollHeight - container.scrollTop - container.clientHeight < 90;

      const fragment = document.createDocumentFragment();
      const introText = CHAT_INTRO[variant] || '';
      if (introText) {
        const intro = document.createElement('div');
        intro.className = 'chat-intro';
        intro.textContent = introText;
        fragment.appendChild(intro);
      }
      if (!chat.length) {
        const empty = document.createElement('div');
        empty.className = 'chat-empty';
        empty.textContent = CHAT_EMPTY[variant] || 'Сообщений пока нет.';
        fragment.appendChild(empty);
      } else {
        chat.forEach((message) => {
          fragment.appendChild(buildChatMessage(message, myId));
        });
      }

      container.replaceChildren(fragment);
      if (nearBottom) container.scrollTop = container.scrollHeight;
    });
  }

  async function sendChatMessage(form) {
    const view = state.view;
    if (!view || state.chatBusy) return;
    const phase = view.phase;
    if (!['lobby', 'discuss', 'voting', 'result'].includes(phase)) return;

    const input = form.querySelector('.chat-input');
    if (!input) return;
    const text = input.value.replace(/\s+/g, ' ').trim();
    if (!text) return;
    if (text.length > CHAT_MAX_LEN) {
      showToast(`Сообщение слишком длинное — максимум ${CHAT_MAX_LEN} символов.`);
      return;
    }

    state.chatBusy = true;
    input.value = '';
    // Держим фокус в поле, чтобы на телефоне не закрывалась клавиатура.
    input.focus({ preventScroll: true });

    const res = await sessionAction({ action: 'chat_send', text });
    state.chatBusy = false;
    if (!res.ok) {
      showToast(res.error || 'Не удалось отправить сообщение.');
      if (!input.value) input.value = text;
      input.focus({ preventScroll: true });
    }
  }

  function bindChatForms() {
    $$('[data-chat-form]').forEach((form) => {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        await sendChatMessage(form);
      });
    });
  }

  function stopPolling() {
    if (state.pollTimer !== null) {
      clearInterval(state.pollTimer);
      state.pollTimer = null;
    }
    if (state.pollStartTimer !== null) {
      clearTimeout(state.pollStartTimer);
      state.pollStartTimer = null;
    }
    clearTimeout(state.sseWatchdog);
    state.sseWatchdog = null;
    state.pollBusy = false;
  }

  async function pollStateOnce() {
    if (state.pollBusy || state.pollTimer === null) return;
    const session = state.session;
    if (!session || document.hidden) return;
    state.pollBusy = true;
    try {
      const res = await fetch(
        `/api/state?room=${encodeURIComponent(session.room)}&player=${encodeURIComponent(session.player)}`,
        { cache: 'no-store' },
      );
      const data = await res.json();
      if (!state.session || state.session.room !== session.room || state.session.player !== session.player) return;
      if (state.pollTimer === null) return;
      if (!data || !data.ok) {
        if (state.screen !== 'screen-home') {
          handleSessionLost((data && data.error) || 'Комната не найдена.');
        }
        return;
      }
      if (state.view && data.view.serverNow < state.view.serverNow) return;
      setConnectionBanner(false);
      applyView(data.view);
    } catch (err) {
      if (state.view) setConnectionBanner(true);
    } finally {
      state.pollBusy = false;
    }
  }

  function startPolling() {
    if (state.pollTimer !== null) return;
    state.pollTimer = setInterval(pollStateOnce, 600);
    if (state.pollStartTimer !== null) clearTimeout(state.pollStartTimer);
    state.pollStartTimer = setTimeout(() => {
      state.pollStartTimer = null;
      if (state.pollTimer !== null) pollStateOnce();
    }, 300);
  }

  function closeStream() {
    clearTimeout(state.sseWatchdog);
    state.sseWatchdog = null;
    state.sseGotState = false;
    if (state.es) {
      const es = state.es;
      state.es = null;
      es.onmessage = null;
      es.onerror = null;
      es.onopen = null;
      try { es.close(); } catch (err) { /* ок */ }
    }
  }

  function openStream(room, player) {
    closeStream();
    const url = `/api/events?room=${encodeURIComponent(room)}&player=${encodeURIComponent(player)}`;
    let es;
    try {
      es = new EventSource(url);
    } catch (err) {
      handleSessionLost('Не удалось подключиться к комнате. Обнови страницу и попробуй снова.');
      return;
    }
    state.es = es;

    es.onopen = () => { setConnectionBanner(false); };

    es.onmessage = (event) => {
      if (state.es !== es) return;
      let msg = null;
      try { msg = JSON.parse(event.data); } catch (err) { return; }
      if (!msg || typeof msg !== 'object') return;
      setConnectionBanner(false);

      if (msg.type === 'state') {
        state.sseGotState = true;
        clearTimeout(state.sseWatchdog);
        state.sseWatchdog = null;
        applyView(msg);
      } else if (msg.type === 'error') {
        handleSessionLost(msg.error || 'Комната не найдена.');
      } else if (msg.type === 'kicked') {
        handleSessionLost('Хост исключил тебя из комнаты.');
      } else if (msg.type === 'closed') {
        handleSessionLost(msg.reason === 'host_left' ? 'Хост закрыл комнату.' : 'Комната закрыта.');
      }
    };

    es.onerror = () => {
      if (state.es !== es) return;
      // Если работает резервный опрос, о проблемах связи сообщает он сам.
      if (state.pollTimer === null && state.view) setConnectionBanner(true);
    };

    if (location.protocol === 'https:') {
      // За HTTPS-туннелем SSE может буферизоваться — сразу включаем опрос.
      startPolling();
    } else {
      // На локальной сети SSE обычно летает; страхуемся, если за 1,5 с ничего не пришло.
      state.sseWatchdog = setTimeout(() => {
        if (!state.sseGotState && state.session && state.session.room === room && state.session.player === player) {
          startPolling();
        }
      }, 1500);
    }
  }

  function handleSessionLost(message) {
    clearTimeout(state.loadingTimer);
    stopPolling();
    closeStream();
    clearSession();
    resetChatUi();
    state.session = null;
    state.view = null;
    state.viewFingerprint = null;
    state.phaseKey = null;
    state.guessSelected = null;
    state.votePendingTarget = null;
    setConnectionBanner(false);
    hideAllModals();
    showHome();
    if (message) showToast(message);
  }

  async function restoreSession(session) {
    showLoading('Возвращаемся в комнату…');
    armLoadingTimeout();

    let data = null;
    try {
      const res = await fetch(
        `/api/state?room=${encodeURIComponent(session.room)}&player=${encodeURIComponent(session.player)}`,
        { cache: 'no-store' },
      );
      data = await res.json();
    } catch (err) {
      clearTimeout(state.loadingTimer);
      showHome();
      showToast('Нет связи с сервером. Проверь Wi-Fi и что сервер запущен.');
      return;
    }

    if (!data || !data.ok) {
      clearTimeout(state.loadingTimer);
      clearSession();
      showHome();
      showToast((data && data.error) || 'Комната не найдена. Возможно, её уже закрыли.');
      return;
    }

    state.session = { room: session.room, player: session.player };
    clearRoomQueryParam();
    applyView(data.view);
    openStream(session.room, session.player);
  }

  // ============================================================
  //  ПРИМЕНЕНИЕ СОСТОЯНИЯ
  // ============================================================

  function applyView(view) {
    if (!view || view.type !== 'state') return;
    clearTimeout(state.loadingTimer);
    state.serverOffset = view.serverNow - Date.now();

    if (!state.session && view.you && view.you.id) {
      state.session = { room: view.code, player: view.you.id };
    }

    const fingerprint = viewFingerprint(view);

    // Чат приходит в том же снимке состояния, но обновляется отдельно:
    // так ввод сообщения не сбрасывается, когда прилетело чужое сообщение.
    const chat = Array.isArray(view.chat) ? view.chat : null;
    if (chat) {
      const sig = chatSignature(view);
      if (sig !== state.renderedChatSig) {
        state.renderedChatSig = sig;
        renderChat(view, chat);
      }
    }

    if (state.view && state.viewFingerprint === fingerprint) {
      state.view = view;
      return;
    }
    state.viewFingerprint = fingerprint;
    state.view = view;

    const phaseKey = `${view.phase}:${view.round}`;
    const changed = phaseKey !== state.phaseKey;
    if (changed) {
      state.phaseKey = phaseKey;
      state.settingsBusy = false;
      state.startBusy = false;
      state.endDiscussBusy = false;
      state.votePendingTarget = null;
      state.voteBusy = false;
      state.guessBusy = false;
      state.guessSelected = null;
      state.nextBusy = false;
      state.finishBusy = false;
      state.chatBusy = false;
      $$('.chat-input').forEach((input) => { input.value = ''; });
      hideAllModals();
      window.scrollTo(0, 0);
    }

    renderView(view, changed);
    tickClocks();
    if (changed) scrollActiveChatToBottom();
  }

  function renderView(view, changed) {
    switch (view.phase) {
      case 'lobby':
        setActiveScreen('screen-lobby');
        renderLobby(view, changed);
        break;
      case 'roles':
        setActiveScreen('screen-roles');
        renderRoles(view, changed);
        break;
      case 'discuss':
        setActiveScreen('screen-discuss');
        renderDiscuss(view, changed);
        break;
      case 'voting':
        setActiveScreen('screen-vote');
        renderVote(view, changed);
        break;
      case 'spy_guess':
        setActiveScreen('screen-guess');
        renderGuess(view, changed);
        break;
      case 'result':
        setActiveScreen('screen-result');
        renderResult(view, changed);
        break;
      default:
        showHome();
        showToast('Неизвестное состояние комнаты. Попробуй войти заново.');
        break;
    }
  }

  function tickClocks() {
    const view = state.view;
    if (!view || !view.phaseEndsAt) return;
    if (view.phase !== 'discuss' && view.phase !== 'spy_guess') return;

    const left = Math.max(0, view.phaseEndsAt - (Date.now() + state.serverOffset));
    const sec = Math.max(0, Math.ceil(left / 1000));
    const text = `${pad2(Math.floor(sec / 60))}:${pad2(sec % 60)}`;

    const isGuess = view.phase === 'spy_guess';
    const timerEl = document.getElementById(isGuess ? 'guess-timer' : 'discuss-timer');
    const barEl = document.getElementById(isGuess ? 'guess-progress' : 'discuss-progress');
    const total = (isGuess ? (view.timerSeconds?.spyGuess || 30) : (view.timerSeconds?.discuss || 180)) * 1000;
    const ratio = Math.max(0, Math.min(1, left / total));
    const low = ratio <= (isGuess ? 0.3 : 0.15);

    if (timerEl) {
      timerEl.textContent = text;
      timerEl.classList.toggle('is-low', low);
    }
    if (barEl) {
      barEl.style.width = `${(ratio * 100).toFixed(1)}%`;
      barEl.classList.toggle('is-low', low);
    }
  }

  // ============================================================
  //  QR И ССЫЛКА
  // ============================================================

  function getJoinBase() {
    if (state.info && state.info.lanUrl) return String(state.info.lanUrl).replace(/\/+$/, '');
    const origin = location.origin.replace(/\/+$/, '');
    if (/^(https?:\/\/)?(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/i.test(origin)) return null;
    return origin;
  }

  function renderQr(text) {
    const box = $('#qr-code');
    if (!box) return false;
    if (typeof qrcode !== 'function') {
      box.innerHTML = '';
      return false;
    }
    try {
      const qr = qrcode(0, 'M');
      qr.addData(text);
      qr.make();
      box.innerHTML = qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
      const svg = box.querySelector('svg');
      if (svg) svg.setAttribute('aria-label', 'QR-код для входа в комнату');
      return true;
    } catch (err) {
      box.innerHTML = '';
      return false;
    }
  }

  async function copyText(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (err) { /* пробуем запасной вариант */ }
    try {
      const area = document.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.top = '-1000px';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      area.setSelectionRange(0, text.length);
      const ok = document.execCommand('copy');
      document.body.removeChild(area);
      return ok;
    } catch (err) {
      return false;
    }
  }

  // ============================================================
  //  ЭКРАН: ЛОББИ
  // ============================================================

  function applyPackSelection(packs) {
    $$('#lobby-packs .pack-chip').forEach((btn) => {
      const selected = packs.includes(btn.dataset.pack);
      btn.classList.toggle('is-selected', selected);
      btn.setAttribute('aria-pressed', String(selected));
    });
  }

  function renderLobby(view, changed) {
    if (changed) {
      state.settingsBusy = false;
      state.startBusy = false;
    }

    const isHost = !!view.you.isHost;
    const host = view.players.find((p) => p.isHost);
    const joinCard = $('#lobby-join-card');
    const linkRow = $('#lobby-link-row');
    const qrBox = $('#qr-box');

    $('#lobby-room-chip').innerHTML = `Комната <strong>${escapeHtml(view.code)}</strong>`;
    $('#lobby-code').textContent = view.code;
    joinCard.hidden = !isHost;

    if (isHost) {
      const base = getJoinBase();
      if (base) {
        const joinUrl = `${base}/?room=${view.code}`;
        state.joinUrl = joinUrl;
        const qrOk = typeof qrcode === 'function';
        qrBox.hidden = !qrOk;
        if (qrOk) {
          if (state.qrCodeFor !== joinUrl) {
            state.qrCodeFor = joinUrl;
            renderQr(joinUrl);
          }
          $('#lobby-join-hint').textContent = 'Наведи камеру на QR или введи код комнаты';
        } else {
          $('#lobby-join-hint').textContent = 'Введи код комнаты на своём телефоне';
        }
        linkRow.hidden = false;
        $('#lobby-url').textContent = base.replace(/^https?:\/\//, '');
      } else {
        state.joinUrl = '';
        state.qrCodeFor = null;
        qrBox.hidden = true;
        linkRow.hidden = true;
        $('#lobby-join-hint').textContent = 'Открой на телефонах Wi-Fi-адрес компьютера и введи код';
      }
    } else {
      linkRow.hidden = true;
      qrBox.hidden = true;
    }

    // Игроки
    const list = $('#lobby-players');
    list.innerHTML = '';
    view.players.forEach((p) => {
      const row = document.createElement('div');
      row.className = `player-row${p.online ? '' : ' is-offline'}`;
      const hostBadge = p.isHost ? '<span class="badge badge--host">хост</span>' : '';
      const youBadge = p.id === view.you.id ? '<span class="badge badge--you">ты</span>' : '';
      const kickBtn = isHost && p.id !== view.hostId
        ? `<button class="kick-btn" type="button" data-kick="${escapeHtml(p.id)}" aria-label="Исключить игрока ${escapeHtml(p.name)}">✕</button>`
        : '';
      row.innerHTML = `
        <span class="avatar" style="--hue:${hueFor(p.id)}" aria-hidden="true">${escapeHtml(firstLetter(p.name))}</span>
        <div class="player-row__main">
          <div class="player-row__name"><span>${escapeHtml(p.name)}</span>${hostBadge}${youBadge}</div>
          <div class="player-row__status">${p.online ? 'в сети' : 'не в сети'}</div>
        </div>
        ${kickBtn}
      `;
      list.appendChild(row);
    });
    $('#lobby-players-count').textContent = String(view.players.length);
    $('#lobby-host-note').textContent = isHost ? 'Ты хост' : (host ? `Хост — ${host.name}` : '');

    // Настройки: темы
    const packsWrap = $('#lobby-packs');
    packsWrap.innerHTML = '';
    view.packsMeta.forEach((pack) => {
      const selected = view.settings.packs.includes(pack.id);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `pack-chip${selected ? ' is-selected' : ''}`;
      btn.dataset.pack = pack.id;
      btn.disabled = !isHost;
      btn.setAttribute('aria-pressed', String(selected));
      btn.innerHTML = `
        <span class="pack-chip__emoji" aria-hidden="true">${pack.emoji}</span>
        <span class="pack-chip__body">
          <strong>${escapeHtml(pack.title)}</strong>
          <small>${escapeHtml(pack.description)}</small>
        </span>
        <span class="pack-chip__count">${pack.count}</span>
      `;
      packsWrap.appendChild(btn);
    });
    $('#lobby-settings-note').textContent = isHost ? 'выбери одну или несколько' : 'выбирает хост';

    $$('#lobby-times .chip').forEach((chip) => {
      const selected = Number(chip.dataset.seconds) === view.settings.discussSeconds;
      chip.classList.toggle('is-selected', selected);
      chip.setAttribute('aria-pressed', String(selected));
      chip.disabled = !isHost;
    });

    // Подсказка и кнопки
    const total = view.players.length;
    const offlineNames = view.players.filter((p) => !p.online).map((p) => p.name);
    const need = Math.max(0, MIN_PLAYERS - total);
    let tip;
    if (need > 0) {
      tip = `Нужно ещё ${need} ${pluralWord(need, ['игрок', 'игрока', 'игроков'])} — поделись QR или кодом`;
    } else if (offlineNames.length) {
      tip = `Ждём в сети: ${offlineNames.join(', ')}`;
    } else {
      tip = isHost ? 'Все на месте — можно начинать!' : 'Все на месте — ждём старта от хоста';
    }
    $('#lobby-tip').textContent = tip;

    const startBtn = $('#lobby-start');
    const waitingHost = $('#lobby-waiting-host');
    startBtn.hidden = !isHost;
    waitingHost.hidden = isHost;
    const canStart = isHost && need === 0 && offlineNames.length === 0;
    startBtn.disabled = !canStart || state.startBusy;
    startBtn.textContent = state.startBusy ? 'Запускаем игру…' : 'Начать игру →';
    $('#lobby-leave').textContent = isHost ? 'Закрыть комнату' : 'Покинуть комнату';
    $('#copy-link').disabled = !state.joinUrl;
  }

  // ============================================================
  //  ЭКРАН: РОЛИ
  // ============================================================

  function renderRoles(view, changed) {
    const role = view.role;
    if (!role) return;

    $('#roles-round').textContent = `Раунд ${view.round}`;
    $('#roles-pack').textContent = `${role.packEmoji} ${role.packTitle}`;

    const card = $('#roles-card');
    const wordEl = $('#roles-word');

    if (role.isSpy) {
      card.classList.add('is-spy');
      card.classList.remove('is-local');
      $('#roles-badge').textContent = 'Ты — шпион';
      $('#roles-icon').textContent = '🕵️';
      $('#roles-label').textContent = 'Тема раунда';
      wordEl.textContent = role.packTitle;
      applyWordSize(wordEl, role.packTitle, true);
      $('#roles-text').textContent = 'Ты не знаешь секретное слово, а все остальные его видят. Слушай вопросы, отвечай правдоподобно и постарайся понять, о чём речь.';
    } else {
      card.classList.add('is-local');
      card.classList.remove('is-spy');
      $('#roles-badge').textContent = 'Ты — свой';
      $('#roles-icon').textContent = '🎭';
      $('#roles-label').textContent = 'Секретное слово';
      wordEl.textContent = role.word;
      applyWordSize(wordEl, role.word, false);
      $('#roles-text').textContent = 'Это секретное слово. Все свои знают его, а шпион — нет. Не называй слово прямо и постарайся вычислить шпиона.';
    }

    const readyIds = new Set(view.readyIds || []);
    const isReady = !!view.youReady;
    const readyBtn = $('#roles-ready');
    readyBtn.disabled = isReady || state.rolesBusy === true;
    readyBtn.textContent = (state.rolesBusy === true) ? 'Отмечаем…' : (isReady ? 'Ты готов(а) ✓' : 'Я готов(а) →');

    const online = view.players.filter((p) => p.online);
    const notReady = online.filter((p) => !readyIds.has(p.id));
    if (isReady) {
      const waiting = notReady.filter((p) => p.id !== view.you.id).map((p) => p.name);
      if (waiting.length) $('#roles-ready-note').textContent = `Ждём: ${waiting.join(', ')}`;
      else if (notReady.length === 0) $('#roles-ready-note').textContent = 'Все готовы! Начинаем обсуждение…';
      else $('#roles-ready-note').textContent = 'Отмечаем готовность…';
    } else {
      const readyCount = online.filter((p) => readyIds.has(p.id)).length;
      const prompt = readyCount > 0
        ? `Уже готовы: ${readyCount} из ${online.length}. Отметься, когда будешь готов(а).`
        : 'Отметься, когда будешь готов(а) — обсуждение начнётся, когда будут готовы все.';
      $('#roles-ready-note').textContent = prompt;
    }
  }

  // ============================================================
  //  ЭКРАН: ОБСУЖДЕНИЕ
  // ============================================================

  function renderDiscuss(view, changed) {
    const role = view.role;
    $('#discuss-round').textContent = `Раунд ${view.round}`;
    $('#discuss-pack').textContent = role ? `${role.packEmoji} ${role.packTitle}` : '';

    const order = (view.roundOrder || []).map((pid) => getPlayer(view, pid)).filter(Boolean);
    const line = $('#discuss-order');
    line.innerHTML = '';
    if (order.length) {
      const caption = document.createElement('span');
      caption.className = 'order-caption';
      caption.textContent = 'По кругу:';
      line.appendChild(caption);
    }
    order.forEach((player, idx) => {
      if (idx > 0) {
        const arrow = document.createElement('span');
        arrow.className = 'order-arrow';
        arrow.textContent = '→';
        arrow.setAttribute('aria-hidden', 'true');
        line.appendChild(arrow);
      }
      const chip = document.createElement('span');
      chip.className = `order-name${idx === 0 ? ' is-first' : ''}`;
      chip.textContent = player.name;
      if (idx === 0) chip.title = 'Начинает';
      line.appendChild(chip);
    });

    const isHost = !!view.you.isHost;
    const footer = $('#discuss-footer');
    footer.hidden = !isHost;
    const toVote = $('#discuss-to-vote');
    toVote.hidden = !isHost;
    toVote.disabled = !!state.endDiscussBusy;
    toVote.textContent = state.endDiscussBusy ? 'Переходим к голосованию…' : 'Завершить обсуждение →';

    if (changed) hideModal('role-modal');
  }

  function openRoleModal() {
    const view = state.view;
    const role = view && view.role;
    if (!role) return;

    const content = $('#role-modal-content');
    const isSpy = !!role.isSpy;
    const mainWord = isSpy ? role.packTitle : role.word;
    content.className = `role-mini ${isSpy ? 'is-spy' : 'is-local'}`;
    content.innerHTML = `
      <div class="role-mini__badge" id="role-modal-title">${isSpy ? 'Ты — шпион' : 'Ты — свой'}</div>
      <div class="role-mini__icon" aria-hidden="true">${isSpy ? '🕵️' : '🎭'}</div>
      <div class="role-mini__label">${isSpy ? 'Тема раунда' : 'Секретное слово'}</div>
      <div class="role-mini__word" id="role-modal-word">${escapeHtml(mainWord)}</div>
      <div class="role-mini__pack">${isSpy ? 'Секретное слово тебе неизвестно' : `Тема: ${role.packEmoji} ${escapeHtml(role.packTitle)}`}</div>
      <p class="role-mini__text">${isSpy
        ? 'Слушай вопросы и отвечай так, чтобы не выдать себя. Попробуй понять, о чём говорят остальные.'
        : 'Не называй слово прямо. Отвечай на вопросы так, чтобы свои поняли, а шпион — нет.'}</p>
    `;
    const wordEl = content.querySelector('#role-modal-word');
    if (isSpy) wordEl.dataset.size = 'theme';
    else applyWordSize(wordEl, mainWord, false);
    $('#role-modal').hidden = false;
  }

  // ============================================================
  //  ЭКРАН: ГОЛОСОВАНИЕ
  // ============================================================

  function renderVote(view, changed) {
    $('#vote-round').textContent = `Раунд ${view.round}`;
    const grid = $('#vote-grid');
    grid.innerHTML = '';
    const myVote = view.myVote || null;

    const others = view.players.filter((p) => p.id !== view.you.id);
    others.forEach((p) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `vote-btn${myVote === p.id ? ' is-selected' : ''}${p.online ? '' : ' is-offline'}`;
      btn.dataset.target = p.id;
      btn.setAttribute('aria-pressed', String(myVote === p.id));
      btn.innerHTML = `
        <span class="avatar" style="--hue:${hueFor(p.id)}" aria-hidden="true">${escapeHtml(firstLetter(p.name))}</span>
        <span class="vote-btn__body">
          <span class="vote-btn__name">${escapeHtml(p.name)}</span>
          <span class="vote-btn__sub">${p.online ? 'в сети' : 'не в сети'}</span>
        </span>
        <span class="vote-btn__check" aria-hidden="true">✓</span>
      `;
      grid.appendChild(btn);
    });

    const votedFor = myVote ? getPlayer(view, myVote) : null;
    $('#vote-status-text').textContent = votedFor ? `Твой голос: ${votedFor.name}` : 'Выбери игрока';
    $('#vote-progress').textContent = `${view.votedCount || 0} / ${view.votersTotal || 0}`;
  }

  function openVoteModal(target) {
    const view = state.view;
    const player = getPlayer(view, target);
    if (!player) return;
    state.votePendingTarget = target;
    const isChange = !!view.myVote;
    $('#vote-modal-title').textContent = isChange ? `Изменить голос на ${player.name}?` : `Голосовать за ${player.name}?`;
    $('#vote-modal-text').textContent = isChange
      ? 'Предыдущий выбор заменится новым. Голос тайный.'
      : 'Голос тайный. Пока не проголосовали все, выбор можно поменять.';
    $('#vote-confirm').textContent = isChange ? 'Да, поменять голос' : 'Да, голосовать';
    $('#vote-modal').hidden = false;
  }

  function closeVoteModal() {
    hideModal('vote-modal');
    state.votePendingTarget = null;
  }

  // ============================================================
  //  ЭКРАН: ПОСЛЕДНИЙ ШАНС ШПИОНА
  // ============================================================

  function renderGuess(view, changed) {
    if (changed) {
      state.guessSelected = null;
      state.guessBusy = false;
    }
    $('#guess-round').textContent = `Раунд ${view.round}`;
    const content = $('#guess-content');
    const role = view.role;
    const themeLine = role ? `${role.packEmoji} ${role.packTitle}` : '';

    if (!view.youAreSpy) {
      const accused = getPlayer(view, view.accusedId);
      content.innerHTML = `
        <div class="guess-hero">
          <div class="result-emoji" aria-hidden="true">⏳</div>
          <h2 class="result-title" id="guess-title">Шпион раскрыт!</h2>
          <p class="result-subtitle">Компания вычислила шпиона${accused ? ` — это <strong>${escapeHtml(accused.name)}</strong>` : ''}. Но у него есть последний шанс: если он угадает секретное слово, победа достанется ему.</p>
          <div class="guess-timer"><span class="guess-timer__label">Шпион думает…</span><span class="guess-timer__value" id="guess-timer">00:30</span></div>
          <div class="progress" aria-hidden="true"><div class="progress__bar" id="guess-progress"></div></div>
          <div class="wait-dots" aria-hidden="true"><span></span><span></span><span></span></div>
        </div>
        <p class="guess-note">Не подсказывай!${themeLine ? ` Тема раунда: ${escapeHtml(themeLine)}.` : ''}</p>
      `;
      return;
    }

    const options = Array.isArray(view.guessOptions) ? view.guessOptions : [];
    if (!state.guessSelected || !options.includes(state.guessSelected)) state.guessSelected = null;

    content.innerHTML = `
      <div class="guess-hero">
        <div class="result-emoji" aria-hidden="true">😬</div>
        <h2 class="result-title" id="guess-title">Тебя вычислили!</h2>
        <p class="result-subtitle">Но у тебя есть последний шанс: угадай секретное слово — и победа достанется тебе!</p>
        <div class="guess-timer"><span class="guess-timer__label">Осталось</span><span class="guess-timer__value" id="guess-timer">00:30</span></div>
        <div class="progress" aria-hidden="true"><div class="progress__bar" id="guess-progress"></div></div>
      </div>
      <div class="guess-options" id="guess-options" role="radiogroup" aria-label="Варианты ответа"></div>
      <button class="btn btn-primary btn-xl" id="guess-submit" type="button" disabled>Выбери слово</button>
      <button class="btn btn-text" id="guess-skip" type="button">Не знаю — сдаюсь</button>
      <p class="guess-note">Тема: ${escapeHtml(themeLine)}. Остальные узнают результат сразу после ответа.</p>
    `;

    const optionsWrap = $('#guess-options');
    options.forEach((word) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `guess-option${state.guessSelected === word ? ' is-selected' : ''}`;
      btn.dataset.word = word;
      btn.setAttribute('role', 'radio');
      btn.setAttribute('aria-checked', String(state.guessSelected === word));
      btn.disabled = !!state.guessBusy;
      btn.innerHTML = '<span class="guess-option__radio" aria-hidden="true"></span><span class="guess-option__text"></span>';
      btn.querySelector('.guess-option__text').textContent = word;
      optionsWrap.appendChild(btn);
    });
    updateGuessSelection();
  }

  function updateGuessSelection() {
    $$('#guess-options .guess-option').forEach((btn) => {
      const selected = btn.dataset.word === state.guessSelected;
      btn.classList.toggle('is-selected', selected);
      btn.setAttribute('aria-checked', String(selected));
      btn.disabled = !!state.guessBusy;
    });
    const submit = $('#guess-submit');
    if (submit) {
      submit.disabled = !state.guessSelected || !!state.guessBusy;
      if (state.guessBusy) submit.textContent = 'Отправляем ответ…';
      else submit.textContent = state.guessSelected ? `Ответить: «${state.guessSelected}»` : 'Выбери слово';
    }
    const skip = $('#guess-skip');
    if (skip) skip.disabled = !!state.guessBusy;
  }

  async function submitSpyGuess(choice) {
    if (state.guessBusy) return;
    state.guessBusy = true;
    if (state.view && state.view.phase === 'spy_guess') {
      renderGuess(state.view, false);
      tickClocks();
    }
    const res = await sessionAction({ action: 'spy_guess', choice });
    if (!res.ok) {
      state.guessBusy = false;
      showToast(res.error || 'Не удалось отправить ответ.');
      if (state.view && state.view.phase === 'spy_guess') {
        renderGuess(state.view, false);
        tickClocks();
      }
    }
  }

  // ============================================================
  //  ЭКРАН: РЕЗУЛЬТАТ
  // ============================================================

  function renderResult(view, changed) {
    const res = view.result;
    if (!res) return;

    const spy = getPlayer(view, res.spyId);
    const spyName = spy ? spy.name : '—';

    let emoji = '🕵️';
    let title = 'Шпион победил!';
    let subtitle = 'Компания не вычислила шпиона. Шпион забирает +2 очка.';

    if (res.outcome === 'locals_win') {
      emoji = '🎉';
      title = 'Компания победила!';
      if (res.guessTimedOut) subtitle = 'Шпион не успел угадать слово. Каждый свой получает +1 очко.';
      else if (res.guessChoice === null || res.guessChoice === undefined) subtitle = 'Шпион сдался, так и не назвав слово. Каждый свой получает +1 очко.';
      else subtitle = `Шпион назвал «${res.guessChoice}» — мимо! Каждый свой получает +1 очко.`;
    } else if (res.outcome === 'spy_win_guess') {
      emoji = '😈';
      title = 'Шпион украл победу!';
      subtitle = `Шпиона вычислили, но он угадал слово «${res.word}» и забирает +2 очка.`;
    }

    const votesHtml = res.votes.map((vote) => {
      const voter = getPlayer(view, vote.voterId);
      const target = getPlayer(view, vote.targetId);
      if (!voter || !target) return '';
      return `
        <div class="vote-line${vote.targetId === res.spyId ? ' is-spy' : ''}">
          <span>${escapeHtml(voter.name)}</span>
          <span class="vote-line__arrow" aria-hidden="true">→</span>
          <strong>${escapeHtml(target.name)}</strong>
        </div>
      `;
    }).join('');
    const votesWord = pluralWord(res.votes.length, ['голос', 'голоса', 'голосов']);

    const sorted = view.players
      .map((p, idx) => ({ ...p, idx, delta: (res.deltas && res.deltas[p.id]) || 0 }))
      .sort((a, b) => b.score - a.score || a.idx - b.idx);
    const topScore = sorted.length ? sorted[0].score : 0;

    const scoreHtml = sorted.map((p, idx) => {
      const leader = topScore > 0 && p.score === topScore;
      const deltaText = p.delta > 0 ? `+${p.delta} за раунд` : '0 за раунд';
      return `
        <div class="score-row${leader ? ' is-leader' : ''}">
          <span class="score-row__rank" aria-hidden="true">${idx + 1}</span>
          <div class="score-row__main">
            <span class="avatar avatar--sm" style="--hue:${hueFor(p.id)}" aria-hidden="true">${escapeHtml(firstLetter(p.name))}</span>
            <span class="score-row__name"><span>${escapeHtml(p.name)}</span>${p.id === res.spyId ? '<span class="badge badge--spy">шпион</span>' : ''}</span>
          </div>
          <div class="score-row__side">
            <span class="score-row__score">${p.score} ${pluralWord(p.score, ['очко', 'очка', 'очков'])}</span>
            <span class="score-row__delta${p.delta > 0 ? ' is-plus' : ''}">${deltaText}</span>
          </div>
        </div>
      `;
    }).join('');

    const isHost = !!view.you.isHost;
    let actionsHtml;
    if (isHost) {
      const offlineNames = view.players.filter((p) => !p.online).map((p) => p.name);
      const enough = view.players.length >= MIN_PLAYERS;
      const canContinue = enough && offlineNames.length === 0;
      let blockNote = '';
      if (!enough) blockNote = 'Нужно хотя бы 3 игрока, чтобы продолжить';
      else if (offlineNames.length) blockNote = `Ждём в сети: ${offlineNames.join(', ')}`;
      actionsHtml = `
        <button class="btn btn-primary btn-xl" id="result-next" type="button" ${canContinue ? '' : 'disabled'}>Следующий раунд →</button>
        ${blockNote ? `<p class="host-note">${escapeHtml(blockNote)}</p>` : ''}
        <button class="btn btn-ghost" id="result-finish" type="button">Завершить игру</button>
      `;
    } else {
      actionsHtml = '<div class="waiting-host"><span class="pulse-dot"></span> Ждём, когда хост продолжит…</div>';
    }

    $('#result-wrap').innerHTML = `
      <div class="result-hero">
        <div class="roles-top"><span class="round-pill">Раунд ${view.round} завершён</span></div>
        <div class="result-emoji" aria-hidden="true">${emoji}</div>
        <h2 class="result-title" id="result-title">${escapeHtml(title)}</h2>
        <p class="result-subtitle">${escapeHtml(subtitle)}</p>
      </div>

      <div class="reveal-cards">
        <div class="reveal-card reveal-card--spy">
          <span class="reveal-card__label">Шпион</span>
          <strong>${escapeHtml(spyName)}</strong>
        </div>
        <div class="reveal-card reveal-card--word">
          <span class="reveal-card__label">Секретное слово · ${escapeHtml(res.packEmoji)} ${escapeHtml(res.packTitle)}</span>
          <strong>${escapeHtml(res.word)}</strong>
        </div>
      </div>

      <section class="panel votes-panel" aria-label="Как голосовали">
        <div class="panel-head">
          <h2>Как голосовали</h2>
          <span class="panel-note">${res.votes.length} ${votesWord}</span>
        </div>
        <div class="votes-list">${votesHtml || '<span class="vote-line">Голосов нет</span>'}</div>
      </section>

      <section class="panel" aria-label="Счёт игроков">
        <div class="panel-head">
          <h2>Счёт</h2>
          <span class="panel-note">за раунд → всего</span>
        </div>
        <div class="scoreboard">${scoreHtml}</div>
      </section>

      <div class="result-actions">${actionsHtml}</div>
    `;

    if (changed) {
      if (res.outcome === 'locals_win') launchConfetti($('#result-confetti'));
      else $('#result-confetti').innerHTML = '';
    }
  }

  // ============================================================
  //  АВТОРИЗАЦИЯ: ГЛАВНАЯ
  // ============================================================

  function hideFormError() {
    const el = $('#form-error');
    if (el) el.hidden = true;
  }

  function showFormError(message) {
    const el = $('#form-error');
    if (!el) return;
    el.textContent = message;
    el.hidden = false;
  }

  function switchAuthTab(tab) {
    state.authTab = tab === 'join' ? 'join' : 'create';
    const isCreate = state.authTab === 'create';
    $('#tab-create').classList.toggle('is-active', isCreate);
    $('#tab-create').setAttribute('aria-selected', String(isCreate));
    $('#tab-join').classList.toggle('is-active', !isCreate);
    $('#tab-join').setAttribute('aria-selected', String(!isCreate));
    $('#panel-create').hidden = !isCreate;
    $('#panel-join').hidden = isCreate;
    hideFormError();

    if (isCreate && !$('#create-name').value && $('#join-name').value) {
      $('#create-name').value = $('#join-name').value;
    }
    if (!isCreate && !$('#join-name').value && $('#create-name').value) {
      $('#join-name').value = $('#create-name').value;
    }
  }

  function setAuthBusy(busy) {
    state.authBusy = !!busy;
    const createBtn = $('#create-submit');
    const joinBtn = $('#join-submit');
    createBtn.disabled = state.authBusy;
    joinBtn.disabled = state.authBusy;
    createBtn.textContent = (state.authBusy && state.authTab === 'create') ? 'Создаём комнату…' : 'Создать комнату →';
    joinBtn.textContent = (state.authBusy && state.authTab === 'join') ? 'Входим в комнату…' : 'Войти в комнату →';
    $$('.tab').forEach((tab) => { tab.disabled = state.authBusy; });
  }

  function finishAuthSuccess(res, name, loadingText) {
    saveName(name);
    saveSession({ room: res.room, player: res.player });
    state.session = { room: res.room, player: res.player };
    state.view = null;
    state.viewFingerprint = null;
    state.phaseKey = null;
    resetChatUi();
    stopPolling();
    clearRoomQueryParam();
    setAuthBusy(false);
    showLoading(loadingText);
    armLoadingTimeout();
    openStream(res.room, res.player);
  }

  function authFailed(tab, message) {
    setAuthBusy(false);
    showHome();
    switchAuthTab(tab);
    showFormError(message || 'Не получилось. Попробуй ещё раз.');
  }

  function parseRoomFromUrl() {
    let raw = '';
    try { raw = new URLSearchParams(location.search).get('room') || ''; } catch (err) { raw = ''; }
    if (!raw) return;
    const code = normalizeCode(raw);
    switchAuthTab('join');
    if (code) $('#join-code').value = code;
  }

  // ============================================================
  //  ПРИВЯЗКА СОБЫТИЙ
  // ============================================================

  function bindAuth() {
    $('#tab-create').addEventListener('click', () => { if (!state.authBusy) switchAuthTab('create'); });
    $('#tab-join').addEventListener('click', () => { if (!state.authBusy) switchAuthTab('join'); });

    $('#create-name').addEventListener('input', hideFormError);
    $('#join-name').addEventListener('input', hideFormError);
    $('#join-code').addEventListener('input', (e) => {
      const input = e.target;
      const mapped = normalizeCode(input.value);
      if (input.value !== mapped) input.value = mapped;
      hideFormError();
    });
    $('#join-code').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        $('#join-name').focus();
      }
    });

    $('#panel-create').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (state.authBusy) return;
      const name = cleanName($('#create-name').value);
      if (!name) {
        showFormError('Введи имя — от 1 до 16 символов.');
        $('#create-name').focus();
        return;
      }
      if (name.length > 16) {
        showFormError('Имя должно быть не длиннее 16 символов.');
        return;
      }
      hideFormError();
      setAuthBusy(true);
      showLoading('Создаём комнату…');
      const res = await postAction({ action: 'create', name });
      if (!res.ok) {
        authFailed('create', res.error);
        return;
      }
      finishAuthSuccess(res, name, 'Открываем комнату…');
    });

    $('#panel-join').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (state.authBusy) return;
      const code = normalizeCode($('#join-code').value);
      const name = cleanName($('#join-name').value);
      if (code.length !== 4) {
        showFormError('Код комнаты — 4 буквы. Посмотри его на экране хоста.');
        $('#join-code').focus();
        return;
      }
      if (!name) {
        showFormError('Введи имя — от 1 до 16 символов.');
        $('#join-name').focus();
        return;
      }
      if (name.length > 16) {
        showFormError('Имя должно быть не длиннее 16 символов.');
        return;
      }
      hideFormError();
      setAuthBusy(true);
      showLoading('Входим в комнату…');
      const res = await postAction({ action: 'join', room: code, name });
      if (!res.ok) {
        authFailed('join', res.error);
        return;
      }
      finishAuthSuccess(res, name, 'Открываем комнату…');
    });
  }

  async function leaveRoom() {
    const session = state.session;
    stopPolling();
    if (session) {
      // Не через sessionAction: после выхода опрос состояния уже не нужен.
      try { await postAction({ action: 'leave', room: session.room, player: session.player }); } catch (err) { /* уходим локально в любом случае */ }
    }
    clearTimeout(state.loadingTimer);
    closeStream();
    clearSession();
    state.session = null;
    state.view = null;
    state.viewFingerprint = null;
    state.phaseKey = null;
    state.votePendingTarget = null;
    resetChatUi();
    setConnectionBanner(false);
    hideAllModals();
    showHome();
    showToast('Ты вышел из комнаты');
  }

  function bindLobby() {
    $('#lobby-start').addEventListener('click', async () => {
      const view = state.view;
      if (!view || view.phase !== 'lobby' || !view.you.isHost || state.startBusy) return;
      const btn = $('#lobby-start');
      if (btn.disabled) return;
      state.startBusy = true;
      btn.disabled = true;
      btn.textContent = 'Запускаем игру…';
      const res = await sessionAction({ action: 'start_game' });
      if (!res.ok) {
        state.startBusy = false;
        showToast(res.error || 'Не удалось начать игру.');
        if (state.view && state.view.phase === 'lobby') renderLobby(state.view, false);
      }
    });

    $('#lobby-leave').addEventListener('click', async () => {
      const view = state.view;
      if (!view) return;
      const isHost = !!view.you.isHost;
      const question = isHost
        ? 'Закрыть комнату? Все игроки выйдут из игры.'
        : 'Выйти из комнаты?';
      if (!window.confirm(question)) return;
      await leaveRoom();
    });

    $('#lobby-packs').addEventListener('click', async (e) => {
      const btn = e.target.closest('.pack-chip');
      const view = state.view;
      if (!btn || btn.disabled || !view || view.phase !== 'lobby' || !view.you.isHost || state.settingsBusy) return;
      const packId = btn.dataset.pack;
      const selected = new Set(view.settings.packs);
      if (selected.has(packId)) {
        if (selected.size <= 1) {
          showToast('Оставь хотя бы одну тему для игры');
          return;
        }
        selected.delete(packId);
      } else {
        selected.add(packId);
      }
      const packs = Array.from(selected);
      state.settingsBusy = true;
      applyPackSelection(packs);
      const res = await sessionAction({ action: 'set_packs', packs });
      state.settingsBusy = false;
      if (!res.ok) {
        showToast(res.error || 'Не удалось изменить темы.');
        if (state.view && state.view.phase === 'lobby') renderLobby(state.view, false);
      }
    });

    $$('#lobby-times .chip').forEach((chip) => {
      chip.addEventListener('click', async () => {
        const view = state.view;
        if (!view || view.phase !== 'lobby' || !view.you.isHost || state.settingsBusy) return;
        const seconds = Number(chip.dataset.seconds);
        if (seconds === view.settings.discussSeconds) return;
        state.settingsBusy = true;
        const res = await sessionAction({ action: 'set_time', seconds });
        state.settingsBusy = false;
        if (!res.ok) {
          showToast(res.error || 'Не удалось изменить время обсуждения.');
          if (state.view && state.view.phase === 'lobby') renderLobby(state.view, false);
        }
      });
    });

    $('#lobby-players').addEventListener('click', async (e) => {
      const btn = e.target.closest('.kick-btn');
      if (!btn) return;
      const view = state.view;
      if (!view || view.phase !== 'lobby' || !view.you.isHost) return;
      const target = getPlayer(view, btn.dataset.kick);
      if (!target) return;
      if (!window.confirm(`Исключить игрока ${target.name} из комнаты?`)) return;
      btn.disabled = true;
      const res = await sessionAction({ action: 'kick', target: target.id });
      if (!res.ok) {
        showToast(res.error || 'Не удалось исключить игрока.');
        if (state.view && state.view.phase === 'lobby') renderLobby(state.view, false);
      }
    });

    $('#copy-link').addEventListener('click', async () => {
      if (!state.joinUrl) return;
      const ok = await copyText(state.joinUrl);
      showToast(ok ? 'Ссылка на комнату скопирована' : 'Не удалось скопировать — выдели адрес вручную');
    });
  }

  function bindRoles() {
    $('#roles-ready').addEventListener('click', async () => {
      const view = state.view;
      if (!view || view.phase !== 'roles' || view.youReady || state.rolesBusy) return;
      state.rolesBusy = true;
      const btn = $('#roles-ready');
      btn.disabled = true;
      btn.textContent = 'Отмечаем…';
      const res = await sessionAction({ action: 'ready' });
      state.rolesBusy = false;
      if (!res.ok) {
        showToast(res.error || 'Не удалось отметить готовность.');
        if (state.view && state.view.phase === 'roles') renderRoles(state.view, false);
      }
    });
  }

  function bindDiscuss() {
    $('#discuss-show-role').addEventListener('click', openRoleModal);
    $('#role-modal-close').addEventListener('click', () => hideModal('role-modal'));

    $('#discuss-to-vote').addEventListener('click', async () => {
      const view = state.view;
      if (!view || view.phase !== 'discuss' || !view.you.isHost || state.endDiscussBusy) return;
      state.endDiscussBusy = true;
      renderDiscuss(view, false);
      const res = await sessionAction({ action: 'end_discussion' });
      if (!res.ok) {
        state.endDiscussBusy = false;
        showToast(res.error || 'Не удалось завершить обсуждение.');
        if (state.view && state.view.phase === 'discuss') renderDiscuss(state.view, false);
      }
    });
  }

  function bindVote() {
    $('#vote-grid').addEventListener('click', (e) => {
      const btn = e.target.closest('.vote-btn');
      if (!btn) return;
      const view = state.view;
      if (!view || view.phase !== 'voting' || state.voteBusy) return;
      const target = btn.dataset.target;
      if (!target || view.myVote === target) return;
      openVoteModal(target);
    });

    $('#vote-cancel').addEventListener('click', closeVoteModal);

    $('#vote-confirm').addEventListener('click', async () => {
      const target = state.votePendingTarget;
      if (!target || state.voteBusy) return;
      closeVoteModal();
      state.voteBusy = true;
      const res = await sessionAction({ action: 'vote', target });
      state.voteBusy = false;
      if (!res.ok) {
        showToast(res.error || 'Не удалось проголосовать.');
        if (state.view && state.view.phase === 'voting') renderVote(state.view, false);
      }
    });
  }

  function bindGuess() {
    $('#guess-content').addEventListener('click', async (e) => {
      const view = state.view;
      if (!view || view.phase !== 'spy_guess' || !view.youAreSpy) return;

      const option = e.target.closest('.guess-option');
      if (option) {
        if (state.guessBusy || option.disabled) return;
        state.guessSelected = option.dataset.word;
        updateGuessSelection();
        return;
      }
      if (e.target.closest('#guess-submit')) {
        if (!state.guessSelected || state.guessBusy) return;
        await submitSpyGuess(state.guessSelected);
        return;
      }
      if (e.target.closest('#guess-skip')) {
        if (state.guessBusy) return;
        if (!window.confirm('Сдаться? Победа достанется компании.')) return;
        await submitSpyGuess(null);
      }
    });
  }

  function bindResult() {
    $('#result-wrap').addEventListener('click', async (e) => {
      const view = state.view;
      if (!view || view.phase !== 'result') return;

      const nextBtn = e.target.closest('#result-next');
      if (nextBtn) {
        if (nextBtn.disabled || state.nextBusy) return;
        state.nextBusy = true;
        nextBtn.disabled = true;
        nextBtn.textContent = 'Запускаем раунд…';
        const res = await sessionAction({ action: 'next_round' });
        if (!res.ok) {
          state.nextBusy = false;
          showToast(res.error || 'Не удалось запустить раунд.');
          if (state.view && state.view.phase === 'result') renderResult(state.view, false);
        }
        return;
      }

      const finishBtn = e.target.closest('#result-finish');
      if (finishBtn) {
        if (state.finishBusy) return;
        if (!window.confirm('Завершить игру и вернуться в лобби? Счёт новой игры начнётся с нуля.')) return;
        state.finishBusy = true;
        finishBtn.disabled = true;
        const res = await sessionAction({ action: 'to_lobby' });
        if (!res.ok) {
          state.finishBusy = false;
          showToast(res.error || 'Не удалось завершить игру.');
          if (state.view && state.view.phase === 'result') renderResult(state.view, false);
        }
      }
    });
  }

  function bindGlobal() {
    // Закрытие модалок по клику на фон
    const roleModal = $('#role-modal');
    if (roleModal) {
      roleModal.addEventListener('click', (e) => {
        if (e.target === roleModal) hideModal('role-modal');
      });
    }
    const voteModal = $('#vote-modal');
    if (voteModal) {
      voteModal.addEventListener('click', (e) => {
        if (e.target === voteModal) closeVoteModal();
      });
    }

    window.addEventListener('offline', () => {
      if (state.view) setConnectionBanner(true);
    });
    window.addEventListener('online', () => {
      if (state.session) resyncState();
    });

    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && state.pollTimer !== null) pollStateOnce();
    });

    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      if (!$('#role-modal').hidden) {
        hideModal('role-modal');
        return;
      }
      if (!$('#vote-modal').hidden) closeVoteModal();
    });
  }

  // ============================================================
  //  СТАРТ
  // ============================================================

  function init() {
    initSnow();

    const savedName = readName();
    if (savedName) {
      $('#create-name').value = savedName;
      $('#join-name').value = savedName;
    }

    bindAuth();
    bindLobby();
    bindRoles();
    bindDiscuss();
    bindVote();
    bindGuess();
    bindResult();
    bindChatForms();
    bindGlobal();

    parseRoomFromUrl();
    setInterval(tickClocks, 200);
    loadInfo();

    const session = readSession();
    if (session) restoreSession(session);
    else showHome();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
