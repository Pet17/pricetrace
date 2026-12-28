'use strict';
/**
 * PriceTrace market data layer.
 * Primary source (no API key): Yahoo Finance public chart endpoint.
 * Fallback: deterministic simulated series, always labelled source:"simulated".
 * This layer never fabricates tick tape / order book / dark-pool data.
 */
const ASSETS = [
  { symbol: 'PETR4.SA', name: 'Petrobras PN', market: 'B3', cls: 'Ações BR', currency: 'BRL', base: 38 },
  { symbol: 'VALE3.SA', name: 'Vale ON', market: 'B3', cls: 'Ações BR', currency: 'BRL', base: 62 },
  { symbol: 'ITUB4.SA', name: 'Itaú Unibanco PN', market: 'B3', cls: 'Ações BR', currency: 'BRL', base: 33 },
  { symbol: 'BBDC4.SA', name: 'Bradesco PN', market: 'B3', cls: 'Ações BR', currency: 'BRL', base: 14 },
  { symbol: '^BVSP', name: 'Ibovespa', market: 'B3', cls: 'Índices', currency: 'BRL', base: 128000 },
  { symbol: 'AAPL', name: 'Apple', market: 'NASDAQ', cls: 'Ações EUA', currency: 'USD', base: 230 },
  { symbol: 'MSFT', name: 'Microsoft', market: 'NASDAQ', cls: 'Ações EUA', currency: 'USD', base: 430 },
  { symbol: 'NVDA', name: 'NVIDIA', market: 'NASDAQ', cls: 'Ações EUA', currency: 'USD', base: 135 },
  { symbol: 'AMZN', name: 'Amazon', market: 'NASDAQ', cls: 'Ações EUA', currency: 'USD', base: 200 },
  { symbol: '^GSPC', name: 'S&P 500', market: 'EUA', cls: 'Índices', currency: 'USD', base: 5900 },
  { symbol: '^IXIC', name: 'Nasdaq Composite', market: 'NASDAQ', cls: 'Índices', currency: 'USD', base: 19000 },
  { symbol: 'BTC-USD', name: 'Bitcoin', market: 'Cripto', cls: 'Cripto', currency: 'USD', base: 97000 },
  { symbol: 'ETH-USD', name: 'Ethereum', market: 'Cripto', cls: 'Cripto', currency: 'USD', base: 3400 },
  { symbol: 'BRL=X', name: 'Dólar / Real', market: 'Forex', cls: 'Forex', currency: 'BRL', base: 5.7 },
  { symbol: 'EURUSD=X', name: 'Euro / Dólar', market: 'Forex', cls: 'Forex', currency: 'USD', base: 1.05 },
  { symbol: 'GC=F', name: 'Ouro (futuro)', market: 'COMEX', cls: 'Commodities', currency: 'USD', base: 2650 },
  { symbol: 'CL=F', name: 'Petróleo WTI (futuro)', market: 'NYMEX', cls: 'Commodities', currency: 'USD', base: 70 },
];

function seedFrom(str) { let h = 2166136261; for (const c of str) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
function rng(seed) { let s = seed || 1; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }

/** Deterministic simulated OHLCV (labelled as such by callers). */
function simulatedSeries(asset, days = 90) {
  const rand = rng(seedFrom(asset.symbol));
  const out = []; let price = asset.base * (0.9 + rand() * 0.1);
  const today = new Date(); today.setHours(0, 0, 0, 0);
  for (let i = days - 1; i >= 0; i--) {
    const drift = (rand() - 0.485) * 0.028;
    const open = price; const close = Math.max(price * (1 + drift), asset.base * 0.2);
    const high = Math.max(open, close) * (1 + rand() * 0.008);
    const low = Math.min(open, close) * (1 - rand() * 0.008);
    const volume = Math.round((0.6 + rand()) * (asset.base > 1000 ? 1e7 : 5e6));
    const d = new Date(today); d.setDate(d.getDate() - i);
    out.push({ t: d.toISOString().slice(0, 10), o: +open.toFixed(4), h: +high.toFixed(4), l: +low.toFixed(4), c: +close.toFixed(4), v: volume });
    price = close;
  }
  return out;
}

async function fetchYahoo(asset) {
  const url = 'https://query1.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(asset.symbol) +
    '?range=3mo&interval=1d&includePrePost=false';
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 6000);
  try {
    const r = await fetch(url, { signal: ctrl.signal, headers: { 'User-Agent': 'Mozilla/5.0 PriceTrace/1.0', Accept: 'application/json' } });
    if (!r.ok) throw new Error('yahoo http ' + r.status);
    const j = await r.json();
    const res = j && j.chart && j.chart.result && j.chart.result[0];
    if (!res || !res.timestamp || !res.indicators || !res.indicators.quote) throw new Error('yahoo empty');
    const q = res.indicators.quote[0];
    const series = [];
    for (let i = 0; i < res.timestamp.length; i++) {
      if (q.close[i] == null) continue;
      series.push({
        t: new Date(res.timestamp[i] * 1000).toISOString().slice(0, 10),
        o: q.open[i], h: q.high[i], l: q.low[i], c: q.close[i], v: q.volume[i] || 0,
      });
    }
    if (series.length < 20) throw new Error('yahoo short series');
    const meta = res.meta || {};
    return { series, price: meta.regularMarketPrice || series[series.length - 1].c, asOf: meta.regularMarketTime ? new Date(meta.regularMarketTime * 1000).toISOString() : new Date().toISOString() };
  } finally { clearTimeout(timer); }
}

async function getAsset(asset) {
  try {
    const { series, price, asOf } = await fetchYahoo(asset);
    return build(asset, series, price, 'yahoo', asOf);
  } catch (e) {
    const series = simulatedSeries(asset);
    return build(asset, series, series[series.length - 1].c, 'simulated', new Date().toISOString(), String(e && e.message || e));
  }
}

function build(asset, series, price, source, asOf, note) {
  const prev = series.length > 1 ? series[series.length - 2].c : price;
  const changePct = prev ? ((price - prev) / prev) * 100 : 0;
  return {
    symbol: asset.symbol, name: asset.name, market: asset.market, cls: asset.cls, currency: asset.currency,
    price: +Number(price).toFixed(4), changePct: +changePct.toFixed(2),
    source, asOf, ...(note ? { sourceNote: 'Fonte ao vivo indisponível (' + note + '); série simulada.' } : {}),
    series,
  };
}

async function getOverview() {
  // Sequential in small batches to be polite to the public endpoint.
  const out = [];
  for (let i = 0; i < ASSETS.length; i += 6) {
    const batch = await Promise.all(ASSETS.slice(i, i + 6).map(getAsset));
    out.push(...batch);
  }
  return out;
}

module.exports = { ASSETS, getAsset, getOverview, simulatedSeries };
