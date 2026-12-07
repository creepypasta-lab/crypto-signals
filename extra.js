// Дополнительный анализ: популярные стратегии и свечные паттерны, у каждой своя проверка на истории.
function buildRules(p) {
  const { k, c, fast, slow, hist, rsi: r } = p;
  const mean = (i, n) => { let s = 0; for (let j = i - n + 1; j <= i; j++) s += c[j]; return s / n; };
  const dev = (i, m) => { let s = 0; for (let j = i - 19; j <= i; j++) s += (c[j] - m) ** 2; return Math.sqrt(s / 20); };
  const range = (from, to) => { const a = k.slice(from, to + 1); return [Math.min(...a.map(x => x.l)), Math.max(...a.map(x => x.h))]; };
  const stoch = i => { const [l, h] = range(i - 13, i); return h > l ? 100 * (c[i] - l) / (h - l) : 50; };
  const body = x => x.c - x.o, size = x => Math.abs(body(x)), low = x => Math.min(x.o, x.c) - x.l, high = x => x.h - Math.max(x.o, x.c);
  const down = i => c[i - 1] < c[i - 5], up = i => c[i - 1] > c[i - 5];
  const strategies = {
    'Тренд EMA 9/21': i => fast[i] > slow[i] ? 1 : -1,
    'Пересечение EMA': i => fast[i] > slow[i] && fast[i - 1] <= slow[i - 1] ? 1 : fast[i] < slow[i] && fast[i - 1] >= slow[i - 1] ? -1 : 0,
    'Пересечение MACD': i => hist[i] > 0 && hist[i - 1] <= 0 ? 1 : hist[i] < 0 && hist[i - 1] >= 0 ? -1 : 0,
    'RSI 30/70': i => r[i] < 30 ? 1 : r[i] > 70 ? -1 : 0,
    'Отскок от Боллинджера': i => { const m = mean(i, 20), d = 2 * dev(i, m); return c[i] < m - d ? 1 : c[i] > m + d ? -1 : 0; },
    'Пробой Боллинджера': i => { const m = mean(i, 20), d = 2 * dev(i, m); return c[i] > m + d ? 1 : c[i] < m - d ? -1 : 0; },
    'Стохастик 20/80': i => { const s = stoch(i); return s < 20 ? 1 : s > 80 ? -1 : 0; },
    'Пробой максимума/минимума': i => { const [l, h] = range(i - 20, i - 1); return c[i] > h ? 1 : c[i] < l ? -1 : 0; },
  };
  const patterns = {
    'Поглощение': i => { const a = k[i - 1], b = k[i]; return body(b) > 0 && body(a) < 0 && b.c > a.o && b.o <= a.c ? 1 : body(b) < 0 && body(a) > 0 && b.c < a.o && b.o >= a.c ? -1 : 0; },
    'Молот': i => { const x = k[i]; return down(i) && size(x) && low(x) > 2 * size(x) && high(x) < size(x) ? 1 : 0; },
    'Падающая звезда': i => { const x = k[i]; return up(i) && size(x) && high(x) > 2 * size(x) && low(x) < size(x) ? -1 : 0; },
    'Утренняя / вечерняя звезда': i => { const a = k[i - 2], b = k[i - 1], x = k[i], mid = (a.o + a.c) / 2; if (size(b) > size(a) / 3) return 0; return body(a) < 0 && body(x) > 0 && x.c > mid ? 1 : body(a) > 0 && body(x) < 0 && x.c < mid ? -1 : 0; },
    'Три солдата / вороны': i => { const a = [k[i - 2], k[i - 1], k[i]]; return a.every(x => body(x) > 0) && c[i] > c[i - 1] && c[i - 1] > c[i - 2] ? 1 : a.every(x => body(x) < 0) && c[i] < c[i - 1] && c[i - 1] < c[i - 2] ? -1 : 0; },
    'Доджи после движения': i => { const x = k[i]; return size(x) < (x.h - x.l) * .1 ? (up(i) ? -1 : down(i) ? 1 : 0) : 0; },
  };
  return { strategies, patterns };
}

function analyse(p) {
  const { strategies, patterns } = buildRules(p), all = { ...strategies, ...patterns }, n = p.k.length - 1;
  const stat = {}; for (const name in all) stat[name] = [0, 0];
  const vote = [0, 0];
  for (let i = 50; i < n; i++) {
    const move = Math.sign(p.c[i + 1] - p.c[i]); let sum = 0;
    for (const name in all) { const d = all[name](i); if (!d) continue; sum += d; stat[name][1]++; if (d === move) stat[name][0]++; }
    if (Math.abs(sum) >= 2) { vote[1]++; if (Math.sign(sum) === move) vote[0]++; }
  }
  const now = Object.keys(all).map(name => ({ name, dir: all[name](n), stat: stat[name], pattern: name in patterns }));
  return { now, vote, sum: now.reduce((s, x) => s + x.dir, 0) };
}

function extraHTML(p) {
  const a = analyse(p), ups = a.now.filter(x => x.dir > 0).length, downs = a.now.filter(x => x.dir < 0).length;
  const dir = Math.abs(a.sum) >= 2 ? Math.sign(a.sum) : 0, [w, t] = a.vote;
  const pct = ([x, y]) => y >= 30 ? `${(100 * x / y).toFixed(0)}%` : 'мало данных';
  const mark = d => d > 0 ? '<b class="g">▲</b>' : d < 0 ? '<b class="r">▼</b>' : '—';
  const rows = list => list.map(x => `<tr><td class="l">${x.name}</td><td>${mark(x.dir)}</td><td>${pct(x.stat)}</td></tr>`).join('');
  const head = title => `<table><tr><th class="l">${title}</th><th>сейчас</th><th>на истории</th></tr>`;
  return `<h3>Дополнительный анализ: стратегии и паттерны</h3>
  <div class="rec small ${dir > 0 ? 'u' : dir < 0 ? 'd' : ''}"><b>${dir > 0 ? 'уклон ВВЕРХ ▲' : dir < 0 ? 'уклон ВНИЗ ▼' : 'нет перевеса'}</b><span>за рост ${ups}, за падение ${downs}. Такой перевес на истории угадывал: ${pct(a.vote)}${t >= 30 ? ' из ' + t : ''} (нужно ${BREAKEVEN.toFixed(1)}%).${dir && t >= 30 && 100 * w / t <= BREAKEVEN ? ' Ставить по нему не стоит.' : ''}</span></div>
  ${head('стратегия')}${rows(a.now.filter(x => !x.pattern))}</table>
  ${head('свечной паттерн')}${rows(a.now.filter(x => x.pattern))}</table>`;
}

// Сверка с другой биржей (Coinbase, цена в USD, у Binance в USDT)
async function crossCheck(coin, price) {
  try {
    const r = await fetch(`https://api.exchange.coinbase.com/products/${coin}-USD/ticker`);
    const other = +(await r.json()).price;
    if (!r.ok || !other) throw 0;
    const diff = (price / other - 1) * 100;
    return `Coinbase: $${fmt(other)}, расхождение с Binance ${diff.toFixed(2)}% ${Math.abs(diff) < 0.5 ? '✅' : '⚠️'}`;
  } catch { return 'Сверить с Coinbase не получилось (монеты там может не быть).'; }
}
if (typeof module !== 'undefined') module.exports = { analyse };
