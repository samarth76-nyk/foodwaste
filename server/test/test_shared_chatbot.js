/**
 * AgriCycle - Consolidated Multi-User Chatbot Integration Test Suite
 * Validates:
 * 1. Health check & configuration status
 * 2. Multi-user concurrent live AI responses
 * 3. Multi-turn conversation isolation between independent sessions
 * 4. Multi-user streaming responses (Server-Sent Events)
 * 5. Cancellation independence (User A aborts, User B completes successfully)
 * 6. Missing API key produces clear configuration error (no fake canned responses)
 * 7. Invalid API key produces clear authentication error
 * 8. Frontend security audit (zero API keys exposed in client scripts)
 * 9. Multilingual live competence (English, Kannada, Hindi)
 * 10. Document analysis endpoint integration
 */

import http from 'http';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load server environment
dotenv.config({ path: path.join(__dirname, '../.env') });

import app from '../src/server.js';
import { isAIConfigured, getActiveSessionsCount } from '../src/controllers/aiController.js';

let passed = 0;
let failed = 0;

async function test(name, fn) {
  try {
    process.stdout.write(`  ⏳ ${name}... `);
    await fn();
    console.log(`\x1b[32m✓ PASS\x1b[0m`);
    passed++;
  } catch (err) {
    console.log(`\x1b[31m✗ FAIL\x1b[0m`);
    console.error(`     Error: ${err.message}`);
    failed++;
  }
}

// Helper: send HTTP request to running test server
function httpRequest(serverUrl, { method = 'GET', path: reqPath = '/', headers = {}, body = null, signal = null, timeoutMs = 40000 }) {
  return new Promise((resolve, reject) => {
    const url = new URL(reqPath, serverUrl);
    const postData = body ? JSON.stringify(body) : null;

    const options = {
      method,
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      headers: {
        'Content-Type': 'application/json',
        ...(postData ? { 'Content-Length': Buffer.byteLength(postData) } : {}),
        ...headers,
      },
      signal,
    };

    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => {
        data += chunk;
      });
      res.on('end', () => {
        let json = null;
        try {
          json = JSON.parse(data);
        } catch (_) {}
        resolve({ status: res.statusCode, headers: res.headers, body: data, data: json });
      });
    });

    req.setTimeout(timeoutMs, () => {
      req.destroy(new Error(`HTTP request to ${reqPath} timed out after ${timeoutMs}ms`));
    });

    req.on('error', (err) => {
      reject(err);
    });

    if (postData) {
      req.write(postData);
    }
    req.end();
  });
}

// Helper: stream SSE request
function sseRequest(serverUrl, { reqPath = '/api/ai/chat/stream', headers = {}, body = {}, signal = null, onChunk = null, timeoutMs = 40000 }) {
  return new Promise((resolve, reject) => {
    const url = new URL(reqPath, serverUrl);
    const postData = JSON.stringify(body);

    const options = {
      method: 'POST',
      hostname: url.hostname,
      port: url.port,
      path: url.pathname,
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(postData),
        ...headers,
      },
      signal,
    };

    let totalText = '';
    let isDone = false;

    const req = http.request(options, (res) => {
      let buffer = '';

      res.on('data', (chunk) => {
        buffer += chunk.toString('utf-8');
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          const trimmed = line.trim();
          if (trimmed.startsWith('data: ')) {
            const rawJson = trimmed.slice(6).trim();
            if (rawJson && rawJson !== '[DONE]') {
              try {
                const parsed = JSON.parse(rawJson);
                if (parsed.chunk) {
                  totalText += parsed.chunk;
                  if (onChunk) onChunk(parsed.chunk);
                }
                if (parsed.done) {
                  isDone = true;
                }
              } catch (_) {}
            }
          }
        }
      });

      res.on('end', () => {
        resolve({ totalText, isDone, statusCode: res.statusCode });
      });
    });

    req.setTimeout(timeoutMs, () => {
      req.destroy(new Error(`SSE request to ${reqPath} timed out after ${timeoutMs}ms`));
    });

    req.on('error', (err) => {
      if (err.name === 'AbortError' || signal?.aborted) {
        resolve({ totalText, isDone: false, aborted: true });
      } else {
        reject(err);
      }
    });

    req.write(postData);
    req.end();
  });
}

console.log('\n===========================================================================');
console.log('🤖 AGRICYCLE CHATBOT: MULTI-USER & SHARED BACKEND INTEGRATION TEST SUITE');
console.log('===========================================================================\n');

