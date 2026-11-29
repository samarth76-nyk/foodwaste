/**
 * AgriCycle Shared Environment & Team Service Configuration
 * 
 * Supports two operational modes:
 * 1. SHARED TEAM SERVICE MODE (Default for all team members):
 *    All team members automatically connect to a central shared backend.
 *    No team member needs an individual Gemini API key, Python microservice, or local server.
 * 
 * 2. LOCALHOST MODE (For backend developers working locally):
 *    Can be enabled by setting USE_SHARED_BACKEND: false below, or by setting
 *    localStorage.setItem("agricycle_backend_url", "http://localhost:5000") in the browser console.
 */
(function() {
  window.AGRICYCLE_CONFIG = {
    // Shared hosted backend URL (Render, Railway, or team host)
    // Team members automatically communicate with this backend without configuring local keys
    SHARED_BACKEND_URL: "https://agricycle-backend-4sp5.onrender.com",

    // Set to true to automatically use SHARED_BACKEND_URL when not running on the local backend port (5000)
    USE_SHARED_BACKEND: true,

    // Local development backend URL
    LOCAL_BACKEND_URL: "http://localhost:5000",

    // Timeout for AI chat requests (in ms)
    REQUEST_TIMEOUT_MS: 35000,
  };

  // Provide early resolver function for pages/scripts loading in any order
  window.getAgriCycleApiBase = function() {
    // 1. Explicit developer override via window
    if (window.AGRICYCLE_API_BASE) {
      return String(window.AGRICYCLE_API_BASE).trim().replace(/\/+$/, "");
    }

    // 2. Explicit developer override via localStorage
    try {
      const stored = localStorage.getItem("agricycle_backend_url");
      if (stored && String(stored).trim()) {
        return String(stored).trim().replace(/\/+$/, "");
      }
    } catch (_) {}

    // 3. Same-origin when served directly by the Express backend on port 5000
    if (window.location.port === "5000") {
      return "";
    }

    // 4. Shared Team Backend from configuration
    const cfg = window.AGRICYCLE_CONFIG || {};
    if (cfg.USE_SHARED_BACKEND && cfg.SHARED_BACKEND_URL && cfg.SHARED_BACKEND_URL.startsWith("http")) {
      return String(cfg.SHARED_BACKEND_URL).trim().replace(/\/+$/, "");
    }

    // 5. If running on a production web host (not localhost/127.0.0.1) and same-origin API is available
    if (window.location.hostname && window.location.hostname !== "localhost" && window.location.hostname !== "127.0.0.1" && window.location.port === "") {
      return "";
    }

    // 6. Default fallback to local development server
    return cfg.LOCAL_BACKEND_URL || "http://localhost:5000";
  };
})();
