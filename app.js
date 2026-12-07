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

async function candles(coin, interval, endTime = '') {
  const r = await fetch(`${API}klines?symbol=${coin}USDT&interval=${interval}&limit=1000${endTime ? '&endTime=' + endTime : ''}`);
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
