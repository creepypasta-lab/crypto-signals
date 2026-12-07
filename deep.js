// Подробный разбор монеты: таймфреймы, биткоин, уровни, стакан.

// +1 тренд вверх, -1 вниз — по последней свече, закрытой не позже момента end
function trendAt(h, end) {
  let lo = 0, hi = h.k.length - 1, i = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (h.k[m].end <= end) { i = m; lo = m + 1; } else hi = m - 1; }
  return i < 21 ? 0 : h.fast[i] > h.slow[i] ? 1 : -1;
}

function btcMove(btc, end) {
  let lo = 0, hi = btc.length - 1, i = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (btc[m].end <= end) { i = m; lo = m + 1; } else hi = m - 1; }
  return i < 3 ? 0 : (btc[i].c / btc[i - 3].c - 1) * 100;
}

function history(p) {
  const raw = { 1: [0, 0], '-1': [0, 0] }, last = [];
  for (let i = 50; i < p.k.length - 1; i++) {
    const { dir } = signalAt(p, i);
    if (!dir) continue;
    const win = (p.c[i + 1] - p.c[i]) * dir > 0;
    raw[dir][0] += win; raw[dir][1]++; last.push(win);
  }
  return { raw, last: last.slice(-10) };
}

// Разбор в формате: вердикт, уверенность, за, против, резюме.
// Уверенность — не догадка, а доля угаданных таких же сигналов на истории этой монеты.
function verdict({ p, s, st, lv, h1, h4, buyers, price }) {
  const n = p.k.length - 1, now = Date.now();
  // без сигнала разбираем сторону, куда смотрит локальный тренд
  const side = s.dir || (p.fast[n] > p.slow[n] ? 1 : -1), name = side > 0 ? 'роста' : 'падения';
  const [w, t] = s.dir ? st.raw[side] : [0, 0], conf = t >= 30 ? Math.round(100 * w / t) : null;
  const need = Math.max(60, BREAKEVEN);
  const ok = s.dir && conf !== null && conf >= need;
  const pros = [], cons = [];
  const put = (good, yes, no) => good ? pros.push(yes) : cons.push(no);
  if (s.dir) pros.push(`перегиб цены и RSI ${p.rsi[n].toFixed(0)}: возможен откат`);
  else cons.push('сигнала на перегиб цены сейчас нет');
  for (const [label, h] of [['1ч', h1], ['4ч', h4]]) {
    const tr = trendAt(h, now);
    if (tr) put(tr === side, `тренд ${label} в сторону ${name}`, `тренд ${label} против ${name}`);
  }
  const level = side > 0 ? lv.support : lv.resist, wall = side > 0 ? lv.resist : lv.support;
  if (level && Math.abs(price / level - 1) < .002) pros.push(`цена у уровня ${side > 0 ? 'поддержки' : 'сопротивления'} ${fmt(level)}`);
  if (wall && Math.abs(price / wall - 1) < .002) cons.push(`рядом мешающий уровень ${fmt(wall)}`);
  if (buyers != null && Math.abs(buyers - 50) > 5) put((buyers > 50 ? 1 : -1) === side, `стакан за (покупок ${buyers.toFixed(0)}%)`, `стакан против (покупок ${buyers.toFixed(0)}%)`);
  const avg = p.k.slice(-21, -1).reduce((a, x) => a + x.v, 0) / 20;
  if (p.k[n].v < avg * .7) cons.push('слабый объём');
  if (!cons.length) cons.push('на коротком сроке много случайного шума');
  const summary = ok ? `Ожидается откат в сторону ${name}, такие случаи раньше срабатывали чаще порога.`
    : !s.dir ? 'Входить не на что: ждём резкого отклонения цены.'
    : conf === null ? `Сигнал есть, но похожих случаев всего ${t}, судить рано.`
    : `Сигнал есть, но уверенность ${conf}% ниже порога ${need.toFixed(0)}%.`;
  const list = a => a.slice(0, 3).map(x => `<li>${x}</li>`).join('') || '<li>нет</li>';
  return `<div class="rec ${ok ? (side > 0 ? 'u' : 'd') : ''}"><b>${ok ? (side > 0 ? 'ВВЕРХ ▲' : 'ВНИЗ ▼') : 'ПРОПУСК'}</b><span>Уверенность: ${conf === null ? 'нет оценки' : conf + '%'}</span></div>
  <h3>Факторы в пользу ${name}</h3><ul>${list(pros)}</ul><h3>Факторы риска (против)</h3><ul>${list(cons)}</ul><p>${summary}</p>`;
}

