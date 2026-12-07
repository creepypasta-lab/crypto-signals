const COINS = 'BTC ETH SOL BNB XRP DOGE ADA TRX AVAX LINK TON DOT LTC BCH NEAR UNI APT ARB OP SUI SHIB PEPE FLOKI BONK WIF GALA VET HBAR ALGO SEI'.split(' ');
const API = 'https://data-api.binance.vision/api/v3/';
const $ = id => document.getElementById(id);
const tg = window.Telegram?.WebApp; tg?.ready(); tg?.expand();

let tf = '5m', filter = 'all', open = null, data = {}, busy = false;
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
let demo = load('demo', { balance: 1000, bets: [] });

let cfg = load('cfg', { places: [{ name: 'Площадка 1', pay: 80 }, { name: 'Площадка 2', pay: 70 }, { name: 'Площадка 3', pay: 90 }], active: 0, stake: 10 });
const place = () => cfg.places[cfg.active] || cfg.places[0];
const esc = t => t.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const money = x => +x.toFixed(2);

function applyCfg() {
  setPayout(place().pay); save('cfg', cfg);
  $('platform').innerHTML = cfg.places.map((p, i) => `<option value="${i}" ${i === cfg.active ? 'selected' : ''}>${esc(p.name)} · ${p.pay}%</option>`).join('');
  $('stake').value = cfg.stake;
}

function renderPlaces() {
  $('list').innerHTML = cfg.places.map((p, i) => `<div class="row edit" data-i="${i}"><input class="pn" value="${esc(p.name)}" maxlength="24"><input class="pp" type="number" inputmode="numeric" min="1" max="500" value="${p.pay}"><span>%</span><button class="del">✕</button></div>`).join('') +
    `<button id="add" class="row">+ Добавить площадку</button><p class="warn" id="need">Впиши выплату, которую показывает площадка. Сейчас нужно угадывать больше ${BREAKEVEN.toFixed(1)}%.</p>`;
}

const fmt = x => x >= 1 ? x.toLocaleString('en-US', { maximumFractionDigits: 2 }) : x.toPrecision(4);

async function candles(coin, interval) {
  const r = await fetch(`${API}klines?symbol=${coin}USDT&interval=${interval}&limit=1000`);
  if (!r.ok) throw new Error(r.status);
  return (await r.json()).map(a => ({ t: a[0], o: +a[1], h: +a[2], l: +a[3], c: +a[4], v: +a[5], end: a[6] }));
}

async function refresh() {
  if (busy) return; busy = true;
  const interval = tf; let ok = 0;
  for (let i = 0; i < COINS.length && interval === tf; i += 5) {
    await Promise.all(COINS.slice(i, i + 5).map(async coin => {
      try {
        const all = await candles(coin, interval);
        const closed = all.filter(x => x.end < Date.now());
        const p = prepare(closed);
        if (interval !== tf) return;
        data[coin] = { p, price: all.at(-1).c, s: signalAt(p, closed.length - 1), bt: backtest(p) };
        ok++;
      } catch (e) { console.warn(coin, e); }
    }));
    render();
  }
  if (!$('sheet').hidden) sheet(open);
  busy = false;
  if (interval !== tf) return refresh();
  $('status').textContent = ok ? `обновлено ${new Date().toLocaleTimeString('ru')} · ${ok} монет` : 'нет связи с Binance';
}

const tag = d => `<span class="tag ${d > 0 ? 'u' : d < 0 ? 'd' : ''}">${d > 0 ? '▲ ВВЕРХ' : d < 0 ? '▼ ВНИЗ' : 'ЖДАТЬ'}</span>`;

