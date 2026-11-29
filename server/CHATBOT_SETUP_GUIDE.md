# AgriCycle AI Chatbot: Shared Team Service & Deployment Guide

## 1. Overview & Architecture

The AgriCycle conversational AI operates on a secure, multi-user **Shared Team Service** architecture designed so that **every team member can clone and run the application without individually configuring a Gemini API key**:

```
[ Teammate 1 (Laptop) ]     [ Teammate 2 (Mobile / Browser) ]     [ Teammate 3 (VS Code) ]
           │                                 │                                │
           └─────────────────────────────────┼────────────────────────────────┘
                                             │ HTTP JSON & SSE (Header: X-Session-Id)
                                             ▼
                        [ Central Shared Backend Gateway (:5000 / Cloud) ]
                                             │
                        ┌────────────────────┴────────────────────┐
                        │ (Fast 1.5s timeout)                     │ (Primary Node LLM Gateway)
                        ▼                                         ▼
            [ Optional Python Microservice ]            [ Google Gemini API ]
                                                  (gemini-3-flash-preview, gemini-3.5-flash-lite)
```

### Core Architecture & Security Guarantees
1. **Zero Client Secrets**: The Google Gemini API key is stored exclusively as a server-side environment secret (`GEMINI_API_KEY`). It is never sent to browsers, exposed in JSON payloads, or stored in frontend storage.
2. **True Out-of-the-Box Collaboration**: The frontend comes pre-configured with `AgriCycle-Multipage/config.js`. When any team member clones the repo, their chatbot communicates directly with the shared backend—no Python setup or individual API key required.
3. **Session Isolation**: Each user/tab receives a unique session ID (`X-Session-Id`). Multi-turn conversation histories, active SSE streams, and stop generation requests are completely private and never cross-contaminate.
4. **No Placeholder Glitches**: Resolved markdown tokenizer issues. Code blocks and inline code render cleanly with syntax wrappers and a copy button—never displaying `INLINE_CODE_0` or `CODE_BLOCK_0`.
5. **Clean Connection Diagnostics**: If the shared backend is sleeping or unreachable, a clear connection notice is rendered with retry guidance, rather than a confusing local missing-key prompt.

---

## 2. Frontend Configuration (`AgriCycle-Multipage/config.js`)

Central configuration is declared in `AgriCycle-Multipage/config.js` and included on all HTML pages before `script.js`:

```javascript
window.AGRICYCLE_CONFIG = {
  // Production / Shared Team Backend URL
  SHARED_BACKEND_URL: "https://agricycle-backend-4sp5.onrender.com",

  // Set to true so team members automatically use the shared backend
  USE_SHARED_BACKEND: true,

  // Fallback local development backend URL
  LOCAL_BACKEND_URL: "http://localhost:5000",

  // Timeout for requests (in ms)
  REQUEST_TIMEOUT_MS: 35000,
};
```

### Priority Order for Backend URL Discovery
The frontend dynamically determines which backend to reach via `window.getAgriCycleApiBase()`:
1. `window.AGRICYCLE_API_BASE` (inline script override)
2. `localStorage.getItem("agricycle_backend_url")` (developer console override)
3. Same-origin (`""`) when running directly on the Express port (`5000`)
4. `AGRICYCLE_CONFIG.SHARED_BACKEND_URL` (when `USE_SHARED_BACKEND: true`)
5. Fallback: `http://localhost:5000`

---

## 3. Deployment Instructions: Hosting the Shared Backend

To provide a permanent 24/7 shared backend for all teammates, deploy the `server/` directory to Render, Railway, or any Docker host.

### Option 1: Render (Recommended - Free Tier)

