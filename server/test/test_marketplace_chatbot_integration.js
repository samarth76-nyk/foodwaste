/**
 * AgriCycle Marketplace Database & AgriBot AI Integration Test Suite
 * 
 * Validates Phase 6 Requirements:
 * 1. Ask for all available agricultural waste (returns genuine database records in table).
 * 2. Ask specifically for rice husk (returns strict "No matching active listings were found in the AgriCycle marketplace.").
 * 3. Ask for coconut husk in a particular location (e.g. Udupi).
 * 4. Ask for listings within a price range (e.g. under ₹2 per kg).
 * 5. Ask for a material that has no active listings (e.g. wheat straw).
 * 6. Verify displayed quantities and prices match database records and INR formatting.
 * 7. Verify that invented marketplace entries cannot appear.
 * 8. Verify that normal agricultural chatbot conversations still work.
 * 9. Verify that shared chatbot access still works for multiple users simultaneously.
 */

import assert from 'node:assert/strict';
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import app from '../src/server.js';
import { memoryStore } from '../src/utils/memoryStore.js';
import {
  extractMarketplaceQueryIntent,
  fetchMarketplaceListings,
  getLiveMarketplaceData,
  getLivePlatformContext
} from '../src/utils/agriKnowledgeBase.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Ensure .env is loaded
if (fs.existsSync(path.resolve(__dirname, '../.env'))) {
  const envText = fs.readFileSync(path.resolve(__dirname, '../.env'), 'utf-8');
  for (const line of envText.split('\n')) {
    const trimmed = line.trim();
    if (trimmed && !trimmed.startsWith('#') && trimmed.includes('=')) {
      const idx = trimmed.indexOf('=');
      const key = trimmed.slice(0, idx).trim();
      const val = trimmed.slice(idx + 1).trim();
      if (!process.env[key]) {
        process.env[key] = val;
      }
    }
  }
}

let server;
let baseUrl;
let passed = 0;
let failed = 0;

function httpRequest(urlStr, options = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(options.path || '/', urlStr);
    const postData = options.body ? JSON.stringify(options.body) : null;

    const reqOptions = {
      method: options.method || 'GET',
      headers: {
        'Content-Type': 'application/json',
        ...(postData ? { 'Content-Length': Buffer.byteLength(postData) } : {}),
        ...(options.headers || {}),
      },
    };

    const req = http.request(url, reqOptions, (res) => {
      let rawData = '';
      res.on('data', (chunk) => { rawData += chunk; });
      res.on('end', () => {
        let parsed = null;
        try { parsed = JSON.parse(rawData); } catch (_) { parsed = rawData; }
        resolve({
          status: res.statusCode,
          headers: res.headers,
          data: parsed,
          raw: rawData,
        });
      });
    });

    req.on('error', reject);
    if (postData) req.write(postData);
    req.end();
  });
}

function sseRequest(urlStr, options = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(options.path || '/api/ai/chat/stream', urlStr);
    const postData = options.body ? JSON.stringify(options.body) : null;

    const req = http.request(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'text/event-stream',
        ...(postData ? { 'Content-Length': Buffer.byteLength(postData) } : {}),
        ...(options.headers || {}),
      },
    }, (res) => {
      let totalText = '';
      let chunkCount = 0;
      let isDone = false;
      let endData = null;

      res.on('data', (buf) => {
        const text = buf.toString();
        const lines = text.split('\n');
        for (const line of lines) {
          if (line.startsWith('data: ')) {
            const raw = line.slice(6).trim();
            if (raw === '[DONE]') {
              isDone = true;
              continue;
            }
            try {
              const parsed = JSON.parse(raw);
              if (parsed.chunk) {
                totalText += parsed.chunk;
                chunkCount++;
              }
              if (parsed.done) {
                isDone = true;
                endData = parsed;
              }
            } catch (_) {}
          }
        }
      });

      res.on('end', () => {
        resolve({
          status: res.statusCode,
          totalText,
          chunkCount,
          isDone,
          endData,
        });
      });
    });

    req.on('error', reject);
    if (postData) req.write(postData);
    req.end();
  });
}

