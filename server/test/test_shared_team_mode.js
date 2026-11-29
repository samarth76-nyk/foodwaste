/**
 * ==============================================================================
 * AgriCycle Shared Team Service Mode - Consolidated Multi-User Simulation Test
 * ==============================================================================
 *
 * Verifies that multiple team members can concurrently use the AgriCycle AI chatbot
 * connected to a shared backend:
 * 1. Both team members can access and chat with the AI.
 * 2. Both receive genuine live Gemini responses without individual API keys.
 * 3. Conversation histories remain strictly isolated between users.
 * 4. Real-time progressive SSE streaming works concurrently.
 * 5. Stream cancellation (stop generation) works independently without affecting peers.
 * 6. No Gemini API key or secret is ever exposed in client code or network payloads.
 * 7. Markdown formatter renders code cleanly with zero INLINE_CODE_0 or CODE_BLOCK_0.
 */

import http from 'http';
import assert from 'assert/strict';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load shared backend environment
dotenv.config({ path: path.join(__dirname, '../.env') });

const appModule = await import('../src/server.js');
const app = appModule.default;

let passed = 0;
let failed = 0;

async function test(name, fn) {
  process.stdout.write(`  ⏳ ${name}... `);
  try {
    await fn();
    console.log(`\x1b[32m✓ PASS\x1b[0m`);
    passed++;
  } catch (err) {
    console.log(`\x1b[31m✗ FAIL\x1b[0m`);
    console.error(`     Error: ${err.message}`);
    failed++;
  }
}

// Helper: HTTP request
function httpRequest(serverUrl, { method = 'GET', path: reqPath = '/', headers = {}, body = null, timeoutMs = 35000 }) {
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
    };

    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        let json = null;
        try {
          json = JSON.parse(data);
        } catch (_) {}
        resolve({ status: res.statusCode, headers: res.headers, rawBody: data, data: json });
      });
    });

    req.setTimeout(timeoutMs, () => {
      req.destroy(new Error(`HTTP request to ${reqPath} timed out after ${timeoutMs}ms`));
    });

    req.on('error', reject);
    if (postData) req.write(postData);
    req.end();
  });
}

// Helper: SSE stream request
function sseRequest(serverUrl, { reqPath = '/api/ai/chat/stream', headers = {}, body = {}, signal = null, onChunk = null, timeoutMs = 35000 }) {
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
    let chunksCount = 0;
    let rawData = '';

    const req = http.request(options, (res) => {
      let buffer = '';

      res.on('data', (chunk) => {
        const str = chunk.toString('utf-8');
        rawData += str;
        buffer += str;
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
                  chunksCount++;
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
        resolve({ totalText, isDone, chunksCount, rawData, statusCode: res.statusCode });
      });
    });

    req.setTimeout(timeoutMs, () => {
      req.destroy(new Error(`SSE stream to ${reqPath} timed out after ${timeoutMs}ms`));
    });

    req.on('error', (err) => {
      if (err.name === 'AbortError' || signal?.aborted) {
        resolve({ totalText, isDone: false, chunksCount, aborted: true, rawData });
      } else {
        reject(err);
      }
    });

    req.write(postData);
    req.end();
  });
}

console.log('\n===========================================================================');
console.log('🌐 AGRICYCLE: SHARED TEAM SERVICE MODE - CONSOLIDATED SIMULATION TEST');
console.log('===========================================================================\n');

// Start Shared Backend on ephemeral port
const testServer = http.createServer(app);
await new Promise((resolve) => testServer.listen(0, '127.0.0.1', resolve));
const { port } = testServer.address();
const sharedBackendUrl = `http://127.0.0.1:${port}`;
console.log(`📡 Shared Backend Gateway running on ${sharedBackendUrl}`);
console.log(`👥 Simulating Team Member 1 (Thanush) and Team Member 2 (Tanisha)\n`);

const capturedPayloads = [];

