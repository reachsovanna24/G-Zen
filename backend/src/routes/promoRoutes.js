const express = require('express');
const router = express.Router();
const promoController = require('../controllers/promoController');
const { verifyToken, requireAdmin } = require('../middleware/auth');

router.post('/validate', promoController.validatePromo);
router.get('/', verifyToken, requireAdmin, promoController.getAllPromos);
router.post('/', verifyToken, requireAdmin, promoController.createPromo);
router.put('/:id/toggle', verifyToken, requireAdmin, promoController.togglePromo);
router.delete('/:id', verifyToken, requireAdmin, promoController.deletePromo);

module.exports = router;
