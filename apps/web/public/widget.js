(function () {
  "use strict";

  var scriptEl = document.currentScript;
  var globalCfg = window.RellumaWidgetConfig || {};
  var agentId =
    (scriptEl && scriptEl.getAttribute("data-agent-id")) || globalCfg.agentId;
  if (!agentId) return;

  var scriptOrigin = "";
  if (scriptEl && scriptEl.src) {
    try {
      scriptOrigin = new URL(scriptEl.src).origin;
    } catch {
      scriptOrigin = "";
    }
  }
  var host = (
    (scriptEl && scriptEl.getAttribute("data-host")) ||
    globalCfg.host ||
    scriptOrigin ||
    window.location.origin
  ).replace(/\/+$/, "");

  var convStorageKey = "relluma_conv_" + agentId;
  var tokenStorageKey = "relluma_tok_" + agentId;
  var visitorStorageKey = "relluma_vis_" + agentId;

  function randomVisitorId() {
    if (
      typeof window !== "undefined" &&
      window.crypto &&
      typeof window.crypto.randomUUID === "function"
    ) {
      return "vis_" + window.crypto.randomUUID().replaceAll("-", "");
    }
    return "vis_" + Math.random().toString(36).slice(2, 12);
  }

  function getOrCreateVisitorId() {
    try {
      var existing = window.localStorage.getItem(visitorStorageKey);
      if (existing) return existing;
      var created = randomVisitorId();
      window.localStorage.setItem(visitorStorageKey, created);
      return created;
    } catch {
      return randomVisitorId();
    }
  }

  function sanitizeColor(hex) {
    return typeof hex === "string" && /^#[0-9a-fA-F]{6}$/.test(hex)
      ? hex
      : "#2563eb";
  }

  var existingRoot = document.getElementById("relluma-widget-root");
  if (existingRoot) existingRoot.remove();

  var root = document.createElement("div");
  root.id = "relluma-widget-root";
  document.body.appendChild(root);

  var shadow = root.attachShadow({ mode: "open" });

  // Must match PUBLIC_MESSAGE_MAX_CHARS in packages/api chat/service.ts.
  var MAX_MESSAGE_CHARS = 4000;

  var state = {
    open: false,
    loading: false,
    overLimit: false,
    escalated: false,
    offline: typeof navigator !== "undefined" && !navigator.onLine,
    agent: null,
    conversationId: null,
    visitorToken: null,
    messages: [],
    lastMessageId: null,
  };

  try {
    state.conversationId = window.localStorage.getItem(convStorageKey);
    state.visitorToken = window.localStorage.getItem(tokenStorageKey);
  } catch {
    state.conversationId = null;
    state.visitorToken = null;
  }

  var styleEl = document.createElement("style");
  var wrapper = document.createElement("div");
  shadow.appendChild(styleEl);
  shadow.appendChild(wrapper);

  var launcherBtn = null;
  var dialogEl = null;
  var messagesEl = null;
  var inputEl = null;
  var sendBtn = null;
  var statusEl = null;
  var pollTimer = null;

  function clearStoredSession() {
    state.conversationId = null;
    state.visitorToken = null;
    state.lastMessageId = null;
    state.escalated = false;
    stopEscalationPoll();
    try {
      window.localStorage.removeItem(convStorageKey);
      window.localStorage.removeItem(tokenStorageKey);
    } catch {
      // Ignore storage write restriction.
    }
  }

  function stopEscalationPoll() {
    if (pollTimer !== null) {
      window.clearInterval(pollTimer);
      pollTimer = null;
    }
  }

  function syncEscalationPoll() {
    if (
      state.open &&
      state.escalated &&
      state.conversationId &&
      state.visitorToken
    ) {
      if (pollTimer === null) {
        pollTimer = window.setInterval(function () {
          void resumeHistory();
        }, 4000);
      }
    } else {
      stopEscalationPoll();
    }
  }

  function buildStyles(primaryColor, position) {
    var side = position === "bottom-left" ? "left:20px;" : "right:20px;";
    styleEl.textContent = [
      ":host{all:initial;font-family:system-ui,-apple-system,sans-serif;color:#0f172a;}",
      ".rw-wrap{position:fixed;bottom:20px;" +
        side +
        "z-index:2147483000;display:flex;flex-direction:column;align-items:" +
        (position === "bottom-left" ? "flex-start" : "flex-end") +
        ";gap:12px;}",
      ".rw-btn{height:52px;min-width:52px;padding:0 18px;border-radius:9999px;border:none;background:" +
        primaryColor +
        ";color:#fff;font-weight:600;font-size:14px;cursor:pointer;box-shadow:0 10px 25px rgba(15,23,42,.18);display:flex;align-items:center;gap:8px;}",
      ".rw-btn:focus-visible,.rw-close:focus-visible,.rw-send:focus-visible,.rw-chip:focus-visible,.rw-input:focus-visible{outline:2px solid " +
        primaryColor +
        ";outline-offset:2px;}",
      ".rw-panel{width:360px;max-width:calc(100vw - 32px);height:520px;max-height:calc(100vh - 104px);background:#fff;border:1px solid #e2e8f0;border-radius:16px;box-shadow:0 20px 45px rgba(15,23,42,.18);display:none;flex-direction:column;overflow:hidden;}",
      ".rw-panel.open{display:flex;}",
      ".rw-head{background:" +
        primaryColor +
        ";color:#fff;padding:14px 16px;display:flex;align-items:center;justify-content:space-between;gap:8px;}",
      ".rw-title{font-size:15px;font-weight:600;margin:0;}",
      ".rw-close{background:transparent;border:none;color:#fff;font-size:20px;line-height:1;cursor:pointer;padding:4px 8px;border-radius:6px;}",
      ".rw-status{background:#fef3c7;color:#92400e;font-size:12px;padding:6px 12px;display:none;}",
      ".rw-status.show{display:block;}",
      ".rw-msgs{flex:1;overflow-y:auto;padding:14px;display:flex;flex-direction:column;gap:10px;background:#f8fafc;}",
      ".rw-msg{max-width:85%;padding:10px 12px;border-radius:12px;font-size:14px;line-height:1.45;white-space:pre-wrap;word-break:break-word;}",
      ".rw-msg.user{align-self:flex-end;background:" +
        primaryColor +
        ";color:#fff;}",
      ".rw-msg.assistant,.rw-msg.agent{align-self:flex-start;background:#fff;border:1px solid #e2e8f0;color:#0f172a;}",
      ".rw-msg.human{align-self:flex-start;background:#ecfdf5;border:1px solid #a7f3d0;color:#065f46;}",
      ".rw-prompts{display:flex;flex-wrap:wrap;gap:6px;padding:0 14px 10px;background:#f8fafc;}",
      ".rw-chip{background:#fff;border:1px solid #cbd5e1;border-radius:9999px;padding:6px 10px;font-size:12px;cursor:pointer;color:#0f172a;}",
      ".rw-form{display:flex;gap:8px;padding:10px 12px;border-top:1px solid #e2e8f0;background:#fff;}",
      ".rw-input{flex:1;border:1px solid #cbd5e1;border-radius:10px;padding:8px 10px;font-size:14px;font-family:inherit;}",
      ".rw-send{background:" +
        primaryColor +
        ";color:#fff;border:none;border-radius:10px;padding:0 14px;font-size:14px;font-weight:600;cursor:pointer;}",
      ".rw-send:disabled{opacity:.5;cursor:not-allowed;}",
      ".rw-foot{text-align:center;font-size:11px;color:#64748b;padding:4px 8px 8px;background:#fff;}",
    ].join("");
  }

  function createBubbleElement(m) {
    var bubble = document.createElement("div");
    bubble.className = "rw-msg " + (m.role || "assistant");
    bubble.textContent = m.content || "";
    return bubble;
  }

  function renderMessages() {
    if (!messagesEl) return;
    messagesEl.textContent = "";
    for (var i = 0; i < state.messages.length; i++) {
      messagesEl.appendChild(createBubbleElement(state.messages[i]));
    }
    messagesEl.scrollTop = messagesEl.scrollHeight;
  }

  function updateStatusBanner() {
    if (!statusEl) return;
    if (state.overLimit) {
      statusEl.textContent =
        "Message is too long. The limit is " +
        MAX_MESSAGE_CHARS +
        " characters.";
      statusEl.className = "rw-status show";
    } else if (state.offline) {
      statusEl.textContent =
        "You appear offline. Reconnecting automatically when back online.";
      statusEl.className = "rw-status show";
    } else if (state.escalated) {
      statusEl.textContent =
        "Connected with human support. Replies sync here automatically.";
      statusEl.className = "rw-status show";
    } else {
      statusEl.textContent = "";
      statusEl.className = "rw-status";
    }
  }

  function togglePanel(open) {
    state.open = open;
    if (dialogEl) {
      dialogEl.className = open ? "rw-panel open" : "rw-panel";
    }
    if (launcherBtn) {
      launcherBtn.setAttribute("aria-expanded", open ? "true" : "false");
    }
    if (open) {
      if (state.conversationId && state.visitorToken) {
        void resumeHistory();
      }
      syncEscalationPoll();
      if (inputEl) inputEl.focus();
    } else {
      stopEscalationPoll();
      if (launcherBtn) launcherBtn.focus();
    }
  }

  async function resumeHistory() {
    if (!state.conversationId || !state.visitorToken || state.offline) return;
    try {
      var query = state.lastMessageId
        ? "?afterMessageId=" + encodeURIComponent(state.lastMessageId)
        : "";
      var res = await fetch(
        host +
          "/api/widget/" +
          encodeURIComponent(agentId) +
          "/conversations/" +
          encodeURIComponent(state.conversationId) +
          "/messages" +
          query,
        {
          headers: { "X-Visitor-Token": state.visitorToken },
        },
      );
      if (res.status === 404 || res.status === 401) {
        clearStoredSession();
        state.messages = [];
        renderMessages();
        updateStatusBanner();
        return;
      }
      if (!res.ok) return;
      var data = await res.json();
      if (!data || !Array.isArray(data.messages)) return;

      state.escalated = data.status === "escalated";
      updateStatusBanner();
      syncEscalationPoll();

      var persisted = [];
      var seenIds = {};
      for (var j = 0; j < state.messages.length; j++) {
        if (state.messages[j].id) {
          seenIds[state.messages[j].id] = true;
          persisted.push(state.messages[j]);
        }
      }

      for (var i = 0; i < data.messages.length; i++) {
        var msg = data.messages[i];
        if (seenIds[msg.id]) continue;
        seenIds[msg.id] = true;
        persisted.push({
          id: msg.id,
          role:
            msg.senderType === "visitor"
              ? "user"
              : msg.senderType === "human"
                ? "human"
                : "assistant",
          content: msg.content,
        });
        state.lastMessageId = msg.id;
      }

      state.messages = persisted;
      renderMessages();
    } catch {
      // Ignore transient reconnect failures; online handler retries.
    }
  }

  async function sendChatMessage(text) {
    var trimmed = (text || "").trim();
    if (!trimmed || state.loading || trimmed.length > MAX_MESSAGE_CHARS) return;

    var userEntry = { role: "user", content: trimmed };
    var assistantEntry = { role: "assistant", content: "" };
    // The server keeps the conversation history; send only the new turn.
    var payloadMessages = [{ role: "user", content: trimmed }];

    state.messages.push(userEntry);
    state.messages.push(assistantEntry);
    state.loading = true;
    if (sendBtn) sendBtn.disabled = true;

    var assistantBubble = null;
    if (messagesEl) {
      messagesEl.appendChild(createBubbleElement(userEntry));
      assistantBubble = createBubbleElement(assistantEntry);
      messagesEl.appendChild(assistantBubble);
      messagesEl.scrollTop = messagesEl.scrollHeight;
    }

    try {
      var headers = { "content-type": "application/json" };
      if (state.visitorToken) {
        headers["X-Visitor-Token"] = state.visitorToken;
      }

      var res = await fetch(
        host + "/api/widget/" + encodeURIComponent(agentId) + "/chat/stream",
        {
          method: "POST",
          headers: headers,
          body: JSON.stringify({
            conversationId: state.conversationId || undefined,
            visitorId: getOrCreateVisitorId(),
            channel: "widget",
            messages: payloadMessages,
          }),
        },
      );

      var headerConvId = res.headers.get("X-Conversation-Id");
      var headerToken = res.headers.get("X-Visitor-Token");
      if (headerConvId) {
        state.conversationId = headerConvId;
        try {
          window.localStorage.setItem(convStorageKey, headerConvId);
        } catch {
          // Ignore storage write restriction.
        }
      }
      if (headerToken) {
        state.visitorToken = headerToken;
        try {
          window.localStorage.setItem(tokenStorageKey, headerToken);
        } catch {
          // Ignore storage write restriction.
        }
      }
      if (res.headers.get("X-Escalated") === "true") {
        state.escalated = true;
        updateStatusBanner();
        syncEscalationPoll();
      }

      if (!res.ok || !res.body) {
        assistantEntry.content =
          "Unable to reach support right now. Please try again.";
        if (assistantBubble) {
          assistantBubble.textContent = assistantEntry.content;
        }
        return;
      }

      var reader = res.body.getReader();
      var decoder = new TextDecoder();
      var buffer = "";
      while (true) {
        var step = await reader.read();
        if (step.done) break;
        buffer += decoder.decode(step.value, { stream: true });
        var lines = buffer.split("\n");
        buffer = lines.pop() || "";
        for (var i = 0; i < lines.length; i++) {
          var line = lines[i].trim();
          if (!line.startsWith("data:")) continue;
          var jsonStr = line.slice(5).trim();
          if (!jsonStr || jsonStr === "[DONE]") continue;
          try {
            var evt = JSON.parse(jsonStr);
            if (
              evt &&
              evt.type === "text-delta" &&
              typeof evt.delta === "string"
            ) {
              assistantEntry.content += evt.delta;
              if (assistantBubble) {
                assistantBubble.textContent = assistantEntry.content;
                messagesEl.scrollTop = messagesEl.scrollHeight;
              }
            }
          } catch {
            // Skip non-JSON SSE keepalive lines.
          }
        }
      }
      await resumeHistory();
    } catch {
      assistantEntry.content =
        "Connection interrupted. Messages will sync when back online.";
      if (assistantBubble) {
        assistantBubble.textContent = assistantEntry.content;
      }
    } finally {
      state.loading = false;
      if (sendBtn) sendBtn.disabled = state.overLimit;
    }
  }

  function renderWidgetShell(agent) {
    var branding = agent.branding || {};
    var color = sanitizeColor(branding.primaryColor);
    var pos =
      branding.position === "bottom-left" ? "bottom-left" : "bottom-right";
    buildStyles(color, pos);

    wrapper.className = "rw-wrap";
    wrapper.textContent = "";

    dialogEl = document.createElement("section");
    dialogEl.id = "relluma-widget-panel";
    dialogEl.className = state.open ? "rw-panel open" : "rw-panel";
    dialogEl.setAttribute("role", "dialog");
    dialogEl.setAttribute("aria-label", agent.name || "Support chat");

    var head = document.createElement("header");
    head.className = "rw-head";
    var title = document.createElement("h2");
    title.className = "rw-title";
    title.textContent = agent.name || "Support";
    var closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "rw-close";
    closeBtn.setAttribute("aria-label", "Close support chat");
    closeBtn.textContent = "×";
    closeBtn.addEventListener("click", function () {
      togglePanel(false);
    });
    head.appendChild(title);
    head.appendChild(closeBtn);
    dialogEl.appendChild(head);

    statusEl = document.createElement("div");
    statusEl.className = "rw-status";
    statusEl.setAttribute("role", "status");
    statusEl.setAttribute("aria-live", "polite");
    dialogEl.appendChild(statusEl);
    updateStatusBanner();

    messagesEl = document.createElement("div");
    messagesEl.className = "rw-msgs";
    dialogEl.appendChild(messagesEl);

    if (
      Array.isArray(agent.suggestedPrompts) &&
      agent.suggestedPrompts.length
    ) {
      var promptsEl = document.createElement("div");
      promptsEl.className = "rw-prompts";
      for (var i = 0; i < agent.suggestedPrompts.length; i++) {
        (function (promptText) {
          var chip = document.createElement("button");
          chip.type = "button";
          chip.className = "rw-chip";
          chip.textContent = promptText;
          chip.addEventListener("click", function () {
            void sendChatMessage(promptText);
          });
          promptsEl.appendChild(chip);
        })(agent.suggestedPrompts[i]);
      }
      dialogEl.appendChild(promptsEl);
    }

    var form = document.createElement("form");
    form.className = "rw-form";
    inputEl = document.createElement("input");
    inputEl.type = "text";
    inputEl.className = "rw-input";
    inputEl.placeholder = "Ask a question...";
    inputEl.setAttribute("aria-label", "Message");
    sendBtn = document.createElement("button");
    sendBtn.type = "submit";
    sendBtn.className = "rw-send";
    sendBtn.textContent = "Send";
    inputEl.addEventListener("input", function () {
      var over = inputEl.value.trim().length > MAX_MESSAGE_CHARS;
      if (over === state.overLimit) return;
      state.overLimit = over;
      sendBtn.disabled = state.loading || over;
      updateStatusBanner();
    });
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      if (state.loading) return;
      var val = inputEl.value.trim();
      // Keep an over-limit draft editable instead of sending it.
      if (!val || val.length > MAX_MESSAGE_CHARS) return;
      inputEl.value = "";
      void sendChatMessage(val);
    });
    form.appendChild(inputEl);
    form.appendChild(sendBtn);
    dialogEl.appendChild(form);

    if (branding.showPoweredBy !== false) {
      var foot = document.createElement("div");
      foot.className = "rw-foot";
      foot.textContent = "Powered by Relluma";
      dialogEl.appendChild(foot);
    }

    launcherBtn = document.createElement("button");
    launcherBtn.type = "button";
    launcherBtn.className = "rw-btn";
    launcherBtn.setAttribute(
      "aria-label",
      "Open " + (agent.name || "support") + " chat",
    );
    launcherBtn.setAttribute("aria-controls", "relluma-widget-panel");
    launcherBtn.setAttribute("aria-expanded", state.open ? "true" : "false");
    launcherBtn.textContent = agent.name || "Chat";
    launcherBtn.addEventListener("click", function () {
      togglePanel(!state.open);
    });

    wrapper.appendChild(dialogEl);
    wrapper.appendChild(launcherBtn);
    renderMessages();
  }

  shadow.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && state.open) {
      togglePanel(false);
    }
  });

  window.addEventListener("offline", function () {
    state.offline = true;
    updateStatusBanner();
  });

  window.addEventListener("online", function () {
    state.offline = false;
    updateStatusBanner();
    void resumeHistory();
  });

  fetch(host + "/api/widget/" + encodeURIComponent(agentId) + "/config")
    .then(function (res) {
      if (!res.ok) throw new Error("Widget config unavailable");
      return res.json();
    })
    .then(function (data) {
      if (!data || !data.agent) return null;
      state.agent = data.agent;
      renderWidgetShell(data.agent);
      return data.agent;
    })
    .catch(function () {
      // Fail closed when origin is disallowed or agent is inactive.
    });
})();