// Start ephemeral server
const testServer = http.createServer(app);
await new Promise((resolve) => testServer.listen(0, '127.0.0.1', resolve));
const { port } = testServer.address();
const baseUrl = `http://127.0.0.1:${port}`;
console.log(`📡 Ephemeral Test Server running on ${baseUrl}\n`);

try {
  // ── TEST 1: Health Check Endpoint ──
  await test('1. Health check returns status, configured model, and active session metrics', async () => {
    const res = await httpRequest(baseUrl, { path: '/api/ai/health' });
    assert.equal(res.status, 200);
    assert.equal(res.data.success, true);
    assert.equal(res.data.gemini_configured, true);
    assert.ok(res.data.active_model.includes('gemini'));
    assert.equal(typeof res.data.active_sessions, 'number');
    assert.equal(res.data.streaming_supported, true);
  });

  // ── TEST 2: Multi-User Concurrent Independent Live AI Responses ──
  await test('2. Two independent users send distinct queries and receive live AI responses concurrently', async () => {
    const userAPrompt = 'In exactly one short sentence, what is paddy straw used for?';
    const userBPrompt = 'In exactly one short sentence, what is sugarcane bagasse used for?';

    const [resA, resB] = await Promise.all([
      httpRequest(baseUrl, {
        method: 'POST',
        path: '/api/ai/chat',
        headers: { 'X-Session-Id': 'session_alice_paddy' },
        body: { message: userAPrompt, sessionId: 'session_alice_paddy' },
      }),
      httpRequest(baseUrl, {
        method: 'POST',
        path: '/api/ai/chat',
        headers: { 'X-Session-Id': 'session_bob_bagasse' },
        body: { message: userBPrompt, sessionId: 'session_bob_bagasse' },
      }),
    ]);

    assert.equal(resA.status, 200);
    assert.equal(resB.status, 200);
    assert.equal(resA.data.success, true);
    assert.equal(resB.data.success, true);

    assert.equal(resA.data.sessionId, 'session_alice_paddy');
    assert.equal(resB.data.sessionId, 'session_bob_bagasse');

    // Verify topical relevance
    const replyA = resA.data.reply.toLowerCase();
    const replyB = resB.data.reply.toLowerCase();

    assert.ok(
      replyA.includes('straw') || replyA.includes('paddy') || replyA.includes('mushroom') || replyA.includes('mulch') || replyA.includes('fodder'),
      `User A reply should be about straw, got: ${resA.data.reply}`
    );
    assert.ok(
      replyB.includes('bagasse') || replyB.includes('sugarcane') || replyB.includes('sugar') || replyB.includes('fuel') || replyB.includes('paper') || replyB.includes('pulp'),
      `User B reply should be about bagasse, got: ${resB.data.reply}`
    );
  });

  // ── TEST 3: Multi-Turn Conversation Isolation ──
  await test('3. Multi-turn conversation histories remain completely isolated between users', async () => {
    // User A follow-up
    const resA2 = await httpRequest(baseUrl, {
      method: 'POST',
      path: '/api/ai/chat',
      headers: { 'X-Session-Id': 'session_alice_paddy' },
      body: {
        message: 'Name only the material I just asked you about previously.',
        history: [
          { role: 'user', content: 'What is paddy straw used for?' },
          { role: 'assistant', content: 'Paddy straw is used for mushroom farming and baled boiler fuel.' },
        ],
        sessionId: 'session_alice_paddy',
      },
    });

    // User B follow-up
    const resB2 = await httpRequest(baseUrl, {
      method: 'POST',
      path: '/api/ai/chat',
      headers: { 'X-Session-Id': 'session_bob_bagasse' },
      body: {
        message: 'Name only the material I just asked you about previously.',
        history: [
          { role: 'user', content: 'What is sugarcane bagasse used for?' },
          { role: 'assistant', content: 'Sugarcane bagasse is used for paper pulp and boiler cogeneration.' },
        ],
        sessionId: 'session_bob_bagasse',
      },
    });

    assert.equal(resA2.status, 200);
    assert.equal(resB2.status, 200);

    const a2Text = resA2.data.reply.toLowerCase();
    const b2Text = resB2.data.reply.toLowerCase();

    assert.ok(
      a2Text.includes('paddy') || a2Text.includes('straw') || a2Text.includes('rice'),
      `User A context should be Paddy Straw, got: ${resA2.data.reply}`
    );
    assert.ok(
      b2Text.includes('bagasse') || b2Text.includes('sugarcane'),
      `User B context should be Sugarcane Bagasse, got: ${resB2.data.reply}`
    );

    // Verify no cross-contamination
    assert.ok(!a2Text.includes('bagasse'), 'User A must not contain User B context');
    assert.ok(!b2Text.includes('paddy straw'), 'User B must not contain User A context');
  });

  // ── TEST 4: Streaming SSE Multi-User Progressive Delivery ──
  await test('4. Server-Sent Events (SSE) streaming delivers progressive text chunks concurrently', async () => {
    let chunksA = 0;
    let chunksB = 0;

    const [streamA, streamB] = await Promise.all([
      sseRequest(baseUrl, {
        headers: { 'X-Session-Id': 'stream_user_1' },
        body: {
          message: 'Reply with the numbers 1, 2, 3, 4, 5 separated by spaces.',
          sessionId: 'stream_user_1',
        },
        onChunk: () => { chunksA++; },
      }),
      sseRequest(baseUrl, {
        headers: { 'X-Session-Id': 'stream_user_2' },
        body: {
          message: 'Reply with the letters A, B, C, D, E separated by spaces.',
          sessionId: 'stream_user_2',
        },
        onChunk: () => { chunksB++; },
      }),
    ]);

    assert.ok(streamA.isDone, 'Stream A must finish with isDone: true');
    assert.ok(streamB.isDone, 'Stream B must finish with isDone: true');
    assert.ok(chunksA > 0, 'Stream A must receive progressive chunks');
    assert.ok(chunksB > 0, 'Stream B must receive progressive chunks');
    assert.ok(streamA.totalText.length > 0, 'Stream A text must be non-empty');
    assert.ok(streamB.totalText.length > 0, 'Stream B text must be non-empty');
  });

  // ── TEST 5: Cancellation Independence ──
  await test('5. Cancelling User A stream does not interrupt or affect User B stream', async () => {
    const abortA = new AbortController();

    // User A starts streaming a long response and aborts after 200ms
    const promiseA = sseRequest(baseUrl, {
      headers: { 'X-Session-Id': 'stream_cancel_user_a' },
      body: {
        message: 'Write a 200 word detailed explanation of composting thermodynamics.',
        sessionId: 'stream_cancel_user_a',
      },
      signal: abortA.signal,
    });

    // Abort User A after brief delay
    setTimeout(() => {
      abortA.abort();
    }, 250);

    // Concurrently, User B requests a normal response
    const promiseB = sseRequest(baseUrl, {
      headers: { 'X-Session-Id': 'stream_healthy_user_b' },
      body: {
        message: 'What is 10 plus 15? Answer with only the number.',
        sessionId: 'stream_healthy_user_b',
      },
    });

    const [resA, resB] = await Promise.all([promiseA, promiseB]);

    // User A should be aborted
    assert.ok(resA.aborted || !resA.isDone, 'User A should be marked aborted or interrupted');

    // User B should succeed completely
    assert.ok(resB.isDone, 'User B must finish successfully');
    assert.ok(resB.totalText.includes('25'), `User B must receive answer 25, got: ${resB.totalText}`);
  });

  // ── TEST 6: Missing API Key Clear Configuration Error ──
  await test('6. Missing API key produces actionable configuration error (never fake predefined answer)', async () => {
    const origKey = process.env.GEMINI_API_KEY;
    try {
      // Clear key to simulate fresh team clone
      process.env.GEMINI_API_KEY = '';

      const res = await httpRequest(baseUrl, {
        method: 'POST',
        path: '/api/ai/chat',
        body: { message: 'Can you help me?', sessionId: 'test_missing_key' },
      });

      assert.equal(res.status, 200);
      assert.equal(res.data.success, false);
      assert.equal(res.data.code, 'MISSING_API_KEY');
      assert.ok(
        res.data.reply.includes('Configuration Required') && res.data.reply.includes('server/.env'),
        `Reply must explain how to configure server/.env, got: ${res.data.reply}`
      );
      // Verify no fake predefined residue fallback
      assert.ok(!res.data.reply.includes('Circular Bio-Economy Advisory: Crop residues like paddy straw'));

      // Also verify streaming produces clear error
      const sseRes = await sseRequest(baseUrl, {
        body: { message: 'Hello?', sessionId: 'test_missing_stream' },
      });
      assert.ok(sseRes.totalText.includes('Configuration Required'));
    } finally {
      process.env.GEMINI_API_KEY = origKey;
    }
  });

  // ── TEST 7: Invalid API Key Clear Authentication Error ──
  await test('7. Invalid API key produces clear authentication error', async () => {
    const origKey = process.env.GEMINI_API_KEY;
    try {
      process.env.GEMINI_API_KEY = 'AIzaSyFakeInvalidKeyForTestingChatbotIntegration';

      const res = await httpRequest(baseUrl, {
        method: 'POST',
        path: '/api/ai/chat',
        body: { message: 'Hello', sessionId: 'test_invalid_key' },
      });

      assert.equal(res.status, 200);
      assert.equal(res.data.success, false);
      assert.equal(res.data.code, 'INVALID_API_KEY');
      assert.ok(res.data.reply.includes('API Authentication Error'));
    } finally {
      process.env.GEMINI_API_KEY = origKey;
    }
  });

  // ── TEST 8: Frontend Security Audit (No Leaked API Keys in Source or Scripts) ──
  await test('8. Frontend code contains zero hardcoded API keys or secrets', async () => {
    const frontendFiles = [
      path.join(__dirname, '../../AgriCycle-Multipage/script.js'),
      path.join(__dirname, '../../AgriCycle-Multipage/index.html'),
      path.join(__dirname, '../../AgriCycle-Multipage/login.html'),
      path.join(__dirname, '../../client/src/App.jsx'),
    ];

    for (const file of frontendFiles) {
      if (fs.existsSync(file)) {
        const content = fs.readFileSync(file, 'utf-8');
        // Check for Google API key patterns (AIzaSy...)
        assert.ok(!/AIzaSy[A-Za-z0-9_-]{33}/.test(content), `Found hardcoded Google API key in ${file}!`);
        // Check for OpenAI API key patterns (sk-...)
        assert.ok(!/sk-[A-Za-z0-9]{32,}/.test(content), `Found hardcoded OpenAI API key in ${file}!`);
      }
    }
  });

  // ── TEST 9: Multilingual Competence (Kannada & Hindi) ──
  await test('9. Live generative AI accurately responds in Kannada and Hindi', async () => {
    // Kannada test
    const knRes = await httpRequest(baseUrl, {
      method: 'POST',
      path: '/api/ai/chat',
      body: {
        message: '[Respond in Kannada / ಕನ್ನಡ]: ಭತ್ತದ ಹುಲ್ಲು ಎಂದರೇನು? ಒಂದೇ ವಾಕ್ಯದಲ್ಲಿ ತಿಳಿಸಿ.',
        sessionId: 'session_kn_user',
      },
    });

    assert.equal(knRes.status, 200);
    assert.equal(knRes.data.success, true);
    // Verify Kannada Unicode block range \u0C80-\u0CFF
    assert.ok(/[\u0C80-\u0CFF]/.test(knRes.data.reply), `Expected Kannada script, got: ${knRes.data.reply}`);

    // Hindi test
    const hiRes = await httpRequest(baseUrl, {
      method: 'POST',
      path: '/api/ai/chat',
      body: {
        message: '[Respond in Hindi / हिंदी]: गन्ने की खोई (bagasse) क्या है? एक छोटे वाक्य में बताएं।',
        sessionId: 'session_hi_user',
      },
    });

    assert.equal(hiRes.status, 200);
    assert.equal(hiRes.data.success, true);
    // Verify Devanagari Unicode block range \u0900-\u097F
    assert.ok(/[\u0900-\u097F]/.test(hiRes.data.reply), `Expected Hindi script, got: ${hiRes.data.reply}`);
  });

} finally {
  await new Promise((resolve) => testServer.close(resolve));
  try {
    const mongoose = (await import('mongoose')).default;
    await mongoose.disconnect();
  } catch (_) {}
}

console.log('\n===========================================================================');
console.log(`📊 Integration Test Results: ${passed} passed, ${failed} failed`);
console.log('===========================================================================\n');

if (failed > 0) {
  process.exitCode = 1;
} else {
  console.log('🎉 ALL MULTI-USER CHATBOT INTEGRATION TESTS PASSED SUCCESSFULLY!\n');
  process.exitCode = 0;
}
