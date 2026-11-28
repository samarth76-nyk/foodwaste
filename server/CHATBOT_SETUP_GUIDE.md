# AgriCycle AI Chatbot: Team Setup & Architecture Guide

## 1. Overview & Architecture

The AgriCycle conversational chatbot operates on a secure, multi-user shared backend architecture:

```
[ Frontend (Browser / Teammate Client) ]
                 │
                 │ HTTP JSON / SSE (Header: X-Session-Id)
                 ▼
[ AgriCycle Express Backend Gateway (:5000) ]
       │                                  │
       │ (Fast failover: 1.5s timeout)     │ (Primary Node LLM Gateway)
       ▼                                  ▼
[ Optional Python AI (:8000) ]     [ Google Gemini Generative API ]
                                   (gemini-3-flash-preview / gemini-3.5-flash-lite)
```

### Key Security & Operational Guarantees
1. **Zero Client Secrets**: The Google Gemini API key is never sent to the browser, never written in frontend JavaScript, and never stored in localStorage/sessionStorage.
2. **Session Isolation**: Each user/tab receives a unique session ID (`X-Session-Id`). Multi-turn conversation histories, active streams, and cancellation contexts never leak between teammates.
3. **No Fake Responses**: Missing or invalid API keys return actionable diagnostic error messages explaining exactly how to configure the backend, rather than deceptive canned agricultural advice.
4. **Resilient Streaming**: Server-Sent Events (SSE) stream tokens progressively with client abort support (`res.on('close')`), ensuring that cancelling one stream never interrupts concurrent teammates.

---

## 2. Root Causes Identified & Fixed

During our investigation of the chatbot across fresh git clones, four primary root causes were diagnosed and resolved:

1. **Untracked Local Environment**: The Gemini API key existed exclusively in the original developer's untracked `.env` file. When teammates cloned the repository, no key existed, causing silent upstream failures.
2. **Sunset Gemini Model (HTTP 404)**: Earlier `.env.example` configurations specified `GEMINI_MODEL=gemini-1.5-flash` or `gemini-2.0-flash`. Google has retired these endpoints, resulting in `404 Not Found`. We upgraded default candidate models to active endpoints: `gemini-3-flash-preview`, `gemini-3.5-flash-lite`, and `gemini-2.5-flash`.
3. **Silent Error Fallbacks**: Previously, upstream failures and missing keys triggered `getFallbackAdvisory()`, emitting canned static crop advice. Developers could not tell whether the AI was working or broken. We replaced this with an upfront configuration validator (`isAIConfigured()`) returning HTTP 200 with code `MISSING_API_KEY` and explicit instructions.
4. **Hardcoded Localhost URLs**: Frontend files (`AgriCycle-Multipage/script.js`, `index.html`, `login.html`) hardcoded `http://localhost:5000`, breaking team members connecting over a local network or non-standard ports. We implemented `window.getAgriCycleApiBase()` supporting `window.AGRICYCLE_API_BASE` and `localStorage.getItem("agricycle_backend_url")`.
5. **Premature Socket Abort**: In streaming SSE, listening on `req.on('close')` aborted requests as soon as the POST body finished sending. We migrated connection tracking to `res.on('close')` guarded by `!res.writableEnded`.

---

## 3. Team Member Setup Options

Every teammate can choose either **Mode A** or **Mode B** depending on their preferences.

### Option A: Local Development Mode (Recommended for Full Autonomy)
*Each teammate runs the backend with their own free Google AI key.*

1. **Get a Free Gemini API Key**:
   - Visit [Google AI Studio](https://aistudio.google.com/app/apikey).
   - Click **Create API Key** (free tier supports 15 requests/minute).

2. **Configure `server/.env`**:
   ```bash
   cd server
   cp .env.example .env
   ```
   Add your API key inside `server/.env`:
   ```ini
   PORT=5000
   GEMINI_API_KEY=your_actual_gemini_api_key_here
   GEMINI_MODEL=gemini-3-flash-preview
   ```

3. **Start the Backend**:
   ```bash
   cd server
   npm install
   npm start
   ```

4. **Open the Application**:
   - The Express server automatically serves the frontend at: `http://localhost:5000`
   - Open `http://localhost:5000/chatbot.html` in your browser.

---

### Option B: Shared Team Service Mode (Zero-Config for Teammates)
*One teammate hosts the backend on their machine or local network IP; all other teammates connect to it without needing their own API keys.*

1. **Host Developer**:
   - Runs `server` on their machine (e.g., IP `192.168.1.50` or standard domain).
   - Backend CORS is pre-configured to allow connections from any local development port (`3000`, `5000`, `5173`, `5500`, LAN IPs).

2. **Teammate (Client)**:
   - Open your browser console on the AgriCycle frontend:
     ```javascript
     localStorage.setItem('agricycle_backend_url', 'http://192.168.1.50:5000');
     location.reload();
     ```
   - Alternatively, define in `index.html` or before `script.js`:
     ```html
     <script>window.AGRICYCLE_API_BASE = "http://192.168.1.50:5000";</script>
     ```
   - The frontend will route all chatbot, streaming, and verification requests to the shared backend.

---

## 4. Verification & Health Check Endpoints

### 1. Health & Configuration Status Check
Query the backend health endpoint from PowerShell or terminal:
```bash
curl http://localhost:5000/api/ai/health
```
**Expected Response**:
```json
{
  "success": true,
  "status": "ready",
  "gemini_configured": true,
  "active_model": "gemini-3-flash-preview",
  "active_sessions": 1,
  "streaming_supported": true
}
```

### 2. Run the Multi-User Chatbot Integration Suite
```bash
cd server
node test/test_shared_chatbot.js
```
**Verification Scope**:
- Health check metadata and metrics.
- Two independent users sending concurrent distinct queries with verified topic separation.
- Multi-turn conversation isolation (no cross-talk).
- Server-Sent Events (SSE) progressive token streaming.
- Client stream cancellation without impacting concurrent users.
- Missing API key error handling with clear configuration guide.
- Invalid API key authentication error handling.
- Zero client-side API key leaks across codebase.
- Multilingual generative accuracy in Kannada and Hindi.

### 3. Run General Server Unit Tests
```bash
cd server
npm test
```
All 17 server test suites pass cleanly.

---

## 5. Supported Chatbot Capabilities
- **Dual Identity**: General-purpose AI assistant (science, programming, general reasoning) + Agricultural Waste & Circular Bio-Economy Specialist (residue characteristics, pricing, off-takers, composting).
- **Multilingual**: Kannada (ಕನ್ನಡ), Hindi (हिंदी), and English with automatic language detection.
- **Interactive Controls**: Progressive streaming SSE, cancellation/stop generation, edit prior questions, retry/rerun prompts, copy to clipboard.
- **Document Analysis**: Upload and analyze agricultural spreadsheets, PDFs, or text documents (`POST /api/ai/document/analyze`).
