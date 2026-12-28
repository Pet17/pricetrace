'use strict';
const { ASSETS, getAsset } = require('../lib/market');
module.exports = async (req, res) => {
  const symbol = (req.query && req.query.symbol) || new URL(req.url, 'http://localhost').searchParams.get('symbol');
  const asset = ASSETS.find((a) => a.symbol === symbol);
  if (!asset) { res.status(404).json({ ok: false, error: 'unknown_symbol', known: ASSETS.map((a) => a.symbol) }); return; }
  try {
    const data = await getAsset(asset);
    res.setHeader('Cache-Control', 's-maxage=60, stale-while-revalidate=300');
    res.status(200).json({ ok: true, asset: data });
  } catch (e) {
    res.status(200).json({ ok: false, error: 'asset_unavailable', message: String(e && e.message || e) });
  }
};