function render() {
  if (filter === 'places') { if (!$('list').contains(document.activeElement)) renderPlaces(); return; }
  if (filter === 'demo') {
    const done = demo.bets.filter(b => b.result != null), wins = done.filter(b => b.result > 0).length;
    $('list').innerHTML = `<div class="row"><div class="n"><b>Баланс: $${money(demo.balance)}</b><small>ставок ${done.length}, выиграно ${done.length ? (100 * wins / done.length).toFixed(0) : 0}% · на ${esc(place().name)} нужно больше ${BREAKEVEN.toFixed(1)}%</small></div></div>` +
      demo.bets.slice(-20).reverse().map(b => `<div class="row"><div class="n"><b>${b.coin} ${b.dir > 0 ? '▲' : '▼'}</b><small>$${b.stake ?? 10} · ${b.pay ?? 80}% · ${esc(b.place ?? '')} · вход ${fmt(b.price)}</small></div><span class="tag ${b.result > 0 ? 'u' : b.result < 0 ? 'd' : ''}">${b.result == null ? 'идёт' : (b.result > 0 ? '+' : '') + b.result + '$'}</span></div>`).join('');
    return;
  }
  $('list').innerHTML = COINS.filter(c => data[c] && c.includes($('search').value.trim().toUpperCase()) && (filter === 'all' || data[c].s.dir))
    .sort((a, b) => Math.abs(data[b].s.score) - Math.abs(data[a].s.score))
    .map(c => { const d = data[c]; return `<div class="row" data-c="${c}"><div class="ico">${c[0]}</div><div class="n"><b>${c}</b><small>на истории ${d.bt.rate.toFixed(0)}%</small></div><div class="price">$${fmt(d.price)}</div>${tag(d.s.dir)}</div>`; })
    .join('') || '<p class="warn">Пока пусто</p>';
}

function stats(p) {
  const r = { 1: [0, 0], '-1': [0, 0] }, last = [];
  for (let i = 50; i < p.k.length - 1; i++) {
    const { dir } = signalAt(p, i);
    if (!dir) continue;
    const win = (p.c[i + 1] - p.c[i]) * dir > 0;
    r[dir][0] += win; r[dir][1]++; last.push(win);
  }
  return { r, last: last.slice(-10) };
}

function sheet(coin) {
  const d = data[coin]; if (!d) return;
  open = coin; $('sheet').hidden = false;
  document.querySelector('.bet .up').textContent = `▲ Демо вверх $${cfg.stake}`;
  document.querySelector('.bet .down').textContent = `▼ Демо вниз $${cfg.stake}`; $('sName').textContent = `${coin} · $${fmt(d.price)}`;
  const { p, s } = d, n = p.k.length - 1, mins = parseInt(tf), st = stats(p);
  const side = s.dir || Math.sign(s.score);
  const [w, t] = side ? st.r[side] : [0, 0], rate = t ? 100 * w / t : 0;
  const ok = s.dir && t >= 30 && rate > BREAKEVEN;
  const word = side > 0 ? 'ВВЕРХ ▲' : 'ВНИЗ ▼';
  const title = ok ? word : 'НЕ СТАВИТЬ';
  const reason = ok ? `Сигнал на ${mins} минут. На истории такие срабатывали в ${rate.toFixed(0)}% случаев.`
    : !side ? 'Индикаторы спорят друг с другом.'
    : !s.dir ? `Есть слабый уклон ${word}, но этого мало.`
    : `Индикаторы показывают ${word}, но на истории это сработало только в ${rate.toFixed(0)}% из ${t} случаев (нужно ${BREAKEVEN.toFixed(1)}%${t < 30 ? ' и хотя бы 30 примеров' : ''}).`;
  const change = m => { const x = (d.price / p.c[Math.max(0, n - m / mins)] - 1) * 100; return `<b class="${x >= 0 ? 'g' : 'r'}">${x >= 0 ? '+' : ''}${x.toFixed(2)}%</b>`; };
  const avg = p.k.slice(-21, -1).reduce((a, x) => a + x.v, 0) / 20;
  const cell = (name, val) => `<div><small>${name}</small>${val}</div>`;
  const pct = ([a, b]) => `<b>${b ? (100 * a / b).toFixed(0) + '%' : '—'}</b><small>из ${b}</small>`;
  $('sInfo').innerHTML = `<div class="rec ${ok ? (side > 0 ? 'u' : 'd') : ''}"><b>${title}</b><span>${reason}</span></div>
  <div class="grid">${cell(`за ${mins} мин`, change(mins))}${cell('за 1 час', change(60))}${cell('за 24 часа', change(1440))}
  ${cell('RSI', `<b>${p.rsi[n].toFixed(0)}</b>`)}${cell('объём к среднему', `<b>${avg ? (p.k[n].v / avg).toFixed(1) : '—'}×</b>`)}${cell('тренд', `<b>${p.fast[n] > p.slow[n] ? 'вверх' : 'вниз'}</b>`)}
  ${cell('сигналы вверх', pct(st.r[1]))}${cell('сигналы вниз', pct(st.r[-1]))}${cell('всего', `<b>${d.bt.rate.toFixed(0)}%</b><small>из ${d.bt.total}</small>`)}</div>
  <p>Последние сигналы: ${st.last.map(x => `<i class="dot ${x ? 'g' : 'r'}"></i>`).join('') || 'нет'}</p>
  <p>${s.why.join('<br>')}</p>
  <p><small>Это расчёт по прошлым свечам, а не гарантия.</small></p>`;
  draw(p.k.slice(-50));
}

