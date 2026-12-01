import express from 'express';
import {
  getRecommendations,
  getNearbyListings,
  getMatchStats,
} from '../controllers/matchController.js';
import { optionalAuth } from '../middlewares/authMiddleware.js';

const router = express.Router();

// Lightweight in-memory rate limiter for geo/matching endpoints (60 req/min per IP)
const requestBuckets = new Map();
function matchRateLimiter(req, res, next) {
  if (process.env.NODE_ENV === 'test') return next();
  const key = req.ip || req.headers?.['x-forwarded-for'] || 'unknown';
  const now = Date.now();
  const windowMs = 60 * 1000;
  const maxRequests = 60;

  const entry = requestBuckets.get(key);
  if (!entry || now - entry.windowStart >= windowMs) {
    requestBuckets.set(key, { count: 1, windowStart: now });
    return next();
  }
  if (entry.count >= maxRequests) {
    return res.status(429).json({
      success: false,
      message: 'Too many matching requests. Please try again in a minute.',
    });
  }
  entry.count += 1;
  return next();
}

// Public — supply & demand statistics for heatmap
router.get('/stats', getMatchStats);

// Public — nearby listings with database-level distance-based pagination
router.get('/nearby', matchRateLimiter, getNearbyListings);

// Open to all users (with optional user context if authenticated) — personalized scored recommendations
router.get('/recommendations', optionalAuth, matchRateLimiter, getRecommendations);

export default router;
