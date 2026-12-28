'use strict';
const { getOverview } = require('../../lib/market');
/**
 * Vercel Cron target (see vercel.json). Warms the market cache.
 * Optionally protect with CRON_SECRET: Vercel sends it as a Bearer token.
 */
module.exports = async (req, res) => {
  const secret = process.env.CRON_SECRET;
  if (secret) {
    const auth = (req.headers && req.headers.authorization) || '';
    if (auth !== 'Bearer ' + secret) { res.status(401).json({ ok: false, error: 'unauthorized' }); return; }
  }
  try {
    const assets = await getOverview();
    const live = assets.filter((a) => a.source === 'yahoo').length;
    res.status(200).json({ ok: true, refreshedAt: new Date().toISOString(), count: assets.length, live, simulated: assets.length - live });
  } catch (e) {
    res.status(200).json({ ok: false, error: 'refresh_failed', message: String(e && e.message || e) });
  }
};
