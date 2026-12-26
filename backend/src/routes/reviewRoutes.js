const express = require('express');
const router = express.Router();
const reviewController = require('../controllers/reviewController');
const { verifyToken, optionalAuth } = require('../middleware/auth');

router.get('/:productId', optionalAuth, reviewController.getProductReviews);
router.post('/:productId', verifyToken, reviewController.addProductReview);

module.exports = router;
