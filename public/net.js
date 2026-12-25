// Связь с сервером: действия через fetch, обновления через SSE, запасной опрос для туннелей.
window.createNet = ({ onView, onLost, onLink }) => {
  const KEY = 'spy-night-session-v2';
  let session = null, stream = null, poll = null, watchdog = null, busy = false, newest = 0;
  const net = { offset: 0 };

  const remember = s => { try { s ? localStorage.setItem(KEY, JSON.stringify(s)) : localStorage.removeItem(KEY); } catch { /* приватный режим */ } };
  const query = s => `room=${encodeURIComponent(s.room)}&player=${encodeURIComponent(s.player)}`;

  async function post(payload) {
    try {
      const res = await fetch('/api/action', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload), cache: 'no-store' });
      const data = await res.json();
      return data && typeof data === 'object' ? data : { ok: false, error: 'Сервер ответил непонятно.' };
    } catch {
      return { ok: false, error: 'Нет связи с сервером. Проверь Wi-Fi.' };
    }
  }
  function accept(view) {
    if (!session || !view || view.type !== 'state' || view.serverNow < newest) return;
    newest = view.serverNow;
    net.offset = view.serverNow - Date.now();
    onLink(true);
    onView(view);
  }
  function drop(message) {
    clearInterval(poll); clearTimeout(watchdog); poll = null;
    if (stream) { stream.onmessage = stream.onerror = null; stream.close(); stream = null; }
    session = null; newest = 0; remember(null); onLink(true); onLost(message);
  }
  async function pull() {
    const current = session;
    if (!current || busy) return;
    busy = true;
    try {
      const data = await (await fetch(`/api/state?${query(current)}`, { cache: 'no-store' })).json();
      if (session !== current) return;
      if (data.ok) accept(data.view); else drop(data.error || 'Комната не найдена.');
    } catch { if (session === current) onLink(false); } finally { busy = false; }
  }
  const startPoll = () => { if (!poll) { poll = setInterval(() => { if (!document.hidden) pull(); }, 600); pull(); } };
  function listen() {
    let got = false;
    const current = session, es = stream = new EventSource(`/api/events?${query(current)}`);
    es.onmessage = event => {
      let msg; try { msg = JSON.parse(event.data); } catch { return; }
      if (msg.type === 'state') { got = true; accept(msg); }
      else if (msg.type === 'error') drop(msg.error || 'Комната не найдена.');
      else if (msg.type === 'kicked') drop('Хост попросил тебя выйти.');
      else if (msg.type === 'closed') drop('Хост закрыл комнату.');
    };
    es.onerror = () => { if (!poll) onLink(false); };
    // Через HTTPS-туннель поток событий может застревать, поэтому сразу опрашиваем сервер.
    if (location.protocol === 'https:') startPoll(); else watchdog = setTimeout(() => { if (!got && session === current) startPoll(); }, 1500);
  }
  Object.assign(net, {
    async enter(payload) {
      const res = await post(payload);
      if (res.ok) { session = { room: res.room, player: res.player }; remember(session); listen(); }
      return res;
    },
    async restore() {
      try { session = JSON.parse(localStorage.getItem(KEY)); } catch { session = null; }
      if (!session?.room || !session.player) { session = null; return false; }
      const current = session;
      await pull();
      if (session !== current) return false;
      listen();
      return true;
    },
    async act(action, data = {}) {
      if (!session) return { ok: false, error: 'Ты уже не в комнате.' };
      const res = await post({ ...data, action, ...session });
      if (res.ok && poll) pull();
      return res;
    },
    drop,
  });
  addEventListener('online', pull);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) pull(); });
  return net;
};