// ближайшие уровни: локальные минимумы и максимумы за последние 200 свечей
function levels(k, price) {
  const a = k.slice(-200), lows = [], highs = [];
  for (let i = 5; i < a.length - 5; i++) {
    const w = a.slice(i - 5, i + 6);
    for (const v of [a[i].l === Math.min(...w.map(x => x.l)) ? a[i].l : null, a[i].h === Math.max(...w.map(x => x.h)) ? a[i].h : null]) {
      if (v === null) continue;
      if (v < price) lows.push(v); else if (v > price) highs.push(v);
    }
  }
  return { support: lows.length ? Math.max(...lows) : null, resist: highs.length ? Math.min(...highs) : null };
}

const memo = {};
function cached(key, ttl, make) {
  const m = memo[key];
  if (m && Date.now() - m.t < ttl) return m.v;
  const v = make(); memo[key] = { t: Date.now(), v };
  v.catch(() => delete memo[key]);
  return v;
}

// 3 страницы по 1000 закрытых свечей
const long = (coin, interval) => cached('L' + coin + interval, 25000, async () => {
  let all = [], end = '';
  for (let n = 0; n < 3; n++) {
    const part = await candles(coin, interval, end);
    if (!part.length) break;
    all = part.concat(all); end = part[0].t - 1;
    if (part.length < 1000) break;
  }
  return all.filter(x => x.end < Date.now());
});
const higher = (coin, interval) => cached('H' + coin + interval, 60000, async () => prepare((await candles(coin, interval)).filter(x => x.end < Date.now())));

async function book(coin) {
  const d = await (await fetch(`${API}depth?symbol=${coin}USDT&limit=100`)).json();
  const sum = a => a.reduce((s, [p, q]) => s + p * q, 0), b = sum(d.bids), s = sum(d.asks);
  return 100 * b / (b + s);
}

