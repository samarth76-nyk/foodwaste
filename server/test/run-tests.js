/**
 * Automated Test Suite for AgriCycle Backend
 * Tests:
 * 1. Health check & Express route registration
 * 2. Haversine geospatial proximity & coordinate validation (Member 2 - Shreya)
 * 3. Multi-criteria matching & ranking algorithm (Member 2 - Shreya)
 * 4. Image upload validation & Multer configuration (Member 4 - Samarth)
 * 5. AI integration & agricultural advisory engine (Member 4 - Samarth)
 */

import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

// Set test environment
process.env.NODE_ENV = 'test';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Import application and modules
import app from '../src/server.js';
import { calculateHaversineDistance, isValidCoordinates, extractCoordinates, formatDistance } from '../src/utils/haversine.js';
import {
  calcDistanceScore,
  calcPriceScore,
  calcQuantityScore,
  calcQualityScore,
  calcFreshnessScore,
  computeMatchScore,
  rankListings,
} from '../src/utils/matchingAlgorithm.js';

let passed = 0;
let failed = 0;

function it(name, fn) {
  try {
    fn();
    console.log(`  ✓ ${name}`);
    passed++;
  } catch (err) {
    console.error(`  ✗ ${name}`);
    console.error(`    ${err.message}`);
    failed++;
  }
}

async function itAsync(name, fn) {
  try {
    await fn();
    console.log(`  ✓ ${name}`);
    passed++;
  } catch (err) {
    console.error(`  ✗ ${name}`);
    console.error(`    ${err.message}`);
    failed++;
  }
}

/**
 * Lightweight in-memory HTTP dispatcher for Express
 * Allows running complete end-to-end route tests without binding to a network port.
 */
function dispatch(appInstance, { method = 'GET', url = '/', headers = {}, body = null }) {
  return new Promise((resolve, reject) => {
    let statusCode = 200;
    const resHeaders = {};
    let buffer = '';

    const payload = body ? (typeof body === 'string' ? body : JSON.stringify(body)) : null;

    const req = new Readable({
      read() {
        if (payload) {
          this.push(Buffer.from(payload));
        }
        this.push(null);
      },
    });

    req.method = method;
    req.url = url;
    req.originalUrl = url;
    req.headers = {
      'content-type': 'application/json',
      ...headers,
    };
    if (payload) {
      req.headers['content-length'] = Buffer.byteLength(payload).toString();
    }

    const res = {
      status(code) {
        statusCode = code;
        return this;
      },
      setHeader(k, v) {
        resHeaders[k.toLowerCase()] = v;
      },
      getHeader(k) {
        return resHeaders[k.toLowerCase()];
      },
      json(obj) {
        resolve({ status: statusCode, data: obj, headers: resHeaders });
      },
      send(data) {
        try {
          resolve({ status: statusCode, data: JSON.parse(data), headers: resHeaders });
        } catch {
          resolve({ status: statusCode, raw: data, headers: resHeaders });
        }
      },
      end(chunk) {
        if (chunk) buffer += chunk;
        try {
          resolve({ status: statusCode, data: JSON.parse(buffer), headers: resHeaders });
        } catch {
          resolve({ status: statusCode, raw: buffer, headers: resHeaders });
        }
      },
    };

    try {
      appInstance(req, res);
    } catch (e) {
      reject(e);
    }
  });
}

console.log('\n=============================================');
console.log('🧪 Running AgriCycle Test Suite');
console.log('=============================================\n');

// ── 1. Geospatial & Haversine Distance Tests ──
console.log('📐 [1/5] Testing Haversine Proximity & Coordinate Validation:');

it('should correctly calculate distance between Bangalore and Mangalore (~300-360 km)', () => {
  const dist = calculateHaversineDistance(12.9716, 77.5946, 12.9141, 74.856);
  assert.ok(dist >= 290 && dist <= 360, `Distance was ${dist} km, expected ~300-360 km`);
});

