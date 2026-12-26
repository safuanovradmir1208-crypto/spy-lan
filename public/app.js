// Экраны игры. Каждый экран один раз строится при смене фазы и потом только обновляется,
// поэтому набранный текст не пропадает, когда приходит чужое сообщение.
(() => {
  const $ = id => document.getElementById(id);
  const el = (tag, props = {}, ...kids) => {
    const node = document.createElement(tag), { data, aria, ...rest } = props;
    Object.assign(node, rest); Object.assign(node.dataset, data);
    for (const k in aria) node.setAttribute('aria-' + k, aria[k]);
    node.append(...kids.flat().filter(kid => kid !== null && kid !== undefined && kid !== false));
    return node;
  };
  const text = (node, value) => { if (node.textContent !== String(value)) node.textContent = value; };
  const store = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* приватный режим */ } } };
  const plural = (n, one, few, many) => n % 10 === 1 && n % 100 !== 11 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? few : many;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const GAMES = {
    spy: { name: 'Шпион', emoji: '🕵️', tag: 'детектив', rule: 'Все знают слово, кроме одного. Найдите его, пока он не догадался.' },
    double: { name: 'Двойник', emoji: '👯', tag: 'внимание', rule: 'У одного похожее, но другое слово. Он сам об этом не знает.' },
    battle: { name: 'Батл', emoji: '🎤', tag: 'рифмы', rule: 'Допиши строчку в рифму, а твой персонаж зачитает её на столе.' },
    crocodile: { name: 'Крокодил', emoji: '🐊', tag: 'объясни', rule: 'Один объясняет слово в чате, остальные угадывают. Называть слово нельзя.' },
    quiz: { name: 'Викторина', emoji: '🧠', tag: 'эрудиция', rule: 'Пять вопросов с вариантами. За верный ответ 10 очков, самому быстрому — ещё 5.' },
    letters: { name: 'Буквы', emoji: '🔤', tag: 'скорость', rule: 'Слово перемешано. Кто первый напишет разгадку в чат, тот забирает 2 очка.' },
    who: { name: 'Кто из нас?', emoji: '👉', tag: 'голосование', rule: 'Вопрос про всех — голосуйте за того, кто подходит, и приносите ему очки.' },
    blitz: { name: 'Блиц', emoji: '⚡', tag: 'быстрый ответ', rule: 'Короткий вопрос — кто первый напишет верный ответ в чат, тот получает 2 очка.' },
    riddle: { name: 'Данетка', emoji: '🧩', tag: 'логика', rule: 'Странная ситуация и хост, который знает разгадку. Задавайте вопросы в чате!' },
    fanta: { name: 'Фанты', emoji: '🎁', tag: 'задания', rule: 'Случайный игрок получает весёлое задание. Выполнил — плюс очко!' },
  };
  const scene = window.createScene($('scene')), sound = window.createSound();
  const dock = $('dock'), hud = $('hud');
  let view = null, screen = null, key = '', wardrobe = null, info = null;

  /* ---------- Мелочи ---------- */
  let toastTimer;
  function toast(message) { $('toast').textContent = message; $('toast').className = 'on'; clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('toast').className = ''; }, 3200); }
  // Пока запрос летит, кнопка не нажимается второй раз.
  function button(label, props, run) {
    const b = el('button', { type: 'button', ...props }, label);
    b.onclick = async () => { if (b.dataset.busy) return; b.dataset.busy = 1; try { await run(b); } finally { delete b.dataset.busy; } };
    return b;
  }
  async function act(action, data) { const res = await net.act(action, data); if (!res.ok) toast(res.error || 'Не получилось.'); return res; }
  const player = id => view.players.find(p => p.id === id);
  const nameOf = id => id === view.you.id ? 'Ты' : player(id)?.name || 'Сосед';
  // За столом ты всегда на переднем месте, остальные идут по кругу в общем порядке.
  const table = () => { const i = view.players.findIndex(p => p.id === view.you.id); return [...view.players.slice(i), ...view.players.slice(0, i)]; };
  const seatOf = id => table().findIndex(p => p.id === id);
  const colorOf = p => { const shirt = window.LOOKS.find(l => l.key === 'color').swatches[p?.look.color ?? 0], n = parseInt(shirt.slice(1), 16); return '#' + [16, 8, 0].map(s => Math.round((n >> s & 255) * .5 + 127).toString(16).padStart(2, '0')).join(''); };
  const left = () => Math.max(0, (view?.phaseEndsAt || 0) - Date.now() - net.offset);

  function layout() {
    const vv = window.visualViewport;
    document.body.style.setProperty('--app', Math.round(vv ? vv.height : innerHeight) + 'px');
    if (!scene) return;
    const top = hud.childElementCount ? hud.getBoundingClientRect().bottom : 0, box = dock.getBoundingClientRect();
    const total = $('scene').getBoundingClientRect().height;
    // На широком экране лист стоит справа, и камера смотрит в свободную часть слева.
    if (matchMedia('(min-width:900px)').matches && dock.classList.contains('sheet') && !dock.classList.contains('ballot')) return scene.set({ top: 0, bottom: 0, right: innerWidth - box.left });
    scene.set({ right: 0, top: Math.min(top, total * .2), bottom: Math.min(total * .8, dock.className === 'air' ? box.height * .8 : box.height) });
  }
  function mount(kind, hudNodes, ...nodes) {
    dock.className = kind; dock.replaceChildren(...nodes.flat().filter(Boolean)); hud.replaceChildren(...hudNodes.filter(Boolean));
    dock.scrollTop = 0; layout();
  }
  function cut(change) { $('fade').className = 'on'; setTimeout(() => { change(); scene?.cut(); setTimeout(() => { $('fade').className = ''; }, 60); }, calm ? 0 : 200); }

  /* ---------- Чат ---------- */
  function chatBox(hint) {
    const log = el('div', { className: 'log', role: 'log', tabIndex: 0 }), input = el('input', { maxLength: 300, placeholder: hint, autocomplete: 'off', enterKeyHint: 'send' });
    input.setAttribute('aria-label', 'Сообщение');
    const form = el('form', { className: 'say' }, input, el('button', { type: 'submit' }, 'Сказать'));
    let sending = false;
    form.onsubmit = async event => {
      event.preventDefault();
      const value = input.value.trim(); if (!value || sending) return;
      sending = true; input.value = '';
      const res = await act('chat_send', { text: value });
      sending = false; if (!res.ok && !input.value) input.value = value;
    };
    let seen = -1;
    return { log, form, input, update() {
      const chat = view.chat || [], newest = chat.at(-1)?.id || 0;
      if (newest === seen) return; seen = newest;
      const stick = log.scrollHeight - log.scrollTop - log.clientHeight < 80;
      log.replaceChildren(...chat.map(m => { const who = el('b', {}, m.senderId === view.you.id ? 'Ты' : m.senderName); who.style.setProperty('--who', colorOf(player(m.senderId))); return el('p', {}, who, ' ', m.text); }));
      if (stick) log.scrollTop = log.scrollHeight;
    } };
  }
  const timer = () => { const node = el('span', { className: 'clock', role: 'timer' }); return node; };
  function tick() {
    const sec = Math.ceil(left() / 1000), clock = hud.querySelector('.clock');
    if (clock && view?.phaseEndsAt) { text(clock, `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`); clock.classList.toggle('late', sec <= 15); }
    screen?.tick?.();
  }
  setInterval(tick, 200);

  /* ---------- Вход ---------- */
  function homeScreen() {
    const invited = (new URLSearchParams(location.search).get('room') || '').toUpperCase().slice(0, 4);
    const name = el('input', { maxLength: 16, value: store.get('spy-night-name-v2') || '', placeholder: 'Как тебя звать', autocomplete: 'nickname', enterKeyHint: 'go' });
    name.setAttribute('aria-label', 'Имя');
    const code = el('input', { maxLength: 4, value: invited, placeholder: 'Код', autocomplete: 'off', autocapitalize: 'characters', spellcheck: false, className: 'code' });
    code.setAttribute('aria-label', 'Код комнаты');
    code.oninput = () => { const map = { А: 'A', В: 'B', С: 'C', Е: 'E', Н: 'H', К: 'K', М: 'M', Р: 'P', Т: 'T', У: 'Y', Х: 'X' }; code.value = [...code.value.toUpperCase()].map(c => map[c] || c).join('').replace(/[^A-Z]/g, ''); };
    const enter = async payload => {
      const who = name.value.trim();
      if (!who) { name.focus(); return toast('Напиши имя, а то соседи не узнают.'); }
      sound.bell();
      const res = await net.enter({ ...payload, name: who });
      if (!res.ok) return toast(res.error);
      store.set('spy-night-name-v2', who);
      history.replaceState(null, '', location.pathname);
      if (store.get('podezd-sound') === null) sound.on = !!res.host;
      let saved; try { saved = JSON.parse(store.get('podezd-look')); } catch { saved = null; }
      if (saved) net.act('set_look', { look: saved }); else firstTime = true;
    };
    const join = button('Войти', { className: invited ? 'main' : 'second' }, () => code.value.length === 4 ? enter({ action: 'join', room: code.value }) : (code.focus(), toast('Код из четырёх букв, он у того, кто собрал комнату.')));
    const create = button('Собрать компанию', { className: invited ? 'second' : 'main' }, () => enter({ action: 'create' }));
    const form = el('form', { className: 'enter' }, name, invited ? null : create, el('div', { className: 'row' }, code, join), invited ? create : null);
    form.onsubmit = e => { e.preventDefault(); (code.value.length === 4 ? join : create).click(); };
    scene?.set({ view: 'home', people: [], focus: null });
    const chips = el('div', { className: 'home-chips', 'aria-label': 'Игры в наборе' }, Object.values(GAMES).map(g => el('span', { title: g.rule }, `${g.emoji} ${g.name}`)));
    mount('air', [], el('div', { className: 'title' }, el('h1', {}, 'Подъезд'), el('p', {}, 'Десять игр для своих. От 3 до 12 человек, каждый со своего телефона.'), chips), form);
    return {};
  }
  let firstTime = false;

  /* ---------- Шкаф ---------- */
  function openWardrobe(then) {
    if (wardrobe) return;
    const look = { ...player(view.you.id).look }, groups = [...new Set(window.LOOKS.map(l => l.group))];
    let tab = groups[0], sing;
    const body = el('div', { className: 'options' }), tabs = el('div', { className: 'tabs', role: 'group', aria: { label: 'Что меняем' } });
    const show = () => scene?.model(look);
    const draw = () => {
      tabs.replaceChildren(...groups.map(g => el('button', { type: 'button', onclick: () => { tab = g; draw(); body.scrollTop = 0; }, aria: { pressed: g === tab } }, g)));
      scene?.set({ close: tab === 'Голова', turn: 0 });
      body.replaceChildren(...window.LOOKS.filter(l => l.group === tab).map(part => el('fieldset', {}, el('legend', {}, part.title), el('div', { className: 'pick' }, part.options.map((label, i) => {
        const b = el('button', { type: 'button', aria: { pressed: look[part.key] === i } }, part.swatches ? '' : label);
        if (part.swatches) { b.className = 'swatch'; b.style.background = part.swatches[i]; b.setAttribute('aria-label', label); b.title = label; }
        b.onclick = () => {
          look[part.key] = i; show(); [...b.parentNode.children].forEach((c, j) => c.setAttribute('aria-pressed', j === i));
          if (part.key === 'voice') { sound.preview(look); scene?.set({ sing: true }); clearTimeout(sing); sing = setTimeout(() => scene?.set({ sing: false }), 1900); }
        };
        return b;
      })))));
    };
    const close = () => { clearTimeout(sing); wardrobe = null; scene?.set({ sing: false }); key = ''; cut(() => { if (view) render(); }); };
    const lucky = button('Наугад', { className: 'second' }, () => { for (const p of window.LOOKS) look[p.key] = Math.floor(Math.random() * p.options.length); show(); draw(); });
    const done = button('Готово', { className: 'main' }, async () => { store.set('podezd-look', JSON.stringify(look)); await act('set_look', { look }); close(); then?.(); });
    wardrobe = { close, look };
    screen = {};
    cut(() => { if (!wardrobe) return; show(); scene?.set({ view: 'mirror', turn: 0 }); $('names').hidden = true; mount('sheet wardrobe', [], el('div', { className: 'bar' }, lucky, done), tabs, body); draw(); layout(); });
  }

  /* ---------- Комната ---------- */
  function joinLink() {
    const local = /^(localhost|127\.|\[::1\])/.test(location.hostname), base = local ? info?.lanUrl : location.origin;
    return base ? `${base.replace(/\/+$/, '')}/?room=${view.code}` : null;
  }
  async function copy(value) {
    try { await navigator.clipboard.writeText(value); } catch {
      const area = el('textarea', { value, readOnly: true }); area.style.cssText = 'position:fixed;top:-99px'; document.body.append(area); area.select(); document.execCommand('copy'); area.remove();
    }
    toast('Ссылка скопирована.');
  }
  function lobbyScreen() {
    const host = view.you.isHost, chat = chatBox('Написать соседям');
    const qr = el('div', { className: 'qr' }), link = button('Скопировать ссылку', { className: 'quiet' }, () => copy(joinLink()));
    const games = el('div', { className: 'games', role: 'group', aria: { label: 'Игра' } }), packs = el('div', { className: 'pick' }), times = el('div', { className: 'pick' }), people = el('ul', { className: 'people' });
    const packTitle = el('h2'), timeTitle = el('h2', {}, 'Сколько болтаем'), settings = el('div', { className: 'settings' }, packTitle, packs, timeTitle, times);
    const start = button('Начать', { className: 'main' }, () => act('start_game')), note = el('p', { className: 'note' });
    const leave = button(host ? 'Закрыть комнату' : 'Уйти', { className: 'quiet' }, async () => { if (host && view.players.length > 1 && !confirm('Комната закроется для всех. Закрыть?')) return; const res = await act('leave'); if (res.ok) net.drop(''); });
    mount('sheet', [],
      el('div', { className: 'bar' }, button('Переодеться', { className: 'second' }, () => openWardrobe()), host ? start : null), note,
      el('div', { className: 'invite' }, el('div', {}, el('span', {}, 'Код комнаты'), el('strong', {}, view.code), link), qr),
      el('div', { className: 'menu-head' }, el('h2', {}, 'Во что играем?'), el('span', {}, `${Object.keys(GAMES).length} игр — выбирай настроение`)),
      games, settings, el('h2', {}, 'Кто пришёл'), people, el('h2', {}, 'Чат'), chat.log, chat.form, leave);
    let drawn = '', qrFor = null;
    return { scene: () => ({ view: 'lobby', focus: null }), update() {
      const n = view.players.length, url = joinLink();
      start.disabled = n < 3; text(start, n < 3 ? `Нужно ещё ${3 - n}` : 'Начать');
      text(note, host ? (n < 3 ? 'Позови хотя бы троих, считая себя.' : `Играем в «${GAMES[view.game].name}», за столом ${n}.`) : `Хост выбирает игру. Сейчас «${GAMES[view.game].name}».`);
      link.hidden = !url;
      if (url !== qrFor) { qrFor = url; qr.hidden = !url; if (url) { const q = window.qrcode(0, 'M'); q.addData(url); q.make(); qr.innerHTML = q.createSvgTag({ cellSize: 4, margin: 2, scalable: true }); qr.firstChild.setAttribute('aria-label', 'QR-код для входа'); } }
      chat.update();
      const sign = JSON.stringify([view.game, view.players.map(p => [p.id, p.name, p.online]), view.settings, view.doublePacks, view.crocodilePacks, host]);
      if (sign === drawn) return; drawn = sign;
      games.replaceChildren(...Object.entries(GAMES).map(([id, g]) => el('button', { type: 'button', className: 'game-card', disabled: !host, aria: { pressed: id === view.game }, onclick: () => act('set_game', { game: id }) },
        el('span', { className: 'g-emoji', 'aria-hidden': 'true' }, g.emoji),
        el('span', { className: 'g-body' }, el('b', {}, g.name), el('em', {}, g.tag)),
        el('span', { className: 'g-rule' }, g.rule))));
      const packGame = ['spy', 'double', 'crocodile'].includes(view.game);
      settings.hidden = !packGame;
      if (packGame) {
        const double = view.game === 'double', croco = view.game === 'crocodile';
        const all = double ? view.doublePacksMeta : croco ? view.crocodilePacksMeta : view.packsMeta;
        const chosen = double ? view.doublePacks : croco ? view.crocodilePacks : view.settings.packs;
        text(packTitle, 'Темы');
        const send = list => list.length ? act('set_packs', { packs: list }) : toast('Оставь хотя бы одну тему.');
        packs.replaceChildren(...all.map(p => el('button', { type: 'button', disabled: !host, title: p.description, aria: { pressed: chosen.includes(p.id) }, onclick: () => send(chosen.includes(p.id) ? chosen.filter(x => x !== p.id) : [...chosen, p.id]) }, p.title)),
          host && chosen.length < all.length ? el('button', { type: 'button', className: 'all', onclick: () => send(all.map(p => p.id)) }, 'Выбрать все') : '');
        const withTime = view.game === 'spy' || view.game === 'double';
        timeTitle.hidden = !withTime; times.hidden = !withTime;
        if (withTime) times.replaceChildren(...[120, 180, 300].map(s => el('button', { type: 'button', disabled: !host, aria: { pressed: s === view.settings.discussSeconds }, onclick: () => act('set_time', { seconds: s }) }, `${s / 60} ${plural(s / 60, 'минута', 'минуты', 'минут')}`)));
      }
      people.replaceChildren(...view.players.map(p => el('li', {}, el('span', {}, p.name), el('small', {}, !p.online ? 'не в сети' : p.isHost ? 'хост' : p.id === view.you.id ? 'это ты' : ''),
        host && !p.isHost ? button('Выгнать', { className: 'quiet', aria: { label: `Выгнать: ${p.name}` } }, () => act('kick', { target: p.id })) : null)));
    } };
  }

  /* ---------- Слово ---------- */
  function roleLines() {
    const role = view.role;
    if (role.isSpy) return ['Ты шпион', `Тема: ${role.packTitle}. Слово знают все, кроме тебя. Не спались.`];
    return [role.word, view.game === 'double' ? `Тема: ${role.packTitle}. У кого-то слово другое. Возможно, у тебя.` : `Тема: ${role.packTitle}. Один из вас этого слова не знает.`];
  }
  function rolesScreen() {
    const word = el('strong'), about = el('p'), card = el('button', { type: 'button', className: 'card' }), wait = el('p', { className: 'note' });
    let shown = false;
    const ready = button('Запомнил', { className: 'main', disabled: true }, () => act('ready'));
    const draw = () => { const [w, a] = roleLines(); word.style.fontSize = shown && w.length > 14 ? '27px' : ''; text(word, shown ? w : 'Нажми, чтобы посмотреть'); text(about, shown ? a : 'Прикрой экран от соседей.'); };
    card.append(word, about);
    card.onclick = () => { shown = !shown; if (shown) seen = true; draw(); this_.update(); };
    let seen = false;
    mount('sheet small', [el('span', { className: 'badge' }, `Раунд ${view.round}`)], card, ready, wait);
    draw();
    const this_ = { scene: () => ({ view: 'lobby', focus: null }), update() {
      const online = view.players.filter(p => p.online), rest = online.filter(p => !view.readyIds.includes(p.id));
      ready.disabled = !seen || view.youReady; text(ready, view.youReady ? 'Ждём остальных' : 'Запомнил');
      text(wait, view.youReady && rest.length ? `Ещё читают: ${rest.map(p => p.name).join(', ')}` : '');
    } };
    return this_;
  }

  /* ---------- Обсуждение ---------- */
  function discussScreen() {
    const chat = chatBox(view.game === 'double' ? 'Намекни на своё слово' : 'Спроси или ответь');
    const order = (view.roundOrder || []).map(nameOf), mineCard = el('p', { className: 'peek', hidden: true });
    const peek = button('Моё слово', { className: 'chip' }, () => { const [w, a] = roleLines(); mineCard.hidden = !mineCard.hidden; text(mineCard, `${w}. ${a}`); layout(); });
    const vote = view.you.isHost ? button('К голосованию', { className: 'second' }, () => act('end_discussion')) : null;
    const start = el('p', { className: 'hint' }, view.game === 'double' ? `Каждый по кругу даёт намёк. Начинает ${order[0]}.` : `Задавайте вопросы по кругу. Начинает ${order[0]}.`);
    mount('air talk', [timer(), peek], mineCard, start, chat.log, chat.form, vote);
    return { scene: () => { const last = (view.chat || []).at(-1), i = last ? seatOf(last.senderId) : -1; return { view: 'talk', focus: i > 0 ? i : null }; }, update() { chat.update(); start.hidden = (view.chat || []).length > 2; layout(); } };
  }

  /* ---------- Голосование: отрывное объявление ---------- */
  function voteScreen() {
    let picked = null;
    const question = view.game === 'double' ? 'Кто двойник?' : 'Кто шпион?', ask = el('h2'), note = el('p', { className: 'note' });
    const others = table().slice(1), strips = el('div', { className: 'strips', role: 'group', aria: { label: 'Подозреваемые' } }, others.map(p => {
      const label = el('span', {}, p.name); label.style.fontSize = Math.min(18, 205 / Math.max(6, p.name.length)) + 'px';
      return el('button', { type: 'button', className: 'strip', data: { id: p.id }, onclick: () => pick(p.id) }, label);
    }));
    const tear = button('Оторвать', { className: 'main' }, async () => { if (!picked) return; const res = await act('vote', { target: picked }); if (res.ok) { picked = null; draw(); } });
    const pick = id => { if (id === view.myVote) return; picked = id; draw(); };
    const draw = () => {
      const now = picked || view.myVote;
      text(ask, picked ? player(picked).name : view.myVote ? `Твой голос: ${player(view.myVote)?.name}` : question);
      tear.hidden = !picked && !!view.myVote; tear.disabled = !picked;
      text(note, `Проголосовали ${view.votedCount} из ${view.votersTotal}${view.myVote ? '. Можно передумать.' : '.'}`);
      for (const b of strips.children) { b.setAttribute('aria-pressed', b.dataset.id === picked); b.classList.toggle('torn', b.dataset.id === view.myVote); b.disabled = b.dataset.id === view.myVote; }
      scene?.set({ picked: now ? seatOf(now) : null });
      [...$('names').children].forEach((n, i) => n.classList.toggle('on', i === (now ? seatOf(now) : -1)));
    };
    mount('sheet ballot', [], el('div', { className: 'notice' }, el('div', {}, ask, note), tear), strips);
    return { scene: () => ({ view: 'vote', focus: null }), pick: i => { const p = table()[i]; if (p) pick(p.id); }, update: draw };
  }

  /* ---------- Последний шанс ---------- */
  function guessScreen() {
    const accused = view.accusedId, you = view.youAreSpy;
    mount('air', [timer()], el('div', { className: 'title' }, el('h2', {}, you ? 'Тебя поймали' : `Шпион ${player(accused)?.name}`), el('p', {}, you ? 'Угадаешь слово, и победа всё равно твоя.' : 'Но у шпиона есть 30 секунд, чтобы угадать слово.')),
      you ? el('div', { className: 'answers' }, view.guessOptions.map(w => button(w, { className: 'main' }, () => act('spy_guess', { choice: w }))), button('Сдаюсь', { className: 'quiet' }, () => act('spy_guess', { choice: null }))) : null);
    return { scene: () => ({ view: 'close', focus: seatOf(accused), shades: false }) };
  }

  /* ---------- Батл ---------- */
  function writeScreen() {
    const mineVerse = view.battle.mine;
    if (!mineVerse) { mount('air', [timer()], el('h2', {}, 'Соседи пишут')); return {}; }
    const rival = mineVerse.rivalId, wait = el('p', { className: 'note' });
    let draft, dirty = false;
    const inputs = mineVerse.setups.map((s, i) => { const f = el('textarea', { rows: 2, maxLength: 80, value: mineVerse.lines[i], placeholder: 'Твоя строчка в рифму', enterKeyHint: 'done' }); f.setAttribute('aria-label', `Продолжи: ${s.text}`); f.oninput = () => { dirty = true; clearTimeout(draft); draft = setTimeout(save, 500); sync(); }; f.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); inputs[i + 1] ? inputs[i + 1].focus() : f.blur(); } }; return f; });
    const lines = () => inputs.map(f => f.value.trim());
    const save = () => { clearTimeout(draft); if (dirty && !view.battle?.mine?.done) { dirty = false; net.act('battle_write', { lines: lines(), done: false }); } };
    const done = button('Сдать текст', { className: 'main' }, async () => { clearTimeout(draft); dirty = false; await act('battle_write', { lines: lines(), done: !view.battle.mine.done }); });
    const sync = () => { const ok = view.battle.mine.done; inputs.forEach(f => { f.disabled = ok; }); text(done, ok ? 'Поправить' : 'Сдать текст'); done.className = ok ? 'second' : 'main'; done.disabled = !ok && !lines().some(Boolean); };
    mount('sheet write', [timer(), el('span', { className: 'badge' }, `Против: ${player(rival)?.name}`)],
      mineVerse.setups.map((s, i) => { const help = el('p', { className: 'note', hidden: true }, s.rhymes); return el('div', { className: 'verse' }, el('p', { className: 'given' }, s.text), inputs[i], el('button', { type: 'button', className: 'quiet', onclick: () => { help.hidden = !help.hidden; } }, 'Подсказать рифмы'), help); }), done, wait);
    let forced = false;
    return { scene: () => ({ view: 'close', focus: seatOf(rival), shades: false }), update() {
      sync(); const rest = view.players.filter(p => p.online && !view.battle.doneIds.includes(p.id));
      text(wait, view.battle.mine.done ? `Ещё пишут: ${rest.map(p => p.name).join(', ')}` : 'Можно сдать и одну строчку.');
    }, tick() { if (left() < 1500 && !forced) { forced = true; save(); } } };
  }
  const soundButton = () => { const b = el('button', { type: 'button', className: 'chip' }); const draw = () => { text(b, sound.on ? 'Звук включён' : 'Звук выключен'); b.setAttribute('aria-pressed', sound.on); }; b.onclick = () => { sound.on = !sound.on; store.set('podezd-sound', sound.on ? '1' : '0'); draw(); screen?.sound?.(); }; draw(); return b; };
  function performScreen() {
    const b = view.battle, me = b.performerId === view.you.id, who = player(b.performerId), now = el('p', { className: 'bar-line', aria: { live: 'polite' } }), before = el('p', { className: 'bar-prev' });
    const cheer = button(me ? 'Ты на столе' : 'Мощно!', { className: 'main', disabled: me }, () => net.act('battle_cheer'));
    mount('air perform', [el('span', { className: 'badge' }, `${b.index + 1} из ${b.order.length}`), soundButton()], el('h2', {}, `${me ? 'Ты' : who?.name} против: ${nameOf(b.rivalId)}`), before, now, cheer);
    const elapsed = () => Date.now() + net.offset - b.startedAt;
    const play = () => sound.perform({ text: b.text, cues: b.cues, beatMs: b.beatMs, elapsed: elapsed(), look: who.look });
    play();
    let heard = b.cheers, line = null;
    return { scene: () => ({ view: 'battle', focus: seatOf(b.performerId) }), sound: play, leave: sound.stop,
      update() { if (view.battle.cheers > heard) scene?.cheer(); heard = view.battle.cheers; },
      tick() {
        const t = elapsed(), i = b.cues.findLastIndex(c => t >= c), at = i < 0 ? -1 : i;
        if (at === line) return; line = at;
        const over = at >= b.text.length;
        text(now, at < 0 ? 'Микрофон, раз, раз' : over ? b.text.at(-1).text : b.text[at].text); now.classList.toggle('own', at >= 0 && (over || b.text[at].own));
        text(before, at > 0 && !over ? b.text[at - 1].text : ''); scene?.set({ sing: at >= 0 && !over });
      } };
  }
  function verseVoteScreen() {
    const chat = chatBox('Обсудить'), note = el('p', { className: 'note' }), list = el('div', { className: 'verses', role: 'group', aria: { label: 'Куплеты' } });
    list.append(...view.battle.verses.map(v => { const own = v.playerId === view.you.id; return button([el('b', {}, own ? 'Твой куплет' : player(v.playerId)?.name), ...v.text.map(l => el('span', { className: l.own ? 'own' : '' }, l.text))], { className: 'verse-card', disabled: own, data: { id: v.playerId } }, () => act('battle_vote', { target: v.playerId })); }));
    mount('sheet', [timer()], el('h2', { className: 'big' }, 'Кто размазал?'), note, list, chat.log, chat.form);
    return { scene: () => ({ view: 'lobby', focus: null }), update() { chat.update(); text(note, `Проголосовали ${view.battle.votedCount} из ${view.battle.votersTotal}.${view.battle.myVote ? ' Можно передумать.' : ''}`); for (const b of list.children) b.setAttribute('aria-pressed', b.dataset.id === view.battle.myVote); } };
  }

  /* ---------- Крокодил ---------- */
  function crocodileScreen() {
    const c = view.crocodile, chat = chatBox(c.youExplain ? 'Подсказка (без слова)' : 'Твоя версия…');
    let shown = false;
    const word = el('strong'), card = el('button', { type: 'button', className: 'card' });
    card.append(word);
    card.onclick = () => { shown = !shown; draw(); };
    const lead = el('p', { className: 'hint' });
    const skip = view.you.isHost ? button('Пропустить слово', { className: 'quiet' }, () => act('crocodile_skip')) : null;
    function draw() { card.hidden = !c.youExplain; if (c.youExplain) text(word, shown ? c.word : 'Нажми, чтобы увидеть слово'); }
    mount('air talk', [timer(), skip], card, lead, chat.log, chat.form);
    draw();
    const focus = seatOf(c.explainerId);
    return { scene: () => ({ view: 'talk', focus: focus > 0 ? focus : null }), update() {
      draw(); chat.update();
      text(lead, c.youExplain ? `Тема: ${c.packTitle}. Объясняй в чате, не называя слово и однокоренные.` : `${c.explainerName} объясняет слово (${c.packTitle}). Пиши версии в чат!`);
      layout();
    } };
  }

  /* ---------- Викторина ---------- */
  function quizScreen() {
    let picked = view.quiz.myChoice;
    const note = el('p', { className: 'note' }), list = el('div', { className: 'answers', role: 'group', aria: { label: 'Варианты ответа' } });
    const opts = view.quiz.options.map((label, i) => button(label, { className: 'answer' }, async () => {
      if (picked !== null) return;
      const res = await act('quiz_answer', { choice: i });
      if (res.ok) { picked = i; draw(); }
    }));
    list.append(...opts);
    function draw() {
      if (view.quiz.myChoice !== null && picked === null) picked = view.quiz.myChoice;
      opts.forEach((b, i) => { b.disabled = view.quiz.youAnswered || picked !== null; b.setAttribute('aria-pressed', String(i === picked)); });
      text(note, view.quiz.youAnswered ? `Ждём остальных: ответили ${view.quiz.answeredIds.length} из ${view.quiz.playersTotal}.` : `Ответили ${view.quiz.answeredIds.length} из ${view.quiz.playersTotal}.`);
    }
    mount('sheet', [timer(), el('span', { className: 'badge' }, `Вопрос ${view.quiz.index + 1} из ${view.quiz.total}`)],
      el('h2', { className: 'quiz-q' }, view.quiz.question), list, note);
    draw();
    return { scene: () => ({ view: 'lobby', focus: null }), update: draw };
  }
  function quizRevealScreen() {
    const q = view.quiz, rv = q.reveal, host = view.you.isHost;
    const options = el('div', { className: 'answers' }, q.options.map((label, i) => {
      const mine = q.myChoice === i;
      return el('div', { className: 'answer' + (i === rv.correct ? ' right' : '') + (mine && i !== rv.correct ? ' wrong' : '') + (mine ? ' picked' : '') }, label);
    }));
    const rows = rv.answers.filter(a => a.choice !== null).map(a => el('li', {},
      el('span', {}, (a.playerId === view.you.id ? 'Ты' : player(a.playerId)?.name || 'Сосед') + (a.playerId === rv.fastestId ? ' ⚡' : '')),
      el('small', {}, q.options[a.choice]), el('b', {}, a.points ? `+${a.points}` : '0')));
    const next = host ? button('Дальше', { className: 'main' }, () => act('quiz_next')) : el('p', { className: 'note' }, 'Следующий вопрос начнётся сам.');
    mount('sheet', [timer(), el('span', { className: 'badge' }, `Вопрос ${q.index + 1} из ${q.total}`)],
      el('h2', { className: 'quiz-q' }, q.question), options,
      el('p', { className: 'note' }, rv.fastestId ? `Быстрее всех: ${rv.fastestId === view.you.id ? 'ты' : nameOf(rv.fastestId)} — бонус +5.` : 'Верных ответов нет.'),
      rows.length ? el('ul', { className: 'people score' }, rows) : null, next);
    return { scene: () => ({ view: 'lobby', focus: null }) };
  }

  /* ---------- Буквы ---------- */
  function lettersScreen() {
    const ls = view.letters, chat = chatBox('Напиши слово в чат…'), host = view.you.isHost;
    const parts = [];
    if (view.phase === 'letters') {
      parts.push(el('div', { className: 'scrambled', aria: { label: 'Перемешанные буквы' } }, ls.scrambled.split('').join(' ')),
        el('p', { className: 'hint' }, 'Угадай слово и напиши его в чат. Кто первый — тому 2 очка.'));
    } else {
      const rv = ls.reveal || {};
      parts.push(el('div', { className: 'card' }, el('strong', {}, rv.word || ''),
        el('p', {}, rv.solvedBy ? `${nameOf(rv.solvedBy)} угадал(а)!` : 'Никто не угадал.')),
        host ? button('Дальше', { className: 'main' }, () => act('letters_next')) : el('p', { className: 'note' }, 'Дальше — само через пару секунд.'));
    }
    mount('air talk', [timer(), el('span', { className: 'badge' }, `Слово ${ls.index + 1} из ${ls.total}`)], ...parts, chat.log, chat.form);
    return { scene: () => ({ view: 'talk', focus: null }), update() { chat.update(); layout(); } };
  }

  /* ---------- Кто из нас? ---------- */
  function whoScreen() {
    const w = view.who, list = el('div', { className: 'who-list', role: 'group', aria: { label: 'За кого голосуем' } }), note = el('p', { className: 'note' });
    let picked = w.myVote;
    const draw = () => {
      const cur = view.who;
      if (cur.myVote) picked = cur.myVote;
      for (const b of list.children) b.setAttribute('aria-pressed', String(b.dataset.id === picked));
      text(note, cur.myVote ? `Твой голос: ${nameOf(cur.myVote)}. Проголосовали ${cur.votedCount} из ${cur.votersTotal}.` : `Проголосовали ${cur.votedCount} из ${cur.votersTotal}.`);
    };
    list.append(...table().slice(1).map(p => button([el('span', { className: 'who-avatar' }, p.name.slice(0, 1).toUpperCase()), el('span', {}, p.name)], { className: 'who-btn', data: { id: p.id } }, async () => {
      const res = await act('who_vote', { target: p.id });
      if (res.ok) { picked = p.id; draw(); }
    })));
    mount('sheet', [timer(), el('span', { className: 'badge' }, `Вопрос ${w.index + 1} из ${w.total}`)],
      el('h2', { className: 'who-q' }, w.prompt), note, list);
    draw();
    return { scene: () => ({ view: 'talk', focus: 0 }), update: draw };
  }
  function whoRevealScreen() {
    const w = view.who, rv = w.reveal, host = view.you.isHost;
    const rows = [...view.players].sort((a, b) => (rv.counts[b.id] || 0) - (rv.counts[a.id] || 0)).map(p => {
      const voters = rv.rows.filter(x => x.targetId === p.id).map(x => x.voterId === view.you.id ? 'Ты' : player(x.voterId)?.name || 'Сосед');
      return el('li', {}, el('span', {}, p.name), el('small', {}, voters.length ? voters.join(', ') : 'никто'), el('b', {}, String(rv.counts[p.id] || 0)), el('i', {}, rv.deltas[p.id] ? `+${rv.deltas[p.id]}` : ''));
    });
    const next = host ? button('Дальше', { className: 'main' }, () => act('who_next')) : el('p', { className: 'note' }, 'Следующий вопрос начнётся сам.');
    mount('sheet', [timer(), el('span', { className: 'badge' }, `Вопрос ${w.index + 1} из ${w.total}`)],
      el('h2', { className: 'who-q' }, w.prompt),
      el('p', { className: 'hint' }, rv.top.length ? `Больше всех голосов: ${rv.top.map(nameOf).join(', ')}` : 'Никто не проголосовал.'),
      el('ul', { className: 'people score' }, rows), next);
    return { scene: () => ({ view: 'talk', focus: rv.top[0] ? seatOf(rv.top[0]) : 0 }) };
  }

  /* ---------- Блиц ---------- */
  function blitzScreen() {
    const b = view.blitz, chat = chatBox('Твой ответ…');
    mount('air talk', [timer(), el('span', { className: 'badge' }, `Вопрос ${b.index + 1} из ${b.total}`)],
      el('h2', { className: 'quiz-q' }, b.question),
      el('p', { className: 'hint' }, 'Кто первый напишет правильный ответ в чат — +2 очка.'),
      chat.log, chat.form);
    return { scene: () => ({ view: 'talk', focus: null }), update() { chat.update(); layout(); } };
  }
  function blitzRevealScreen() {
    const b = view.blitz, rv = b.reveal, host = view.you.isHost;
    const next = host ? button('Дальше', { className: 'main' }, () => act('blitz_next')) : el('p', { className: 'note' }, 'Следующий вопрос начнётся сам.');
    mount('sheet', [timer(), el('span', { className: 'badge' }, `Вопрос ${b.index + 1} из ${b.total}`)],
      el('h2', { className: 'quiz-q' }, b.question),
      el('div', { className: 'card' }, el('strong', {}, rv.answers[0]), el('p', {}, rv.winnerId ? `Быстрее всех: ${nameOf(rv.winnerId)} — +${rv.points}` : 'Никто не успел.')),
      next);
    return { scene: () => ({ view: 'lobby', focus: null }) };
  }

  /* ---------- Данетка ---------- */
  function riddleScreen() {
    const r = view.riddle, host = view.you.isHost, chat = chatBox('Спроси про «да» или «нет»…');
    const answer = host ? el('div', { className: 'peek', hidden: true }, `Ответ (только хосту): ${r.answer}`) : null;
    const read = host ? button('Читать ответ', { className: 'chip' }, () => { answer.hidden = !answer.hidden; layout(); }) : null;
    const reveal = host ? button('Показать ответ', { className: 'second' }, () => act('riddle_reveal')) : null;
    mount('air talk', [el('span', { className: 'badge' }, 'Данетка'), read],
      el('div', { className: 'card task' }, el('strong', {}, 'Ситуация'), el('p', {}, r.question)),
      el('p', { className: 'hint' }, host ? 'Ты знаешь разгадку. Отвечай в чате «да», «нет» или «неважно».' : 'Задавайте вопросы в чате — хост знает ответ и отвечает да/нет.'),
      answer, chat.log, chat.form, reveal);
    return { scene: () => ({ view: 'talk', focus: null }), update() { chat.update(); layout(); } };
  }

  /* ---------- Фанты ---------- */
  function fantaScreen() {
    const f = view.fanta, who = player(f.playerId), isYou = f.youAct, host = view.you.isHost;
    const done = button('Выполнено! +1', { className: 'main' }, () => act('fanta_done', { done: true }));
    const skip = button('Пропустить', { className: 'second' }, () => act('fanta_done', { done: false }));
    const actions = isYou ? el('div', { className: 'bar' }, skip, done)
      : host ? el('div', { className: 'bar' }, skip)
      : el('p', { className: 'note' }, `Ждём: ${who?.name || 'сосед'} выполняет фант.`);
    mount('sheet', [timer(), el('span', { className: 'badge' }, `Фант ${f.index + 1} из ${f.total}`)],
      el('div', { className: 'card task' }, el('strong', {}, isYou ? 'Твой фант!' : `Фант для: ${who?.name || 'Соседа'}`), el('p', {}, f.task)),
      actions);
    return { scene: () => ({ view: 'close', focus: seatOf(f.playerId), shades: false }) };
  }
  function fantaRevealScreen() {
    const f = view.fanta, rv = f.reveal || {}, host = view.you.isHost;
    const next = host ? button('Дальше', { className: 'main' }, () => act('fanta_next')) : el('p', { className: 'note' }, 'Следующий фант начнётся сам.');
    mount('sheet', [timer(), el('span', { className: 'badge' }, `Фант ${f.index + 1} из ${f.total}`)],
      el('div', { className: 'card task' }, el('strong', {}, rv.done ? 'Выполнено! +1' : 'Пропущено'), el('p', {}, `${nameOf(rv.playerId)}: ${rv.task}`)),
      next);
    return { scene: () => ({ view: 'close', focus: seatOf(rv.playerId), shades: !rv.done }) };
  }

  /* ---------- Итог ---------- */
  function resultScreen() {
    const host = view.you.isHost, chat = chatBox('Разобрать полёты'), battle = view.game === 'battle', r = view.result;
    const deltas = battle ? view.battle.deltas : (r?.deltas || {}), votes = battle ? view.battle.votes : r?.votes;
    let title, about, star, extra = null;
    if (battle) {
      const w = view.battle.winnerIds; star = w[0];
      title = !view.battle.verses.length ? 'Все промолчали' : !w.length ? 'Никто не голосовал' : w.length === 1 ? `${w[0] === view.you.id ? 'Ты лучше всех' : 'Лучше всех ' + nameOf(w[0])}` : 'Ничья';
      about = w.length > 1 ? `Поровну голосов: ${w.map(nameOf).join(', ')}.` : view.battle.verses.length ? 'Каждый голос даёт очко.' : 'Бывает. Попробуйте ещё раз.';
    } else if (view.game === 'crocodile') {
      const expl = nameOf(r.explainerId), guess = r.guesserId ? nameOf(r.guesserId) : null;
      star = r.guesserId || r.explainerId;
      title = `Слово «${r.word}»`;
      about = r.outcome === 'crocodile_guessed' ? `${expl} объяснял(а), ${guess} угадал(а). +2 угадавшему, +1 объяснявшему.`
        : r.outcome === 'crocodile_skip' ? `${expl} объяснял(а), слово пропущено.`
        : `Никто не угадал. ${expl} объяснял(а), время вышло.`;
    } else if (view.game === 'quiz') {
      const top = Math.max(0, ...view.players.map(p => p.score));
      const winners = view.players.filter(p => p.score === top && top > 0);
      star = winners[0]?.id;
      title = !winners.length ? 'Никто не набрал очков' : winners.length === 1 ? (winners[0].id === view.you.id ? 'Ты лучший!' : `Победитель: ${winners[0].name}`) : 'Ничья';
      about = `Викторина: ${r.questionsCount} вопросов. За верный ответ 10, быстрее всех — ещё 5.`;
    } else if (view.game === 'letters') {
      const results = r.results || [], solved = results.filter(x => x.solvedBy);
      const top = Math.max(0, ...view.players.map(p => p.score));
      const winners = view.players.filter(p => p.score === top && top > 0);
      star = winners[0]?.id;
      title = !winners.length ? 'Никто не угадал' : winners.length === 1 ? (winners[0].id === view.you.id ? 'Ты лучше всех!' : `Лучше всех ${winners[0].name}`) : 'Ничья';
      about = `Разгадано слов: ${solved.length} из ${results.length}.`;
      extra = el('div', { className: 'verses' }, results.map(x => el('div', { className: 'verse-card' },
        el('b', {}, x.word), el('span', {}, x.solvedBy ? `${nameOf(x.solvedBy)} — +2` : 'никто не угадал'))));
    } else if (view.game === 'who') {
      const top = Math.max(0, ...view.players.map(p => p.score));
      const winners = view.players.filter(p => p.score === top && top > 0);
      star = winners[0]?.id;
      title = !winners.length ? 'Никто не набрал очков' : winners.length === 1 ? (winners[0].id === view.you.id ? 'Ты звезда вечера!' : `Звезда вечера: ${winners[0].name}`) : 'Ничья';
      about = `«Кто из нас?»: ${r.promptsCount} вопросов. Каждый голос приносит тому, за кого голосовали, очко.`;
    } else if (view.game === 'blitz') {
      const results = r.results || [];
      const top = Math.max(0, ...view.players.map(p => p.score));
      const winners = view.players.filter(p => p.score === top && top > 0);
      star = winners[0]?.id;
      title = !winners.length ? 'Никто не набрал очков' : winners.length === 1 ? (winners[0].id === view.you.id ? 'Ты быстрее всех!' : `Быстрее всех: ${winners[0].name}`) : 'Ничья';
      about = `Блиц: ${results.length} вопросов. Первый верный ответ в чат — 2 очка.`;
      extra = el('div', { className: 'verses' }, results.map(x => el('div', { className: 'verse-card' },
        el('b', {}, x.q), el('span', {}, x.winnerId ? `${nameOf(x.winnerId)} — +2 (${x.answers[0]})` : `никто не ответил (${x.answers[0]})`))));
    } else if (view.game === 'riddle') {
      title = 'А вот и разгадка!'; star = null; about = r.question;
      extra = el('div', { className: 'card task' }, el('strong', {}, 'Ответ'), el('p', {}, r.answer));
    } else if (view.game === 'fanta') {
      const results = r.results || [], doneCount = results.filter(x => x.done).length;
      const top = Math.max(0, ...view.players.map(p => p.score));
      const winners = view.players.filter(p => p.score === top && top > 0);
      star = winners[0]?.id;
      title = !winners.length ? 'Никто не решился' : winners.length === 1 ? (winners[0].id === view.you.id ? 'Ты герой вечера!' : `Герой вечера: ${winners[0].name}`) : 'Ничья';
      about = `Фанты: выполнено ${doneCount} из ${results.length}. За каждый фант +1.`;
      extra = el('div', { className: 'verses' }, results.map(x => el('div', { className: 'verse-card' },
        el('b', {}, nameOf(x.playerId)), el('span', {}, `${x.task} — ${x.done ? 'выполнено (+1)' : 'пропущено'}`))));
    } else {
      star = r.spyId; const you = star === view.you.id, name = nameOf(star), caught = r.accusedId === star;
      if (view.game === 'double') { title = you ? 'Двойником был ты' : `Двойник: ${name}`; about = `У всех «${r.word}», у двойника «${r.doubleWord}». ${caught ? 'Раскрыли.' : 'Не раскрыли, два очка двойнику.'}`; }
      else { title = you ? 'Шпионом был ты' : `Шпион: ${name}`; about = `Слово «${r.word}». ${!caught ? 'Шпион ушёл.' : r.guessCorrect ? 'Поймали, но слово угадано.' : r.guessTimedOut ? 'Поймали, время вышло.' : r.guessChoice ? `Поймали. Ответ шпиона: «${r.guessChoice}».` : 'Поймали.'}`; }
    }
    const rows = [...view.players].sort((a, b) => b.score - a.score).map(p => {
      const v = votes?.find(x => x.voterId === p.id);
      const sub = votes ? (v ? `голос: ${player(v.targetId)?.name || 'ушёл'}` : 'без голоса')
        : view.game === 'quiz' ? `верно: ${(r.correctCounts || {})[p.id] || 0} из ${r.questionsCount}` : null;
      return el('li', {}, el('span', {}, p.name), sub ? el('small', {}, sub) : null, el('b', {}, String(p.score)), el('i', {}, deltas[p.id] ? `+${deltas[p.id]}` : ''));
    });
    mount('sheet', [el('span', { className: 'badge' }, `Раунд ${view.round}`)], el('h2', { className: 'big' }, title), el('p', {}, about),
      host ? el('div', { className: 'bar' }, button('В комнату', { className: 'second' }, () => act('to_lobby')), button('Ещё раунд', { className: 'main' }, () => act('next_round'))) : el('p', { className: 'note' }, 'Следующий раунд запускает хост.'),
      battle && view.battle.verses.length ? el('div', { className: 'verses' }, view.battle.verses.filter(v => view.battle.winnerIds.includes(v.playerId)).map(v => el('div', { className: 'verse-card' }, el('b', {}, player(v.playerId)?.name), v.text.map(l => el('span', { className: l.own ? 'own' : '' }, l.text))))) : null,
      extra,
      view.game !== 'riddle' ? el('ul', { className: 'people score' }, rows) : null,
      el('h2', {}, 'Чат'), chat.log, chat.form, el('div', { className: 'bar' }, button('Переодеться', { className: 'quiet' }, () => openWardrobe()), host ? null : button('Уйти', { className: 'quiet' }, async () => { const res = await act('leave'); if (res.ok) net.drop(''); })));
    return { scene: () => star && seatOf(star) >= 0 ? { view: 'close', focus: seatOf(star), shades: true } : { view: 'lobby', focus: null }, update: chat.update };
  }

  /* ---------- Главный цикл ---------- */
  const SCREENS = {
    lobby: lobbyScreen, roles: rolesScreen, discuss: discussScreen, voting: voteScreen, spy_guess: guessScreen,
    battle_write: writeScreen, battle_perform: performScreen, battle_vote: verseVoteScreen,
    crocodile: crocodileScreen, quiz: quizScreen, quiz_reveal: quizRevealScreen,
    letters: lettersScreen, letters_reveal: lettersScreen,
    who_vote: whoScreen, who_reveal: whoRevealScreen, blitz: blitzScreen, blitz_reveal: blitzRevealScreen,
    riddle: riddleScreen, fanta: fantaScreen, fanta_reveal: fantaRevealScreen, result: resultScreen,
  };
  function names() {
    const visible = !wardrobe && ['lobby', 'voting', 'roles'].includes(view?.phase), list = visible ? table() : [], sign = list.map(p => p.name).join('\n');
    $('names').hidden = !visible;
    if ($('names').dataset.sign !== sign) { $('names').dataset.sign = sign; $('names').replaceChildren(...list.map((p, i) => el('span', {}, i ? p.name : 'Ты'))); }
  }
  function render() {
    if (wardrobe) return;
    const people = table().map(p => ({ id: p.id, look: p.look }));
    const next = `${view.phase}:${view.round}:${view.battle?.index ?? ''}:${view.quiz?.index ?? ''}:${view.letters?.index ?? ''}:${view.who?.index ?? ''}:${view.blitz?.index ?? ''}:${view.fanta?.index ?? ''}:${view.you.isHost}`;
    names();
    if (next !== key) {
      screen?.leave?.(); key = next; if (document.activeElement !== document.body) document.activeElement?.blur();
      scene?.set({ picked: null, shades: false, sing: false });
      screen = SCREENS[view.phase]();
    }
    scene?.set({ people, ...screen.scene?.() });
    screen.update?.(); tick();
  }
  const net = window.createNet({
    onView(next) {
      view = next;
      // Раунд начался, пока кто-то копался в шкафу: сохраняем, что успел надеть, и возвращаем за стол.
      if (wardrobe && !['lobby', 'result'].includes(view.phase)) { store.set('podezd-look', JSON.stringify(wardrobe.look)); wardrobe.close(); return; }
      render();
      if (firstTime && view.phase === 'lobby') { firstTime = false; openWardrobe(); }
    },
    onLost(message) { screen?.leave?.(); view = null; wardrobe = null; key = ''; $('names').hidden = true; cut(() => { screen = homeScreen(); }); if (message) toast(message); },
    onLink(ok) { $('link').hidden = ok; },
  });

  sound.on = store.get('podezd-sound') === '1';
  let from = null, spun = 0;
  $('scene').onpointerdown = e => { from = e.clientX; };
  addEventListener('pointerup', () => { from = null; });
  $('scene').onpointermove = e => { if (from !== null && wardrobe) { spun += (e.clientX - from) * .012; from = e.clientX; scene?.set({ turn: spun }); } };
  $('scene').onclick = e => { if (view?.phase === 'voting') { const i = scene?.hit(e.clientX, e.clientY); if (i) screen.pick(i); } };
  if (scene) scene.onframe = () => { if (!$('names').hidden) [...$('names').children].forEach((n, i) => { const p = scene.label(i); if (p) n.style.transform = `translate(${p.x}px,${p.y}px) translate(-50%,-50%)`; }); };
  addEventListener('resize', layout); window.visualViewport?.addEventListener('resize', layout);
  new ResizeObserver(layout).observe(dock); document.fonts?.ready.then(layout);
  fetch('/api/info').then(r => r.json()).then(data => { info = data; if (view) screen?.update?.(); }).catch(() => { /* без QR тоже можно войти по коду */ });
  net.restore().then(ok => { if (!ok && !view) screen = homeScreen(); });
})();