1. **Sign Up / Log In**: Go to [render.com](https://render.com).
2. **Create New Web Service**:
   - Click **New +** &rarr; **Web Service**.
   - Connect your GitHub repository (`thanush-kunder/Agricycle` or your fork).
3. **Configure Service Settings**:
   - **Name**: `agricycle-backend`
   - **Root Directory**: `server`
   - **Environment**: `Node`
   - **Build Command**: `npm install`
   - **Start Command**: `npm start`
   - **Plan**: `Free`
4. **Configure Environment Secrets**:
   Under **Environment Variables**, add:
   | Key | Value | Note |
   | :--- | :--- | :--- |
   | `NODE_ENV` | `production` | Enables production optimizations |
   | `PORT` | `10000` | Render standard port |
   | `GEMINI_API_KEY` | `AIzaSy...` | Your secret Google AI Studio key |
   | `GEMINI_MODEL` | `gemini-3-flash-preview` | Primary active model |
   | `ALLOWED_ORIGINS` | `*` | Permits frontend requests from team devices |
5. **Deploy & Copy URL**:
   - Click **Deploy Web Service**.
   - Render will generate a public URL: `https://agricycle-backend-xxxx.onrender.com`.
6. **Update Frontend Config**:
   - Open `AgriCycle-Multipage/config.js` and set:
     ```javascript
     SHARED_BACKEND_URL: "https://agricycle-backend-xxxx.onrender.com",
     ```
   - Commit and push. Every team member who pulls will now automatically use the hosted shared AI backend!

---

### Option 2: Railway

1. Go to [railway.app](https://railway.app) and create a **New Project** &rarr; **Deploy from GitHub repo**.
2. Set the root directory to `/server`.
3. Add the variable: `GEMINI_API_KEY=your_key`.
4. Generate a public domain under **Settings** &rarr; **Networking**.
5. Paste the domain into `AgriCycle-Multipage/config.js`.

---

### Option 3: Docker Deployment

A production-ready [server/Dockerfile](Dockerfile) is included:
```bash
# Build container image
cd server
docker build -t agricycle-backend .

# Run container with environment secret
docker run -d -p 5000:5000 -e GEMINI_API_KEY="your_api_key_here" agricycle-backend
```

---

## 4. Verification & Testing

Three comprehensive test suites verify chatbot behavior, session isolation, and regression safety:

### 1. Consolidated Shared Team Simulation Test
Simulates two independent team members (Thanush and Tanisha) chatting concurrently with zero client-side keys:
```powershell
cd server
node test/test_shared_team_mode.js
```
**Results (7/7 Passed)**:
- Both users query health and confirm AI readiness without local keys.
- Both send independent queries and receive genuine AI responses.
- Multi-turn conversation context is strictly isolated per session.
- Real-time SSE progressive streaming works concurrently.
- Cancelling one stream does not interrupt another user.
- Zero secret exposure across network payloads and frontend code.
- Markdown renders code cleanly with zero `INLINE_CODE_0` or `CODE_BLOCK_0` placeholders.

### 2. Multi-User Integration Suite
```powershell
cd server
node test/test_shared_chatbot.js
```
**Results (9/9 Passed)**:
- Health check, multi-user concurrency, multi-turn isolation, SSE streaming, cancellation independence, missing key error, invalid key error, zero client secrets, and multilingual support (Kannada & Hindi).

### 3. Server Unit Test Suite
```powershell
cd server
npm test
```
**Results (17/17 Passed)**:
- All 17 core matching, proximity, listing, and AI specification tests pass cleanly.

---

## 5. Team Member Quick Reference

| Team Member Goal | What They Do | What Happens |
| :--- | :--- | :--- |
| **Normal Team Member (No setup)** | Pulls the repo and opens `index.html` (or runs VS Code Live Server). | Chatbot automatically talks to `SHARED_BACKEND_URL`. Fully interactive, no key or Python needed. |
| **Backend Developer (Working on server locally)** | Runs `cd server; npm start` and runs on port 5000. | Frontend automatically detects port 5000 and talks to local backend. |
| **Custom Remote URL** | Runs in browser console: `localStorage.setItem('agricycle_backend_url', 'http://192.168.1.X:5000')`. | Overrides backend target for custom LAN/Wi-Fi collaboration. |