let shown = '';
async function sheet(coin) {
  const d = data[coin]; if (!d) return;
  const interval = tf, key = coin + interval;
  open = coin; $('sheet').hidden = false; $('sName').textContent = `${coin} · $${fmt(d.price)}`;
  document.querySelector('.bet .up').textContent = `▲ Демо вверх $${cfg.stake}`;
  document.querySelector('.bet .down').textContent = `▼ Демо вниз $${cfg.stake}`;
  if (shown !== key) { shown = key; $('sInfo').innerHTML = '<p>Анализирую…</p>'; draw(d.p.k.slice(-60)); }
  let k, btc, h1, h4, m5, m15, buyers, check;
  try {
    [k, btc, h1, h4, m5, m15, buyers, check] = await Promise.all([long(coin, interval), long('BTC', interval),
      higher(coin, '1h'), higher(coin, '4h'), higher(coin, '5m'), higher(coin, '15m'), book(coin).catch(() => null), crossCheck(coin, d.price)]);
  } catch { if (open === coin && tf === interval) { shown = ''; $('sInfo').innerHTML = '<p>Не получилось загрузить данные. Открой монету ещё раз.</p>'; } return; }
  if (open !== coin || tf !== interval) return;

  const p = prepare(k), n = k.length - 1, mins = parseInt(interval), now = Date.now();
  const s = signalAt(p, n), st = history(p), lv = levels(k, d.price);
  const v = verdict({ p, s, st, lv, h1, h4, buyers, price: d.price });

  const cell = (name, val) => `<div><small>${name}</small>${val}</div>`;
  const arrow = x => x > 0 ? '<b class="g">▲</b>' : x < 0 ? '<b class="r">▼</b>' : '<b>—</b>';
  const change = m => { const x = (d.price / k[Math.max(0, n - m / mins)].c - 1) * 100; return `<b class="${x >= 0 ? 'g' : 'r'}">${x >= 0 ? '+' : ''}${x.toFixed(2)}%</b>`; };
  const pct = ([a, b]) => b ? `${(100 * a / b).toFixed(0)}% из ${b}` : '—';
  const avg = k.slice(-21, -1).reduce((a, x) => a + x.v, 0) / 20, move = btcMove(btc, now);

  $('sInfo').innerHTML = `${v}
  <p><small>${check}</small></p>
  <h3>Тренд по таймфреймам</h3><div class="grid four">${[['5м', m5], ['15м', m15], ['1ч', h1], ['4ч', h4]].map(([name, h]) => cell(name, arrow(trendAt(h, now)))).join('')}</div>
  <h3>Рынок сейчас</h3><div class="grid">${cell(`за ${mins} мин`, change(mins))}${cell('за 1 час', change(60))}${cell('за 24 часа', change(1440))}
  ${cell('RSI', `<b>${p.rsi[n].toFixed(0)}</b>`)}${cell('объём к среднему', `<b>${avg ? (k[n].v / avg).toFixed(1) : '—'}×</b>`)}${cell('биткоин, 3 свечи', `<b class="${move >= 0 ? 'g' : 'r'}">${move.toFixed(2)}%</b>`)}
  ${cell('поддержка', `<b>${lv.support ? fmt(lv.support) : '—'}</b>`)}${cell('сопротивление', `<b>${lv.resist ? fmt(lv.resist) : '—'}</b>`)}${cell('в стакане покупок', `<b>${buyers == null ? '—' : buyers.toFixed(0) + '%'}</b>`)}</div>
  <h3>Проверка на истории</h3><table><tr><th></th><th>угадано</th></tr>
  <tr><td>вверх</td><td>${pct(st.raw[1])}</td></tr><tr><td>вниз</td><td>${pct(st.raw[-1])}</td></tr></table>
  <p>Последние сигналы: ${st.last.map(x => `<i class="dot ${x ? 'g' : 'r'}"></i>`).join('') || 'нет'}</p>
  <p>${s.why.join('<br>')}</p>
  ${extraHTML(p)}
  <p><small>Стакан меняется каждую секунду и на истории не проверен. Всё это расчёт по прошлому, а не гарантия.</small></p>`;
  draw(k.slice(-60), lv);
}

function draw(k, lv = {}) {
  const cv = $('chart'), w = cv.width = cv.clientWidth * 2, h = cv.height = 440, g = cv.getContext('2d');
  const extra = [lv.support, lv.resist].filter(Boolean);
  const min = Math.min(...k.map(x => x.l), ...extra), max = Math.max(...k.map(x => x.h), ...extra), y = v => h - 24 - (v - min) / (max - min || 1) * (h - 48), s = w / k.length;
  k.forEach((x, i) => {
    g.fillStyle = x.c >= x.o ? '#3ddc84' : '#ff5a5f';
    g.fillRect(i * s + s / 2 - 1, y(x.h), 2, y(x.l) - y(x.h));
    g.fillRect(i * s + s * .15, y(Math.max(x.o, x.c)), s * .7, Math.max(2, Math.abs(y(x.o) - y(x.c))));
  });
  g.font = '20px system-ui'; g.setLineDash([10, 8]); g.lineWidth = 2;
  for (const [v, color, name, dy] of [[lv.support, '#3ddc84', 'поддержка', 20], [lv.resist, '#ffb454', 'сопротивление', -6]]) {
    if (!v) continue;
    g.strokeStyle = g.fillStyle = color;
    g.beginPath(); g.moveTo(0, y(v)); g.lineTo(w, y(v)); g.stroke(); g.fillText(name, 6, y(v) + dy);
  }
}
if (typeof module !== 'undefined') module.exports = { trendAt, btcMove, history, levels };
