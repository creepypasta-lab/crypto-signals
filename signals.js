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
// «Разворот после перегиба»: цена ушла дальше 2 отклонений от средней за 20 свечей
// и RSI на краю — ждём откат. dir: 1 вверх, -1 вниз, 0 ждать.
function signalAt(p, i) {
  const c = p.c, r = p.rsi[i];
  if (i < 20) return { dir: 0, score: 0, why: [] };
  let m = 0, v = 0;
  for (let j = i - 19; j <= i; j++) m += c[j];
  m /= 20;
  for (let j = i - 19; j <= i; j++) v += (c[j] - m) ** 2;
  const sd = Math.sqrt(v / 20), z = sd ? (c[i] - m) / sd : 0;
  const dir = z < -2 && r < 30 ? 1 : z > 2 && r > 70 ? -1 : 0;
  const why = [`отклонение от средней: ${z.toFixed(1)} (сигнал за пределами ±2)`, `RSI ${r.toFixed(0)} (сигнал ниже 30 или выше 70)`];
  return { dir, score: dir * 3, why };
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