it('should return 0 km for identical coordinates', () => {
  const dist = calculateHaversineDistance(13.0827, 80.2707, 13.0827, 80.2707);
  assert.equal(dist, 0);
});

it('should validate geographical coordinates within bounds and handle numeric strings', () => {
  assert.equal(isValidCoordinates(12.9716, 77.5946), true);
  assert.equal(isValidCoordinates('12.9716', '77.5946'), true);
  assert.equal(isValidCoordinates(91, 77.5946), false);
  assert.equal(isValidCoordinates(-91, 77.5946), false);
  assert.equal(isValidCoordinates(12.9716, 185), false);
  assert.equal(isValidCoordinates('invalid', 77.5946), false);
  assert.equal(isValidCoordinates(null, 77.5946), false);
  assert.equal(isValidCoordinates(undefined, undefined), false);
});

it('should correctly extract coordinates from both GeoJSON and object formats', () => {
  const geoJson = { type: 'Point', coordinates: [77.5946, 12.9716] };
  const obj = { lat: 12.9716, lng: 77.5946 };
  assert.deepEqual(extractCoordinates(geoJson), { lat: 12.9716, lng: 77.5946 });
  assert.deepEqual(extractCoordinates(obj), { lat: 12.9716, lng: 77.5946 });
  assert.equal(extractCoordinates(null), null);
  assert.equal(extractCoordinates({ address: 'Karnataka' }), null);
  assert.equal(extractCoordinates({ coordinates: [null, null] }), null);
  assert.equal(extractCoordinates({ coordinates: ['', ''] }), null);
  assert.equal(extractCoordinates({ lat: null, lng: null }), null);
  assert.equal(extractCoordinates({ lat: '', lng: '' }), null);
});

it('should show Distance unavailable instead of 0 m for missing or invalid distances', () => {
  assert.equal(formatDistance(null), 'Distance unavailable');
  assert.equal(formatDistance(undefined), 'Distance unavailable');
  assert.equal(formatDistance(''), 'Distance unavailable');
  assert.equal(formatDistance(NaN), 'Distance unavailable');
  assert.equal(formatDistance(-5), 'Distance unavailable');
  assert.equal(formatDistance(0.45), '450 m');
  assert.equal(formatDistance(12.34), '12.3 km');
});

it('should throw when Haversine receives null or empty string coordinates instead of returning 0', () => {
  assert.throws(() => calculateHaversineDistance(null, null, 12.97, 77.59));
  assert.throws(() => calculateHaversineDistance('', '', '', ''));
});

// ── 2. Matching Algorithm Tests ──
console.log('\n🎯 [2/5] Testing Multi-Criteria Matching Algorithm:');

it('should score distance using exponential decay: 0 km -> 1.0, closer is higher', () => {
  assert.equal(calcDistanceScore(0, 50), 1.0);
  const score50 = calcDistanceScore(50, 50);
  const score100 = calcDistanceScore(100, 50);
  assert.ok(score50 > score100, 'Closer distance must produce higher score');
  assert.ok(score50 > 0.35 && score50 < 0.40, '50km decay should be approx 1/e (~0.37)');
});

it('should score prices appropriately (cheaper = higher score)', () => {
  assert.equal(calcPriceScore(0), 1.0);
  const scoreLow = calcPriceScore(5, 20);
  const scoreHigh = calcPriceScore(15, 20);
  assert.ok(scoreLow > scoreHigh, 'Lower price should have higher score');
});

it('should map quality grades according to standard hierarchy', () => {
  assert.equal(calcQualityScore('Grade A (High)'), 1.0);
  assert.equal(calcQualityScore('Grade B (Medium)'), 0.7);
  assert.equal(calcQualityScore('Grade C (Low)'), 0.4);
  assert.equal(calcQualityScore('Pending Assessment'), 0.2);
});

