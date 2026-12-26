const express = require('express');
const router = express.Router();
const telegramService = require('../services/telegramService');

// Telegram Bot Webhook endpoint (for production / Vercel deployments)
router.post('/webhook', async (req, res) => {
  try {
    await telegramService.handleTelegramUpdate(req.body);
  } catch (err) {
    console.warn('[telegramRoutes] Webhook error:', err.message);
  }
  return res.status(200).json({ ok: true });
});

module.exports = router;