try {
  // ── TEST 1: Both Team Members Check Shared Health (Zero Individual Key Needed) ──
  await test('1. Both team members query shared backend health and confirm AI readiness', async () => {
    // Teammate 1 (Thanush) checks health with no client API key
    const resA = await httpRequest(sharedBackendUrl, {
      path: '/api/ai/health',
      headers: { 'X-Session-Id': 'sess_thanush_001' }
    });
    // Teammate 2 (Tanisha) checks health with no client API key
    const resB = await httpRequest(sharedBackendUrl, {
      path: '/api/ai/health',
      headers: { 'X-Session-Id': 'sess_tanisha_002' }
    });

    capturedPayloads.push(resA.rawBody, resB.rawBody);

    assert.equal(resA.status, 200);
    assert.equal(resB.status, 200);
    assert.equal(resA.data.gemini_configured, true, 'Shared backend must have Gemini configured');
    assert.equal(resB.data.gemini_configured, true, 'Shared backend must have Gemini configured');
    assert.equal(resA.data.status, 'ready');
    assert.equal(resB.data.status, 'ready');
  });

  // ── TEST 2: Both Team Members Send Messages & Receive Live AI Responses ──
  await test('2. Both team members send independent queries and receive genuine AI responses', async () => {
    const promptThanush = 'In one short sentence, what is the primary use of paddy straw?';
    const promptTanisha = 'In one short sentence, what is the primary use of sugarcane bagasse?';

    const [replyThanush, replyTanisha] = await Promise.all([
      httpRequest(sharedBackendUrl, {
        method: 'POST',
        path: '/api/ai/chat',
        headers: { 'X-Session-Id': 'sess_thanush_001' },
        body: { message: promptThanush, sessionId: 'sess_thanush_001' }
      }),
      httpRequest(sharedBackendUrl, {
        method: 'POST',
        path: '/api/ai/chat',
        headers: { 'X-Session-Id': 'sess_tanisha_002' },
        body: { message: promptTanisha, sessionId: 'sess_tanisha_002' }
      })
    ]);

    capturedPayloads.push(replyThanush.rawBody, replyTanisha.rawBody);

    assert.equal(replyThanush.status, 200);
    assert.equal(replyTanisha.status, 200);
    assert.equal(replyThanush.data.success, true);
    assert.equal(replyTanisha.data.success, true);

    const txtA = replyThanush.data.reply.toLowerCase();
    const txtB = replyTanisha.data.reply.toLowerCase();

    assert.ok(
      txtA.includes('straw') || txtA.includes('paddy') || txtA.includes('mushroom') || txtA.includes('mulch') || txtA.includes('fodder'),
      `Thanush reply should discuss straw, got: ${replyThanush.data.reply}`
    );
    assert.ok(
      txtB.includes('bagasse') || txtB.includes('sugarcane') || txtB.includes('sugar') || txtB.includes('fuel') || txtB.includes('paper'),
      `Tanisha reply should discuss bagasse, got: ${replyTanisha.data.reply}`
    );
  });

  // ── TEST 3: Multi-Turn Conversation Isolation (Zero Cross-Talk) ──
  await test('3. Multi-turn conversation context is isolated per team member session', async () => {
    const [followUpA, followUpB] = await Promise.all([
      httpRequest(sharedBackendUrl, {
        method: 'POST',
        path: '/api/ai/chat',
        headers: { 'X-Session-Id': 'sess_thanush_001' },
        body: {
          message: 'State only the name of the material we discussed previously.',
          history: [
            { role: 'user', content: 'What is the primary use of paddy straw?' },
            { role: 'assistant', content: 'Paddy straw is primarily used for mushroom farming and biomass fuel.' }
          ],
          sessionId: 'sess_thanush_001'
        }
      }),
      httpRequest(sharedBackendUrl, {
        method: 'POST',
        path: '/api/ai/chat',
        headers: { 'X-Session-Id': 'sess_tanisha_002' },
        body: {
          message: 'State only the name of the material we discussed previously.',
          history: [
            { role: 'user', content: 'What is the primary use of sugarcane bagasse?' },
            { role: 'assistant', content: 'Sugarcane bagasse is primarily used for cogeneration power and paper pulp.' }
          ],
          sessionId: 'sess_tanisha_002'
        }
      })
    ]);

    capturedPayloads.push(followUpA.rawBody, followUpB.rawBody);

    assert.equal(followUpA.status, 200);
    assert.equal(followUpB.status, 200);

    const ansA = followUpA.data.reply.toLowerCase();
    const ansB = followUpB.data.reply.toLowerCase();

    assert.ok(ansA.includes('paddy') || ansA.includes('straw'), `Thanush context should be Paddy Straw, got: ${ansA}`);
    assert.ok(ansB.includes('bagasse') || ansB.includes('sugarcane'), `Tanisha context should be Sugarcane Bagasse, got: ${ansB}`);
    assert.ok(!ansA.includes('bagasse'), 'Thanush must never receive Tanisha context');
    assert.ok(!ansB.includes('paddy straw'), 'Tanisha must never receive Thanush context');
  });

  // ── TEST 4: Real-Time Progressive SSE Streaming ──
  await test('4. Server-Sent Events (SSE) progressive streaming delivers chunks in real-time', async () => {
    let chunksCount = 0;
    const streamRes = await sseRequest(sharedBackendUrl, {
      headers: { 'X-Session-Id': 'sess_tanisha_002' },
      body: {
        message: 'Reply with the numbers 1, 2, 3, 4, 5 separated by spaces.',
        sessionId: 'sess_tanisha_002'
      },
      onChunk: () => { chunksCount++; }
    });

    capturedPayloads.push(streamRes.rawData);

    assert.ok(streamRes.isDone, 'Stream must finish with isDone: true');
    assert.ok(chunksCount > 0, 'Stream must deliver progressive chunks');
    assert.ok(streamRes.totalText.length > 0, 'Stream text must not be empty');
  });

  // ── TEST 5: Independent Stream Cancellation (Stop Generation) ──
  await test('5. Cancelling one team member stream does not affect another team member', async () => {
    const abortControllerA = new AbortController();

    // Thanush starts a long response and cancels after 200ms
    const promiseA = sseRequest(sharedBackendUrl, {
      headers: { 'X-Session-Id': 'sess_cancel_thanush' },
      body: {
        message: 'Write a 200-word essay about soil nitrogen fixation dynamics.',
        sessionId: 'sess_cancel_thanush'
      },
      signal: abortControllerA.signal
    });

    setTimeout(() => { abortControllerA.abort(); }, 200);

    // Concurrently, Tanisha requests a simple math calculation
    const promiseB = sseRequest(sharedBackendUrl, {
      headers: { 'X-Session-Id': 'sess_healthy_tanisha' },
      body: {
        message: 'What is 35 plus 45? Reply with only the number.',
        sessionId: 'sess_healthy_tanisha'
      }
    });

    const [resA, resB] = await Promise.all([promiseA, promiseB]);

    capturedPayloads.push(resA.rawData || '', resB.rawData || '');

    assert.ok(resA.aborted || !resA.isDone, 'Thanush stream should be aborted');
    assert.ok(resB.isDone, 'Tanisha stream must finish cleanly');
    assert.ok(resB.totalText.includes('80'), `Tanisha must receive answer 80, got: ${resB.totalText}`);
  });

  // ── TEST 6: Zero Secret Exposure (Frontend & Network Payloads) ──
  await test('6. No API keys or server secrets are exposed in client code or network payloads', async () => {
    const apiKey = (process.env.GEMINI_API_KEY || '').trim();
    assert.ok(apiKey.length > 10, 'GEMINI_API_KEY must exist in server environment for this test');

    // 1. Verify API key is NOT leaked in any network response payload or header
    for (const payload of capturedPayloads) {
      if (typeof payload === 'string' && payload.length > 0) {
        assert.ok(!payload.includes(apiKey), 'Network response leaked GEMINI_API_KEY secret!');
      }
    }

    // 2. Verify frontend code contains zero hardcoded API keys
    const frontendDir = path.join(__dirname, '../../AgriCycle-Multipage');
    const files = ['config.js', 'script.js', 'index.html', 'login.html'];
    for (const f of files) {
      const fullPath = path.join(frontendDir, f);
      if (fs.existsSync(fullPath)) {
        const content = fs.readFileSync(fullPath, 'utf-8');
        assert.ok(!content.includes(apiKey), `Frontend file ${f} contains real GEMINI_API_KEY!`);
        assert.ok(!/AIzaSy[A-Za-z0-9_-]{33}/.test(content), `Frontend file ${f} has hardcoded Google API key pattern!`);
      }
    }
  });

  // ── TEST 7: Markdown Formatter Fix (Zero INLINE_CODE_0 or CODE_BLOCK_0) ──
  await test('7. Markdown formatting renders code blocks and inline code with zero placeholder artifacts', async () => {
    const configMarkdownSample = `⚠️ **AI Configuration Required**
1. Open \`server/.env\` on your computer.
2. Add your Gemini API key:
\`\`\`bash
GEMINI_API_KEY=my_test_key_123
GEMINI_MODEL=gemini-3-flash-preview
\`\`\`
3. Restart: \`npm start\`.`;

    // Replicate script.js formatChatMarkdown logic
    function escapeHtml(str) {
      return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
    }

    const codeBlocks = [];
    let text = configMarkdownSample.replace(/```([a-zA-Z0-9_\-\+]*)\n?([\s\S]*?)```/g, (match, lang, code) => {
      const ph = `@@AGRI_CODE_BLOCK_${codeBlocks.length}@@`;
      codeBlocks.push({ lang: (lang || 'code').trim(), code: code.trim() });
      return ph;
    });

    text = escapeHtml(text);

    const inlineCodes = [];
    text = text.replace(/`([^`\n]+)`/g, (match, code) => {
      const ph = `@@AGRI_INLINE_CODE_${inlineCodes.length}@@`;
      inlineCodes.push(code);
      return ph;
    });

    text = text.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
    text = text.replace(/__(.*?)__/g, '<strong>$1</strong>');

    inlineCodes.forEach((ic, idx) => {
      text = text.replaceAll(`@@AGRI_INLINE_CODE_${idx}@@`, `<code>${escapeHtml(ic)}</code>`);
    });

    codeBlocks.forEach((cb, idx) => {
      const ph = `@@AGRI_CODE_BLOCK_${idx}@@`;
      const escaped = escapeHtml(cb.code);
      const blockHtml = `<div class="code-block-wrap"><pre><code>${escaped}</code></pre></div>`;
      text = text.replaceAll(ph, blockHtml);
    });

    // Assert that placeholder artifacts are NOT present
    assert.ok(!text.includes('INLINE_CODE_'), 'Rendered text must not contain INLINE_CODE_ placeholder');
    assert.ok(!text.includes('CODE_BLOCK_'), 'Rendered text must not contain CODE_BLOCK_ placeholder');
    assert.ok(text.includes('<code>server/.env</code>'), 'Inline code must be rendered as <code> tag');
    assert.ok(text.includes('<code>npm start</code>'), 'Inline code must be rendered as <code> tag');
    assert.ok(text.includes('GEMINI_API_KEY=my_test_key_123'), 'Code block content must be preserved');
  });

} finally {
  await new Promise((resolve) => testServer.close(resolve));
  try {
    const mongoose = (await import('mongoose')).default;
    await mongoose.disconnect();
  } catch (_) {}
}

console.log('\n===========================================================================');
console.log(`📊 Consolidated Simulation Results: ${passed} passed, ${failed} failed`);
console.log('===========================================================================\n');

if (failed > 0) {
  process.exitCode = 1;
} else {
  console.log('🎉 ALL SHARED TEAM SERVICE SIMULATION TESTS PASSED CLEANLY!\n');
  process.exitCode = 0;
}
