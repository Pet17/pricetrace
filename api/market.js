'use strict';
const { getOverview } = require('../lib/market');
module.exports = async (req, res) => {
  try {
    const assets = await getOverview();
    res.setHeader('Cache-Control', 's-maxage=60, stale-while-revalidate=300');
    res.status(200).json({ ok: true, generatedAt: new Date().toISOString(), count: assets.length, assets });
  } catch (e) {
    res.status(200).json({ ok: false, error: 'market_unavailable', message: String(e && e.message || e), assets: [] });
  }
};
