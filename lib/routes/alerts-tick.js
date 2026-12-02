'use strict';
/* Reliable trigger for the Telegram alerts workflow. GitHub's own schedule can
 * be delayed or skipped, so an external scheduler (Vercel Cron or any pinger)
 * calls this route and it dispatches the workflow through the GitHub API.
 * Env: CRON_SECRET (shared secret), GH_DISPATCH_TOKEN (fine-grained PAT,
 * repo Actions: read & write). Both live only in Vercel env vars. */
const crypto = require('node:crypto');
const REPO = process.env.GH_ALERTS_REPO || 'mariodinakus/monokairos';
const WORKFLOW = 'telegram-alerts.yml';
function authorized(req, secret) {
  const h = String(req.headers?.authorization || '');
  const got = h.startsWith('Bearer ') ? h.slice(7) : '';
  const a = Buffer.from(got), b = Buffer.from(secret);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const secret = process.env.CRON_SECRET, token = process.env.GH_DISPATCH_TOKEN;
  if (!secret || !token) { res.status(503).json({ error: 'Not configured' }); return; }
  if (!authorized(req, secret)) { res.status(401).json({ error: 'Unauthorized' }); return; }
  try {
    const r = await fetch(`https://api.github.com/repos/${REPO}/actions/workflows/${WORKFLOW}/dispatches`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'Content-Type': 'application/json', 'User-Agent': 'mono-alerts-tick' },
      body: JSON.stringify({ ref: 'main', inputs: { test: 'false' } }),
      signal: AbortSignal.timeout(8000)
    });
    if (r.status !== 204) { res.status(502).json({ error: 'GitHub dispatch failed', status: r.status }); return; }
    res.status(200).json({ ok: true });
  } catch { res.status(502).json({ error: 'GitHub unreachable' }); }
};
