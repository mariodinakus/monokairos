'use strict';
// Automatic Telegram delivery is disabled. Keep the legacy endpoint harmless
// so existing external schedulers cannot trigger the Telegram workflow.
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({ ok: true, disabled: true, dispatched: false });
};