it('should compute composite match score and rank listings accurately', () => {
  const userPref = {
    lat: 12.9716,
    lng: 77.5946,
    neededKg: 1000,
    maxPricePerKg: 5,
    preferredWasteType: 'Paddy Straw',
  };

  const listings = [
    {
      _id: '1',
      title: 'Distant Straw',
      wasteType: 'Paddy Straw',
      pricePerKg: 2,
      availableQuantityKg: 1000,
      qualityGrade: 'Grade A (High)',
      location: { coordinates: [75.0, 13.0] },
      createdAt: new Date(),
    },
    {
      _id: '2',
      title: 'Nearby Straw',
      wasteType: 'Paddy Straw',
      pricePerKg: 2,
      availableQuantityKg: 1000,
      qualityGrade: 'Grade A (High)',
      location: { coordinates: [77.594, 12.971] },
      createdAt: new Date(),
    },
  ];

  const ranked = rankListings(listings, userPref);
  assert.equal(ranked.length, 2);
  assert.equal(ranked[0]._id, '2', 'Nearby listing must rank first');
  assert.ok(ranked[0].matchScore > ranked[1].matchScore);
});

it('should safely handle listings with missing fields without returning NaN', () => {
  const edgeListings = [
    { _id: 'edge1', title: 'Bare listing' },
    { _id: 'edge2', title: 'Listing with invalid date', createdAt: 'not-a-date', pricePerKg: null },
    { _id: 'edge3', title: 'Listing with object location', location: { lat: 12.97, lng: 77.59 } }
  ];
  const ranked = rankListings(edgeListings, { lat: 12.97, lng: 77.59 });
  assert.equal(ranked.length, 3);
  for (const item of ranked) {
    assert.equal(isNaN(item.matchScore), false, `Score for ${item._id} must not be NaN`);
    assert.ok(item.matchScore >= 0 && item.matchScore <= 1, 'Score must be between 0 and 1');
  }
});

// ── 3. Image Upload Middleware Tests ──
console.log('\n📸 [3/5] Testing Image Upload & Validation Infrastructure:');

it('should have uploads directory created on the filesystem', () => {
  const uploadDir = path.join(__dirname, '../uploads');
  assert.ok(fs.existsSync(uploadDir), 'Uploads directory must exist');
});

it('should ensure gitkeep file exists in uploads directory', () => {
  const gitkeepPath = path.join(__dirname, '../uploads/.gitkeep');
  assert.ok(fs.existsSync(gitkeepPath), '.gitkeep must be present');
});

// ── 4. Express Routes & Health Endpoint Tests ──
console.log('\n🌐 [4/5] Testing Express App & Health Endpoints:');

await itAsync('should return 200 OK from /api/health', async () => {
  const res = await dispatch(app, {
    url: '/api/health',
    method: 'GET',
  });
  assert.equal(res.status, 200);
  assert.equal(res.data.status, 'ok');
  assert.equal(res.data.service, 'AgriCycle Backend API');
});

await itAsync('should return 200 OK from /api/ai/health', async () => {
  const res = await dispatch(app, {
    url: '/api/ai/health',
    method: 'GET',
  });
  assert.equal(res.status, 200);
  assert.equal(res.data.success, true);
});

await itAsync('should reject empty message at /api/ai/chat with 400', async () => {
  const res = await dispatch(app, {
    url: '/api/ai/chat',
    method: 'POST',
    body: { message: '   ' },
  });
  assert.equal(res.status, 400);
  assert.equal(res.data.success, false);
});

await itAsync('should provide circular economy advisory from /api/ai/chat', async () => {
  const res = await dispatch(app, {
    url: '/api/ai/chat',
    method: 'POST',
    body: { message: 'What can I do with surplus paddy straw?' },
  });
  assert.equal(res.status, 200);
  assert.equal(res.data.success, true);
  assert.ok(res.data.reply.length > 20);
});

