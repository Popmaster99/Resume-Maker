(function (global) {
  "use strict";

  const STORAGE_KEY = "resumeiq:llm";
  const TEMPERATURE = 0.3;
  const TIMEOUT_MS = 30000;
  const MAX_ATTEMPTS = 2;

  const JSON_ONLY = "\n\nRespond with a single valid JSON value and nothing else: no markdown, no code fences, no commentary.";

  class LLMError extends Error {
    constructor(code, message) {
      super(message);
      this.name = "LLMError";
      this.code = code;
    }
  }

  const PROVIDERS = {
    gemini: {
      label: "Google Gemini",
      keyUrl: "https://aistudio.google.com/apikey",
      model: "gemini-2.5-flash",
      buildRequest(key, system, user) {
        return {
          url: "https://generativelanguage.googleapis.com/v1beta/models/" + PROVIDERS.gemini.model + ":generateContent",
          headers: { "Content-Type": "application/json", "x-goog-api-key": key },
          body: {
            systemInstruction: { parts: [{ text: system }] },
            contents: [{ role: "user", parts: [{ text: user }] }],
            generationConfig: { temperature: TEMPERATURE, responseMimeType: "application/json" },
          },
        };
      },
      readText(data) {
        const candidate = data && data.candidates && data.candidates[0];
        if (!candidate) {
          throw new LLMError("provider", "Gemini didn't return an answer (the request may have been blocked). Try rephrasing and run it again.");
        }
        const parts = (candidate.content && candidate.content.parts) || [];
        return parts.map((part) => part.text || "").join("");
      },
      looksLikeBadKey: (status, message) => status === 400 && /api key/i.test(message) && /(not valid|invalid|expired)/i.test(message),
    },

    groq: {
      label: "Groq",
      keyUrl: "https://console.groq.com/keys",
      model: "llama-3.3-70b-versatile",
      buildRequest(key, system, user) {
        return {
          url: "https://api.groq.com/openai/v1/chat/completions",
          headers: { "Content-Type": "application/json", Authorization: "Bearer " + key },
          body: {
            model: PROVIDERS.groq.model,
            messages: [{ role: "system", content: system }, { role: "user", content: user }],
            temperature: TEMPERATURE,
            response_format: { type: "json_object" },
          },
        };
      },
      readText(data) {
        const choice = data && data.choices && data.choices[0];
        return (choice && choice.message && choice.message.content) || "";
      },
      looksLikeBadKey: () => false,
    },
  };

  const emptyConfig = () => ({ provider: "gemini", keys: { gemini: "", groq: "" } });

  function getConfig() {
    const config = emptyConfig();
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
      if (saved && PROVIDERS[saved.provider]) config.provider = saved.provider;
      Object.keys(PROVIDERS).forEach((id) => {
        const key = saved && saved.keys && saved.keys[id];
        if (typeof key === "string") config.keys[id] = key.trim();
      });
    } catch (e) {}
    return config;
  }

  function saveConfig(config) {
    const clean = emptyConfig();
    if (PROVIDERS[config.provider]) clean.provider = config.provider;
    Object.keys(PROVIDERS).forEach((id) => {
      clean.keys[id] = String((config.keys && config.keys[id]) || "").trim();
    });
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(clean));
      return true;
    } catch (e) {
      return false;
    }
  }

  function errorForResponse(provider, status, payload) {
    const detail = (payload && payload.error && payload.error.message) || "";
    if (status === 401 || status === 403 || provider.looksLikeBadKey(status, detail)) {
      return new LLMError("invalid_key", provider.label + " didn't accept this API key. Check that you copied all of it, then try again.");
    }
    if (status === 429) {
      return new LLMError("rate_limit", "You've hit " + provider.label + "'s free limit for now. Please try again in a minute.");
    }
    if (status >= 500) {
      return new LLMError("provider", provider.label + " is having trouble right now. Please try again shortly.");
    }
    return new LLMError("provider", provider.label + " couldn't process the request" + (detail ? ": " + detail.slice(0, 200) : " (error " + status + ")."));
  }

  async function callProvider(provider, key, system, user) {
    const request = provider.buildRequest(key, system + JSON_ONLY, user);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

    let response;
    try {
      response = await fetch(request.url, {
        method: "POST",
        headers: request.headers,
        body: JSON.stringify(request.body),
        signal: controller.signal,
      });
    } catch (error) {
      const timedOut = error && error.name === "AbortError";
      throw new LLMError(
        "network",
        timedOut
          ? provider.label + " took too long to answer. Please try again."
          : "Couldn't reach " + provider.label + ". Check your internet connection and try again."
      );
    } finally {
      clearTimeout(timer);
    }

    let payload = null;
    try { payload = await response.json(); } catch (e) {}

    if (!response.ok) throw errorForResponse(provider, response.status, payload);
    if (!payload) throw new LLMError("provider", provider.label + " sent a reply we couldn't read. Please try again.");
    return provider.readText(payload);
  }

  function parseJSON(text) {
    let body = String(text || "").trim();
    const fenced = body.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
    if (fenced) body = fenced[1];
    try {
      return JSON.parse(body);
    } catch (firstError) {
      const start = body.search(/[[{]/);
      const end = Math.max(body.lastIndexOf("}"), body.lastIndexOf("]"));
      if (start === -1 || end <= start) throw firstError;
      return JSON.parse(body.slice(start, end + 1));
    }
  }

  async function run(providerId, key, system, user) {
    const provider = PROVIDERS[providerId];
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      const text = await callProvider(provider, key, system, user);
      try {
        return parseJSON(text);
      } catch (e) {
        if (attempt === MAX_ATTEMPTS) {
          throw new LLMError("bad_json", provider.label + " sent back an answer we couldn't read, even after a retry. Please try again.");
        }
      }
    }
  }

  async function generateJSON(systemPrompt, userPrompt) {
    const config = getConfig();
    const key = config.keys[config.provider];
    if (!key) {
      throw new LLMError("missing_key", "Add your free API key in Settings (the gear icon) to use this feature.");
    }
    return run(config.provider, key, String(systemPrompt || ""), String(userPrompt || ""));
  }

  async function testConnection(providerId, key) {
    if (!PROVIDERS[providerId]) throw new LLMError("provider", "Pick a provider first.");
    const trimmed = String(key || "").trim();
    if (!trimmed) throw new LLMError("missing_key", "Paste your API key first.");
    const reply = await run(providerId, trimmed, "You are a connection test.", 'Return exactly this JSON: {"ok": true}');
    if (!reply || reply.ok !== true) {
      throw new LLMError("provider", PROVIDERS[providerId].label + " answered, but not as expected. Please try again.");
    }
    return true;
  }

  global.LLM = {
    generateJSON,
    getConfig,
    saveConfig,
    testConnection,
    providers: Object.keys(PROVIDERS).map((id) => ({ id, label: PROVIDERS[id].label, keyUrl: PROVIDERS[id].keyUrl })),
    LLMError,
  };
})(window);
export const LLM = globalThis.LLM;