function draw(k) {
  const cv = $('chart'), w = cv.width = cv.clientWidth * 2, h = cv.height = 440, g = cv.getContext('2d');
  const min = Math.min(...k.map(x => x.l)), max = Math.max(...k.map(x => x.h)), y = v => h - 8 - (v - min) / (max - min || 1) * (h - 16), s = w / k.length;
  k.forEach((x, i) => {
    g.fillStyle = x.c >= x.o ? '#3ddc84' : '#ff5a5f';
    g.fillRect(i * s + s / 2 - 1, y(x.h), 2, y(x.l) - y(x.h));
    g.fillRect(i * s + s * .15, y(Math.max(x.o, x.c)), s * .7, Math.max(2, Math.abs(y(x.o) - y(x.c))));
  });
}

// Демо-ставка $10: вход по текущей цене, выход через 5 или 15 минут.
async function priceNow(coin) { return +(await (await fetch(`${API}ticker/price?symbol=${coin}USDT`)).json()).price; }

async function bet(dir) {
  const coin = open, mins = parseInt(tf), stake = cfg.stake, { pay, name } = place();
  if (demo.balance < stake) { $('sheet').hidden = true; $('status').textContent = 'не хватает денег на демо-счёте'; return; }
  try {
    const price = await priceNow(coin);
    demo.balance -= stake;
    demo.bets.push({ coin, dir, price, stake, pay, place: name, until: Date.now() + mins * 60000 });
    save('demo', demo); $('sheet').hidden = true;
    $('status').textContent = `демо-ставка на ${coin} принята`;
  } catch { $('status').textContent = 'не получилось, нет связи'; }
}

async function settle() {
  for (const b of demo.bets.filter(b => b.result == null && Date.now() >= b.until)) {
    try {
      // цена на момент окончания, даже если приложение было закрыто
      const r = await (await fetch(`${API}aggTrades?symbol=${b.coin}USDT&startTime=${b.until}&limit=1`)).json();
      if (!r.length || b.result != null) continue;
      const win = (+r[0].p - b.price) * b.dir > 0;
      const stake = b.stake ?? 10, profit = money(stake * (b.pay ?? 80) / 100);
      b.result = win ? profit : -stake;
      if (win) demo.balance += stake + profit;
      save('demo', demo); if (filter === 'demo') render();
    } catch {}
  }
}

for (const id of ['tf', 'filter']) $(id).onclick = e => {
  const v = e.target.dataset.v; if (!v) return;
  [...$(id).children].forEach(b => b.classList.toggle('on', b === e.target));
  if (id === 'tf') { tf = v; data = {}; render(); refresh(); } else { filter = v; render(); }
};
$('search').oninput = render;
$('list').onclick = e => { const r = e.target.closest('[data-c]'); if (r) sheet(r.dataset.c); };
$('close').onclick = () => $('sheet').hidden = true;
document.querySelector('.bet').onclick = e => { if (e.target.dataset.d) bet(+e.target.dataset.d); };

$('platform').onchange = e => { cfg.active = +e.target.value; applyCfg(); render(); };
$('stake').onchange = e => { const v = money(+e.target.value); if (v >= 1) cfg.stake = v; applyCfg(); };
$('list').onchange = e => {
  const row = e.target.closest('[data-i]'); if (!row) return;
  const p = cfg.places[+row.dataset.i];
  if (e.target.className === 'pn') p.name = e.target.value.trim() || p.name;
  else { const v = +e.target.value; if (v >= 1 && v <= 500) p.pay = v; else e.target.value = p.pay; }
  applyCfg();
  $('need').textContent = `Впиши выплату, которую показывает площадка. Сейчас нужно угадывать больше ${BREAKEVEN.toFixed(1)}%.`;
};
$('list').addEventListener('click', e => {
  if (e.target.id === 'add') cfg.places.push({ name: `Площадка ${cfg.places.length + 1}`, pay: 80 });
  else if (e.target.classList.contains('del') && cfg.places.length > 1) {
    const i = +e.target.closest('[data-i]').dataset.i;
    cfg.places.splice(i, 1);
    if (cfg.active > i || cfg.active >= cfg.places.length) cfg.active--;
  } else return;
  applyCfg(); renderPlaces();
});

applyCfg(); refresh(); settle();
setInterval(refresh, 30000); setInterval(settle, 5000);
