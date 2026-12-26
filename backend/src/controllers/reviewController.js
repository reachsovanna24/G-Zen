const { settingService, orderService } = require('../services/dataService');

const getReviewKey = (productId) => `product_reviews_${productId}`;
const RATINGS_MAP_KEY = 'product_ratings_map';

async function loadReviews(productId) {
  try {
    const raw = await settingService.getSetting(getReviewKey(productId));
    if (Array.isArray(raw)) return raw;
    if (typeof raw === 'string') {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    }
  } catch {}
  return [];
}

function summarizeReviews(reviews) {
  const totalReviews = reviews.length;
  const averageRating = totalReviews
    ? parseFloat((reviews.reduce((sum, r) => sum + Number(r.rating || 0), 0) / totalReviews).toFixed(1))
    : 0;
  return { totalReviews, averageRating };
}

async function hasUserPurchasedProduct(userId, productId) {
  if (!userId || !productId) return false;
  try {
    const myOrders = await orderService.getMyOrders(userId);
    return myOrders.some(
      (o) =>
        o.status !== 'Cancelled' &&
        o.status !== 'Refunded' &&
        Array.isArray(o.items) &&
        o.items.some((it) => String(it.productId || it.id) === String(productId))
    );
  } catch {
    return false;
  }
}

async function saveProductRatingSummary(productId, averageRating, totalReviews) {
  try {
    const raw = await settingService.getSetting(RATINGS_MAP_KEY);
    const map = raw && typeof raw === 'object' ? { ...raw } : {};
    map[String(productId)] = { rating: averageRating, reviewCount: totalReviews };
    await settingService.setSetting(RATINGS_MAP_KEY, map);
  } catch {}
}

exports.getProductReviews = async (req, res) => {
  try {
    const { productId } = req.params;
    const reviews = await loadReviews(productId);
    const { totalReviews, averageRating } = summarizeReviews(reviews);
    const canReview = req.user ? await hasUserPurchasedProduct(req.user.id, productId) : false;

    return res.status(200).json({
      success: true,
      reviews,
      totalReviews,
      averageRating,
      canReview,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to load reviews.' });
  }
};

exports.addProductReview = async (req, res) => {
  try {
    const { productId } = req.params;
    const { rating, comment } = req.body || {};
    const numRating = Math.min(5, Math.max(1, parseInt(rating, 10) || 0));
    const cleanComment = String(comment || '').trim();

    const verifiedBuyer = await hasUserPurchasedProduct(req.user.id, productId);
    if (!verifiedBuyer) {
      return res.status(403).json({
        success: false,
        message: 'Only customers who have purchased this product can leave a rating and review.',
      });
    }

    if (!numRating || numRating < 1 || numRating > 5) {
      return res.status(400).json({ success: false, message: 'Please select a star rating between 1 and 5.' });
    }
    if (!cleanComment || cleanComment.length < 3) {
      return res.status(400).json({ success: false, message: 'Please write a short review (at least 3 characters).' });
    }

    const reviews = await loadReviews(productId);
    const newReview = {
      id: `rev_${Date.now()}`,
      userId: req.user.id,
      userName: req.user.name || 'Customer',
      rating: numRating,
      comment: cleanComment.slice(0, 600),
      verifiedBuyer: true,
      createdAt: new Date().toISOString(),
    };

    const filtered = reviews.filter((r) => String(r.userId) !== String(req.user.id));
    filtered.unshift(newReview);
    await settingService.setSetting(getReviewKey(productId), filtered);

    const { totalReviews, averageRating } = summarizeReviews(filtered);
    await saveProductRatingSummary(productId, averageRating, totalReviews);

    return res.status(201).json({
      success: true,
      review: newReview,
      reviews: filtered,
      totalReviews,
      averageRating,
      canReview: true,
      message: 'Thank you for your verified review!',
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to submit review.' });
  }
};