await itAsync('should reject missing or empty coordinates at /api/match/recommendations with 400', async () => {
  const res = await dispatch(app, {
    url: '/api/match/recommendations',
    method: 'GET',
  });
  assert.equal(res.status, 400);
  assert.equal(res.data.success, false);

  const emptyRes = await dispatch(app, {
    url: '/api/match/recommendations?lat=&lng=',
    method: 'GET',
  });
  assert.equal(emptyRes.status, 400);
  assert.equal(emptyRes.data.success, false);
});

await itAsync('should calculate non-zero distances and rank nearest-first in recommendations', async () => {
  const res = await dispatch(app, {
    url: '/api/match/recommendations?lat=12.2958&lng=76.6394&maxDistanceKm=500',
    method: 'GET',
  });
  assert.equal(res.status, 200);
  assert.equal(res.data.success, true);
  assert.ok(res.data.data.length > 0);
  // Customer in Mysore (12.2958, 76.6394) should not get 0 km for Mandya/Udupi/Belagavi listings
  for (const item of res.data.data) {
    assert.ok(item.distanceKm > 0, `Expected > 0 km for ${item.title}, got ${item.distanceKm}`);
  }
});

await itAsync('should return 404 JSON for unknown routes', async () => {
  const res = await dispatch(app, {
    url: '/api/unknown-endpoint-xyz',
    method: 'GET',
  });
  assert.equal(res.status, 404);
  assert.equal(res.data.success, false);
});

// ── 5. AI Service Specification Verification ──
console.log('\n🤖 [5/6] Testing AI Microservice Specification:');

it('should verify that AI service main.py, gemini_vision.py, and quality engines exist', () => {
  const mainPy = path.join(__dirname, '../../ai-service/main.py');
  const geminiPy = path.join(__dirname, '../../ai-service/gemini_vision.py');
  const qualityPy = path.join(__dirname, '../../ai-service/quality_engine.py');
  const pricingPy = path.join(__dirname, '../../ai-service/pricing_engine.py');
  const recsPy = path.join(__dirname, '../../ai-service/recommendation_engine.py');
  assert.ok(fs.existsSync(mainPy), 'ai-service/main.py must exist');
  assert.ok(fs.existsSync(geminiPy), 'ai-service/gemini_vision.py must exist');
  assert.ok(fs.existsSync(qualityPy), 'ai-service/quality_engine.py must exist');
  assert.ok(fs.existsSync(pricingPy), 'ai-service/pricing_engine.py must exist');
  assert.ok(fs.existsSync(recsPy), 'ai-service/recommendation_engine.py must exist');
});

// ── 6. Waste Quality Assessment & Pricing API ──
console.log('\n🌾 [6/6] Testing Waste Quality Assessment & Pricing API Endpoints:');

await itAsync('should return reference pricing catalog from /api/waste-analysis/pricing/catalog', async () => {
  const res = await dispatch(app, {
    url: '/api/waste-analysis/pricing/catalog',
    method: 'GET',
  });
  assert.equal(res.status, 200);
  assert.equal(res.data.success, true);
  assert.ok(res.data.catalog, 'catalog must be returned');
});

await itAsync('should reject analyze-image when no file or imagePath is provided', async () => {
  const res = await dispatch(app, {
    url: '/api/waste-analysis/analyze-image',
    method: 'POST',
    body: {},
  });
  assert.equal(res.status, 400);
  assert.equal(res.data.success, false);
});

// ── Summary ──
console.log('\n=============================================');
console.log(`📊 Test Results: ${passed} passed, ${failed} failed`);
console.log('=============================================\n');

if (failed > 0) {
  process.exitCode = 1;
} else {
  console.log('🎉 All test suites passed successfully!\n');
  process.exitCode = 0;
}
try {
  const mongoose = (await import('mongoose')).default;
  await mongoose.disconnect();
} catch (_) {}
