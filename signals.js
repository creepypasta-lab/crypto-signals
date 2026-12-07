// Свечи: {t, o, h, l, c, v}. Все расчёты — только по закрытым свечам.
let PAYOUT = 0.8, BREAKEVEN = 100 / 1.8; // меняются при выборе площадки
function setPayout(percent) { PAYOUT = percent / 100; BREAKEVEN = 100 / (1 + PAYOUT); }

function ema(a, n) { const k = 2 / (n + 1); let p = a[0]; return a.map(x => p = x * k + p * (1 - k)); }

function rsi(c, n = 14) {
  let g = 0, l = 0;
  return c.map((x, i) => {
    if (!i) return 50;
    const d = x - c[i - 1];
    g = (g * (n - 1) + Math.max(d, 0)) / n;
    l = (l * (n - 1) + Math.max(-d, 0)) / n;
    return g + l ? 100 * g / (g + l) : 50;
  });
}

function prepare(k) {
  const c = k.map(x => x.c), fast = ema(c, 9), slow = ema(c, 21);
  const e12 = ema(c, 12), e26 = ema(c, 26), macd = e12.map((x, i) => x - e26[i]);
  const sig = ema(macd, 9);
  return { k, c, fast, slow, hist: macd.map((x, i) => x - sig[i]), rsi: rsi(c) };
}
// dir: 1 вверх, -1 вниз, 0 не лезть
function signalAt(p, i) {
  const { k, fast, slow, hist, rsi: r } = p, x = k[i], prev = k[i - 1];
  let score = 0; const why = [];
  const add = (s, t) => { score += s; why.push((s > 0 ? '▲ ' : '▼ ') + t); };
  add(fast[i] > slow[i] ? 1 : -1, fast[i] > slow[i] ? 'тренд вверх (EMA 9 выше 21)' : 'тренд вниз (EMA 9 ниже 21)');
  add(hist[i] > hist[i - 1] ? 1 : -1, hist[i] > hist[i - 1] ? 'импульс растёт (MACD)' : 'импульс падает (MACD)');
  if (r[i] < 30) add(2, 'перепродано, RSI ' + r[i].toFixed(0));
  if (r[i] > 70) add(-2, 'перекуплено, RSI ' + r[i].toFixed(0));
  if (x.c > x.o && prev.c < prev.o && x.c > prev.o && x.o <= prev.c) add(2, 'бычье поглощение');
  if (x.c < x.o && prev.c > prev.o && x.c < prev.o && x.o >= prev.c) add(-2, 'медвежье поглощение');
  const body = Math.abs(x.c - x.o), low = Math.min(x.o, x.c) - x.l, high = x.h - Math.max(x.o, x.c);
  if (body && low > 2 * body && high < body) add(1, 'молот');
  if (body && high > 2 * body && low < body) add(-1, 'падающая звезда');
  return { dir: score >= 3 ? 1 : score <= -3 ? -1 : 0, score, why };
}

// Проверка на истории: сигнал после свечи i, исход — по закрытию следующей.
function backtest(p) {
  let total = 0, win = 0;
  for (let i = 50; i < p.k.length - 1; i++) {
    const { dir } = signalAt(p, i);
    if (!dir) continue;
    total++;
    if ((p.c[i + 1] - p.c[i]) * dir > 0) win++;
  }
  return { total, rate: total ? 100 * win / total : 0 };
}
if (typeof module !== 'undefined') module.exports = { prepare, signalAt, backtest };
