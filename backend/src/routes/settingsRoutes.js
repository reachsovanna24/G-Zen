const express = require('express');
const router = express.Router();
const settingsController = require('../controllers/settingsController');
const { verifyToken, requireAdmin } = require('../middleware/auth');

// Public route to get active announcement and store info
router.get('/', settingsController.getSettings);

// Admin-only routes
router.put('/', verifyToken, requireAdmin, settingsController.updateSettings);
router.post('/test-email', verifyToken, requireAdmin, settingsController.testEmailReceipt);
router.post('/test-telegram', verifyToken, requireAdmin, settingsController.testTelegramOrder);
router.post('/reset-database', verifyToken, requireAdmin, settingsController.resetDatabase);

module.exports = router;