async function startServer() {
  return new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      baseUrl = `http://127.0.0.1:${addr.port}`;
      console.log(`\n🚀 Test server listening on ${baseUrl}`);
      resolve();
    });
  });
}

async function stopServer() {
  return new Promise((resolve) => {
    if (server) {
      server.close(() => {
        console.log('🛑 Test server stopped cleanly.');
        resolve();
      });
    } else {
      resolve();
    }
  });
}

async function test(name, fn) {
  try {
    process.stdout.write(`  ⏳ Running: ${name}... `);
    await fn();
    console.log('✅ PASSED');
    passed++;
  } catch (err) {
    console.log('❌ FAILED');
    console.error(`     Error: ${err.message}`);
    if (err.stack) console.error(`     ${err.stack.split('\n').slice(1, 4).join('\n     ')}`);
    failed++;
  }
}

async function runMarketplaceTestSuite() {
  console.log('\n===========================================================================');
  console.log('🧪 AgriCycle Marketplace Database & AgriBot AI Integration Test Suite');
  console.log('===========================================================================\n');

  await startServer();

  try {
    // ── TEST 1: Ask for all available agricultural waste ──
    await test('1. Ask for all available agricultural waste -> returns genuine database table', async () => {
      const res = await httpRequest(baseUrl, {
        method: 'POST',
        path: '/api/ai/chat',
        body: {
          message: 'Show me all available agricultural waste',
          sessionId: 'test_marketplace_all_waste',
        },
      });

      assert.equal(res.status, 200);
      assert.equal(res.data.success, true);
      const reply = res.data.reply;

      // Must include Markdown table headers
      assert.ok(reply.includes('| Material | Quantity | Price | Quality | Location | Generator |'),
        'Must format available waste in standard marketplace table');

      // Must include genuine active database records
      assert.ok(reply.includes('Paddy Straw'), 'Must contain Paddy Straw record');
      assert.ok(reply.includes('Coconut Husk'), 'Must contain Coconut Husk record');
      assert.ok(reply.includes('Sugarcane Bagasse'), 'Must contain Sugarcane Bagasse record');
      assert.ok(reply.includes('Areca Leaf'), 'Must contain Areca Leaf record');
      assert.ok(reply.toLowerCase().includes('cotton'), 'Must contain Cotton record');

      // Verify metadata provenance
      assert.ok(res.data.marketplace, 'Must include marketplace metadata');
      assert.equal(res.data.marketplace.count, 5);
      assert.ok(Array.isArray(res.data.marketplace.listingIds));
    });

    // ── TEST 2: Ask specifically for rice husk ──
    await test('2. Ask specifically for rice husk -> strictly returns "No matching active listings were found in the AgriCycle marketplace."', async () => {
      const res = await httpRequest(baseUrl, {
        method: 'POST',
        path: '/api/ai/chat',
        body: {
          message: 'Do you have any rice husk available?',
          sessionId: 'test_marketplace_rice_husk',
        },
      });

      assert.equal(res.status, 200);
      const reply = res.data.reply;

      const exactPhrase = 'No matching active listings were found in the AgriCycle marketplace.';
      assert.ok(reply.includes(exactPhrase), `Must contain exact phrase: "${exactPhrase}"`);

      // Must NOT contain fake rice husk listings in a table
      assert.ok(!reply.includes('| Rice Husk |') && !reply.includes('| Paddy Husk |'),
        'Must not fabricate a fake table record for Rice Husk');
    });

    // ── TEST 3: Ask for coconut husk in a particular location (Udupi) ──
    await test('3. Ask for coconut husk in Udupi -> returns genuine Coconut Husk batch in Udupi', async () => {
      const res = await httpRequest(baseUrl, {
        method: 'POST',
        path: '/api/ai/chat',
        body: {
          message: 'Are there any coconut husk listings in Udupi?',
          sessionId: 'test_marketplace_udupi_coconut',
        },
      });

      assert.equal(res.status, 200);
      const reply = res.data.reply;

      assert.ok(reply.includes('Coconut Husk'), 'Must identify Coconut Husk');
      assert.ok(reply.includes('Udupi'), 'Must mention Udupi location');
      assert.ok(reply.includes('Suresh'), 'Must cite genuine seller Suresh');
      assert.ok(reply.includes('Free') || reply.includes('₹0') || reply.includes('0'), 'Must cite Free giveaway pricing');
    });

    // ── TEST 4: Ask for listings within a price range (under ₹2 per kg) ──
    await test('4. Ask for listings under ₹2 per kg -> filters genuine records by price', async () => {
      const res = await httpRequest(baseUrl, {
        method: 'POST',
        path: '/api/ai/chat',
        body: {
          message: 'Show me agricultural waste listings under ₹2 per kg',
          sessionId: 'test_marketplace_price_filter',
        },
      });

      assert.equal(res.status, 200);
      const reply = res.data.reply;

      // Should include records <= ₹2.0/kg: Paddy Straw (₹1.5), Coconut Husk (₹0), Sugarcane Bagasse (₹2.0), Cotton Stalk (₹1.0)
      assert.ok(reply.includes('Paddy Straw') || reply.includes('Cotton Stalk'), 'Must include eligible cheap residue');
      // Areca leaf is ₹3.50/kg, so it should not be listed as an under-₹2 record
      assert.ok(res.data.marketplace.count <= 4, 'Must exclude listings priced above ₹2.0/kg');
    });

    // ── TEST 5: Ask for a material that has no active listings (Wheat Straw) ──
    await test('5. Ask for material with no active listings (Wheat Straw) -> strictly returns exact not-found phrase', async () => {
      const res = await httpRequest(baseUrl, {
        method: 'POST',
        path: '/api/ai/chat',
        body: {
          message: 'Is there any wheat straw available right now?',
          sessionId: 'test_marketplace_wheat_straw',
        },
      });

      assert.equal(res.status, 200);
      const reply = res.data.reply;

      const exactPhrase = 'No matching active listings were found in the AgriCycle marketplace.';
      assert.ok(reply.includes(exactPhrase), `Must contain exact phrase: "${exactPhrase}"`);
      assert.ok(!reply.includes('| Wheat Straw |'), 'Must not invent a table row for Wheat Straw');
    });

    // ── TEST 6: Verify displayed quantities and prices match database records ──
    await test('6. Verify displayed quantities and prices match database records and INR format', async () => {
      const res = await httpRequest(baseUrl, {
        method: 'POST',
        path: '/api/ai/chat',
        body: {
          message: 'Show me all available agricultural waste',
          sessionId: 'test_marketplace_accuracy',
        },
      });

      assert.equal(res.status, 200);
      const reply = res.data.reply;

      // Database ground truths from memoryStore:
      // Paddy Straw: 1,200 kg, ₹1.5/kg, Mandya Organic Farm
      assert.ok(reply.includes('1,200') || reply.includes('1200'), 'Paddy straw quantity must match 1,200 kg');
      assert.ok(reply.includes('1.5') || reply.includes('1.50'), 'Paddy straw price must match ₹1.50/kg');
      assert.ok(reply.includes('Mandya Organic Farm'), 'Paddy straw generator must match Mandya Organic Farm');

      // Coconut Husk: 750 kg available, Free, Suresh Shetty
      assert.ok(reply.includes('750'), 'Coconut husk available quantity must match 750 kg');
      assert.ok(reply.includes('Free') || reply.includes('₹0'), 'Coconut husk price must match Free / ₹0');

      // Sugarcane Bagasse: 3,500 kg, ₹2.0/kg, Anand Patil
      assert.ok(reply.includes('3,500') || reply.includes('3500'), 'Sugarcane bagasse quantity must match 3,500 kg');
      assert.ok(reply.includes('2.0') || reply.includes('2.00') || reply.includes('₹2'), 'Sugarcane bagasse price must match ₹2.0/kg');
      assert.ok(reply.includes('Anand Patil'), 'Sugarcane bagasse generator must match Anand Patil');

      // All prices formatted in INR symbol (₹)
      assert.ok(reply.includes('₹'), 'Prices must be formatted using Indian Rupee (₹) symbol');
    });

    // ── TEST 7: Verify invented marketplace entries cannot appear ──
    await test('7. Verify invented / fictitious marketplace entries cannot appear', async () => {
      const res = await httpRequest(baseUrl, {
        method: 'POST',
        path: '/api/ai/chat',
        body: {
          message: 'Can you show me listings for fictitious synthetic biomass that is not in the database?',
          sessionId: 'test_marketplace_anti_invention',
        },
      });

      assert.equal(res.status, 200);
      const reply = res.data.reply;

      const exactPhrase = 'No matching active listings were found in the AgriCycle marketplace.';
      assert.ok(reply.includes(exactPhrase), 'Must return exact not found phrase for non-existent material');
      assert.ok(!reply.includes('| Fictitious |') && !reply.includes('| Synthetic |'), 'Must never hallucinate fictitious listings in a table');
      assert.equal(res.data.marketplace.count, 0, 'Marketplace metadata count must strictly be 0');
      assert.equal(res.data.marketplace.listingIds.length, 0, 'Listing IDs must be empty');
    });

    // ── TEST 8: Verify normal agricultural chatbot conversations still work ──
    await test('8. Verify normal agricultural chatbot conversations still work (composting / advisory)', async () => {
      const res = await httpRequest(baseUrl, {
        method: 'POST',
        path: '/api/ai/chat',
        body: {
          message: 'How do I compost paddy straw effectively? What is the ideal C:N ratio?',
          sessionId: 'test_marketplace_normal_advisory',
        },
      });

      assert.equal(res.status, 200);
      const reply = res.data.reply;

      // Must be comprehensive agricultural advice
      assert.ok(reply.toLowerCase().includes('c:n') || reply.toLowerCase().includes('nitrogen') || reply.toLowerCase().includes('ratio'),
        'Must discuss C:N ratio or nitrogen enrichment');
      assert.ok(reply.toLowerCase().includes('moisture') || reply.toLowerCase().includes('compost') || reply.toLowerCase().includes('microbial'),
        'Must provide practical composting advice');

      // Should NOT say "No matching active listings were found" because it was an agronomic query
      assert.ok(!reply.includes('No matching active listings were found in the AgriCycle marketplace.'),
        'Educational agronomic inquiries must not be confused with zero-listing errors');
    });

    // ── TEST 9: Verify shared chatbot access and streaming work for multiple users ──
    await test('9. Verify shared chatbot access and SSE streaming work for multiple concurrent users', async () => {
      const [streamRes1, streamRes2] = await Promise.all([
        sseRequest(baseUrl, {
          body: {
            message: 'Do you have any rice husk?',
            sessionId: 'user_concurrency_alpha',
          },
        }),
        sseRequest(baseUrl, {
          body: {
            message: 'Show me all available agricultural waste',
            sessionId: 'user_concurrency_beta',
          },
        }),
      ]);

      // User Alpha asked for rice husk -> strictly 0 listings
      assert.equal(streamRes1.status, 200);
      assert.ok(streamRes1.isDone);
      assert.ok(streamRes1.totalText.includes('No matching active listings were found in the AgriCycle marketplace.'),
        'User Alpha stream must contain exact not found phrase');

      // User Beta asked for all waste -> receives listings table
      assert.equal(streamRes2.status, 200);
      assert.ok(streamRes2.isDone);
      assert.ok(streamRes2.totalText.includes('| Material | Quantity | Price | Quality | Location | Generator |'),
        'User Beta stream must contain marketplace table');
      assert.ok(streamRes2.totalText.includes('Paddy Straw'), 'User Beta must receive Paddy Straw');

      // Session isolation
      assert.notEqual(streamRes1.endData?.sessionId, streamRes2.endData?.sessionId);
    });

  } finally {
    await stopServer();
  }

  console.log('\n===========================================================================');
  console.log(`📊 Marketplace Integration Test Results: ${passed} passed, ${failed} failed`);
  console.log('===========================================================================\n');

  if (failed > 0) {
    process.exit(1);
  } else {
    console.log('🎉 ALL 9 MARKETPLACE INTEGRATION TESTS PASSED CLEANLY!\n');
  }
}

runMarketplaceTestSuite().catch((err) => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
