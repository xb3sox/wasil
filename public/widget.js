/**
 * Wasil AI — Website Chat Widget (واصل AI)
 * Embed: <script src="https://YOUR-DOMAIN/widget.js" data-agent="PUBLIC_ID" defer></script>
 * Optional: data-lang="ar"|"en" pre-selects the chrome language for the boot
 * render (default: navigator.language detection). The AGENT's language
 * (config.lang, derived server-side from defaultLanguage) ALWAYS wins once
 * the config lands — the conversation language is the agent's, not the host
 * page's (S1: an Arabic agent must never render English chrome, whatever
 * language the embedding page runs in).
 *
 * Security notes:
 * - Public identifier only — no secrets in the snippet.
 * - All model/agent resolution happens server-side.
 * - Rate limited + quota-enforced server-side.
 * - Sandboxed styles under #wasil-widget-root (no host page interference).
 * - All dynamic content is rendered with textContent (no HTML injection).
 */
(function () {
  "use strict";
  if (window.__wasilWidgetLoaded) return;
  window.__wasilWidgetLoaded = true;

  // Generation token: the host SPA bumps window.__wasilWidgetGen whenever the
  // page that requested the widget is mounted/unmounted. The requesting page
  // stamps ITS generation on the script tag (data-gen) — an async script that
  // executes late must compare that stamp against the CURRENT value; reading
  // window.__wasilWidgetGen directly here would always yield the latest
  // generation and defeat the stale-check for zombie boots.
  var script =
    document.currentScript ||
    document.querySelector('script[data-agent][src*="widget.js"]');
  var gen = script && script.hasAttribute("data-gen")
    ? Number(script.getAttribute("data-gen"))
    : window.__wasilWidgetGen;
  var PUBLIC_ID = (script && script.getAttribute("data-agent")) || window.WasilAgentId || "public-demo";

  // The widget is served from OUR origin but embedded on customer sites, so
  // API calls must target the script's own origin — a relative URL would hit
  // the customer's domain and 404.
  var API_BASE = "";
  try {
    if (script && script.src) API_BASE = new URL(script.src).origin;
  } catch { /* relative src — stay same-origin */ }

  // BOOT-TIME language guess only (the previous ternary returned "ar" in both
  // branches, making every English string unreachable and forcing RTL on EN
  // host sites). data-lang="ar"|"en" on the <script> tag overrides
  // navigator.language; missing or unrecognized values keep the
  // navigator-based detection below. This guess exists so the island renders
  // something sane before the network answers — applyLang() (S1) overrides it
  // with the AGENT's config.lang as soon as the public config lands.
  var dataLang = script && script.getAttribute("data-lang");
  var LANG = (dataLang === "ar" || dataLang === "en")
    ? dataLang
    : (((navigator.language || "ar").toLowerCase().indexOf("ar") === 0) ? "ar" : "en");
  var RTL = LANG === "ar";
  var COLOR = "#0f766e";
  var POSITION = "end";
  var DISPLAY_NAME = RTL ? "المساعد الذكي" : "AI Assistant";
  var GREETING = RTL ? "مرحبًا! كيف أقدر أخدمك اليوم؟" : "Hi! How can I help you today?";
  var MAX_HISTORY = 50;

  var LS_VISITOR = "wasil_visitor_id";
  var LS_CONV = "wasil_conv_" + PUBLIC_ID;
  var LS_STOKEN = "wasil_stoken_" + PUBLIC_ID;
  var LS_HISTORY = "wasil_hist_" + PUBLIC_ID;

  var cachedVisitorId = null;

  function uid() {
    // Cryptographically random visitor id — Math.random() (xorshift128+) is
    // predictable from a few observed outputs on the same page.
    try {
      var cryptoObj = window.crypto || window.msCrypto;
      var bytes = new Uint8Array(16);
      cryptoObj.getRandomValues(bytes);
      var hex = "";
      for (var i = 0; i < bytes.length; i++) hex += ("0" + bytes[i].toString(16)).slice(-2);
      return "v-" + hex;
    } catch {
      return "v-" + Math.random().toString(36).slice(2) + Date.now().toString(36);
    }
  }
  function getVisitorId() {
    // Storage-blocked contexts (Safari private mode, embedded webviews) used to
    // regenerate a fresh id on EVERY call — each send() then bound to a
    // different visitor and every poll 404ed. Memoize the fallback so at least
    // one session stays consistent.
    if (cachedVisitorId) return cachedVisitorId;
    try {
      var v = localStorage.getItem(LS_VISITOR);
      // One 128-bit crypto id is plenty — the legacy uid()+uid() concatenation
      // produced 68–70-char ids that fail the server's max(64) validation
      // (self-heal: regenerate oversized stored ids instead of failing forever).
      if (!v || v.length > 64 || v.length < 8) {
        v = uid();
        localStorage.setItem(LS_VISITOR, v);
      }
      cachedVisitorId = v;
      return v;
    } catch {
      cachedVisitorId = uid();
      return cachedVisitorId;
    }
  }
  function store(k, v) {
    try {
      if (v === undefined) return JSON.parse(localStorage.getItem(k) || "null");
      localStorage.setItem(k, JSON.stringify(v));
    } catch {}
    return null;
  }

  // Direction heuristic — matches the in-app composer rule (Arabic char count
  // vs Latin char count), so mixed sentences render identically everywhere.
  function dirOf(text) {
    var ar = (String(text).match(/[\u0600-\u06FF]/g) || []).length;
    var la = (String(text).match(/[A-Za-z]/g) || []).length;
    return ar >= la ? "rtl" : "ltr";
  }

  // Localized error copy keyed on the SERVER error code. The server's message
  // strings are Arabic-only — trusting them verbatim leaked Arabic copy into
  // English host sites (and vice versa). Unknown codes fall back to the
  // server message, then the generic line. Keep codes in sync with
  // src/lib/types.ts (API_ERROR_CODES + SSE_ERROR_CODES).
  var ERR_COPY = {
    ar: {
      RATE_LIMIT: "عدد كبير من المحاولات — انتظر قليلًا ثم أعد المحاولة",
      QUOTA_EXCEEDED: "وصل هذا الوكيل إلى حد رسائله الشهري — حاول لاحقًا",
      AGENT_PAUSED: "هذا الوكيل متوقف مؤقتًا — جرّب لاحقًا",
      AGENT_ARCHIVED: "هذا الوكيل لم يعد متاحًا",
      HUMAN_HANDLING: "أحد أعضاء فريقنا سيرد عليك هنا قريبًا",
      NOT_FOUND: "المحادثة غير متاحة الآن",
      VALIDATION: "الرسالة غير صالحة",
      AI_PROVIDER: "تعذر توليد الرد الآن — حاول مرة أخرى",
      AI_EMPTY: "لم يتم توليد رد — أعد المحاولة",
      NETWORK: "انقطع الاتصال أثناء الإرسال",
      INTERNAL: "حدث خطأ غير متوقع — أعد المحاولة",
    },
    en: {
      RATE_LIMIT: "Too many attempts — wait a moment and try again",
      QUOTA_EXCEEDED: "This agent reached its monthly message limit — try later",
      AGENT_PAUSED: "This agent is paused — try again later",
      AGENT_ARCHIVED: "This agent is no longer available",
      HUMAN_HANDLING: "One of our team members will reply here shortly",
      NOT_FOUND: "This conversation is no longer available",
      VALIDATION: "That message is not valid",
      AI_PROVIDER: "Could not generate a reply — please try again",
      AI_EMPTY: "No reply was generated — please try again",
      NETWORK: "Connection interrupted while sending",
      INTERNAL: "Something went wrong — please try again",
    },
  };
  function errText(code, serverMessage) {
    var copy = ERR_COPY[LANG] && code ? ERR_COPY[LANG][code] : null;
    return copy || serverMessage || (RTL ? "حدث خطأ — أعد المحاولة" : "Something went wrong — please try again");
  }

  var el = function (tag, cls, parent) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (parent) parent.appendChild(n);
    return n;
  };

  // ─────────── Styles (scoped) ───────────
  // --w-color / --w-end / --w-start are set on the root at boot from the
  // agent's saved config (brand color + launcher position) — defaults keep the
  // pre-config render consistent.
  var css = [
    // Direction is CLASS-driven (.w-rtl on the root), never baked from the
    // boot-time guess — the agent's config.lang can flip the language after
    // boot (S1 applyLang), and the same class hook mirrors bubble tails and
    // the send icon below.
    "#wasil-widget-root{all:initial;font-family:'IBM Plex Sans Arabic','Segoe UI',Tahoma,sans-serif;direction:ltr;--w-color:", COLOR, ";--w-end:20px;--w-start:auto;}",
    "#wasil-widget-root .w-rtl{direction:rtl}",
    "#wasil-widget-root *{box-sizing:border-box;margin:0;padding:0}",
    "#wasil-widget-root .w-launcher{position:fixed;bottom:20px;inset-inline-end:var(--w-end);inset-inline-start:var(--w-start);width:60px;height:60px;border-radius:50%;border:none;cursor:pointer;box-shadow:0 10px 30px -8px rgba(0,0,0,.35);display:flex;align-items:center;justify-content:center;z-index:2147483000;transition:transform .2s ease}",
    "#wasil-widget-root .w-launcher:hover{transform:scale(1.08)}",
    "#wasil-widget-root .w-launcher svg{width:28px;height:28px;fill:#fff}",
    // Focus-visible ring — the brand-colored circle relied on the UA default
    // outline (invisible on some hosts); a white ring with offset reads on any
    // background and mirrors the hover scale.
    "#wasil-widget-root .w-launcher:focus-visible{outline:3px solid #fff;outline-offset:3px;transform:scale(1.08)}",
    // Launcher unread badge — a staff reply landing while the panel is closed
    // must be visible without opening (old behavior: invisible until reopen).
    "#wasil-widget-root .w-unread{position:absolute;top:-4px;inset-inline-end:-4px;min-width:20px;height:20px;padding:0 5px;border-radius:999px;background:#fff;color:var(--w-color);font-size:11px;font-weight:700;display:none;align-items:center;justify-content:center;box-shadow:0 2px 8px rgba(0,0,0,.25);font-variant-numeric:tabular-nums}",
    "#wasil-widget-root .w-unread.show{display:flex}",
    // Rich rendering of AI replies (bold / inline code / fenced blocks) — text
    // is still inserted via textContent-only DOM building (no innerHTML with
    // message data), so the old XSS posture is unchanged.
    "#wasil-widget-root .w-code{background:#f0efe9;color:#1f2a2a;border-radius:8px;padding:8px 10px;margin:4px 0;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px;line-height:1.6;white-space:pre-wrap;word-break:break-word;direction:ltr;text-align:start}",
    "#wasil-widget-root .w-inline-code{background:rgba(255,255,255,.22);border-radius:4px;padding:1px 5px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12.5px}",
    "#wasil-widget-root .w-panel{position:fixed;bottom:94px;inset-inline-end:var(--w-end);inset-inline-start:var(--w-start);width:min(380px,calc(100vw - 32px));height:min(600px,calc(100dvh - 130px));background:#fff;border-radius:18px;box-shadow:0 24px 70px -12px rgba(2,44,44,.35);display:none;flex-direction:column;overflow:hidden;z-index:2147483001;border:1px solid rgba(0,0,0,.06)}",
    "#wasil-widget-root .w-panel.open{display:flex;animation:w-pop .25s cubic-bezier(.22,1,.36,1)}",
    "@keyframes w-pop{from{opacity:0;transform:translateY(10px) scale(.98)}to{opacity:1;transform:none}}",
    "#wasil-widget-root .w-head{padding:14px 16px;color:#fff;display:flex;align-items:center;gap:10px;flex-shrink:0}",
    "#wasil-widget-root .w-head .w-ava{width:38px;height:38px;border-radius:50%;background:rgba(255,255,255,.2);display:flex;align-items:center;justify-content:center;flex-shrink:0}",
    "#wasil-widget-root .w-head .w-ava svg{width:20px;height:20px;fill:#fff}",
    "#wasil-widget-root .w-head .w-name{font-size:14px;font-weight:700}",
    "#wasil-widget-root .w-head .w-sub{font-size:11px;opacity:.85}",
    "#wasil-widget-root .w-close{margin-inline-start:auto;background:rgba(255,255,255,.15);border:none;color:#fff;width:40px;height:40px;border-radius:10px;cursor:pointer;font-size:17px;display:flex;align-items:center;justify-content:center}",
    "#wasil-widget-root .w-msgs{flex:1;overflow-y:auto;padding:14px;display:flex;flex-direction:column;gap:8px;background:#fafaf8}",
    "#wasil-widget-root .w-msg{max-width:82%;padding:9px 12px;border-radius:14px;font-size:13.5px;line-height:1.7;white-space:pre-wrap;word-break:break-word}",
    // Bubble geometry mirrors mainstream chat convention per direction: the
    // VISITOR hugs the inline-END edge (right on LTR hosts, left on RTL hosts —
    // the WhatsApp-Arabic mirror), the AGENT/AI hugs inline-START. The old
    // fixed sides put the visitor on the LEFT on English sites — inverted vs
    // every mainstream widget. The .w-rtl class (set on the root) flips the
    // tail corner to keep the bubble pointing at its own edge.
    "#wasil-widget-root .w-msg.user{align-self:flex-end;background:#eef1ef;color:#1f2a2a;border-start-end-radius:4px}",
    "#wasil-widget-root .w-rtl .w-msg.user{border-start-end-radius:14px;border-start-start-radius:4px}",
    // Bot bubbles MUST carry the brand background — white text without it was
    // invisible on the white panel (~1:1 contrast).
    "#wasil-widget-root .w-msg.bot{align-self:flex-start;background:var(--w-color);color:#fff;border-start-start-radius:4px}",
    "#wasil-widget-root .w-rtl .w-msg.bot{border-start-start-radius:14px;border-start-end-radius:4px}",
    // Citations: 11px at near-full opacity (10px @ .75 fell below AA on the
    // brand background).
    "#wasil-widget-root .w-msg .w-cite{display:block;margin-top:6px;font-size:11px;opacity:.95}",
    // System notices are safety-critical copy — #6f6f68 on #f0efe9 clears WCAG
    // AA at 11px (the old #8a8a83 measured ~3.4:1).
    "#wasil-widget-root .w-sys{align-self:center;font-size:11px;color:#6f6f68;background:#f0efe9;border-radius:999px;padding:4px 10px}",
    "#wasil-widget-root .w-typing{align-self:flex-start;display:flex;gap:3px;padding:12px 14px;background:#e7f0ee;border-radius:14px}",
    "#wasil-widget-root .w-typing i{width:6px;height:6px;border-radius:50%;background:var(--w-color);animation:w-b 1.2s infinite}",
    "#wasil-widget-root .w-typing i:nth-child(2){animation-delay:.15s}",
    "#wasil-widget-root .w-typing i:nth-child(3){animation-delay:.3s}",
    "@keyframes w-b{0%,60%,100%{transform:none;opacity:.4}30%{transform:translateY(-4px);opacity:1}}",
    "#wasil-widget-root .w-foot{padding:10px;border-top:1px solid #eee;display:flex;gap:8px;align-items:center;flex-shrink:0;background:#fff}",
    "#wasil-widget-root .w-input{flex:1;border:1px solid #ddd;border-radius:10px;padding:9px 12px;font-size:13.5px;outline:none;font-family:inherit;background:#fafaf8}",
    "#wasil-widget-root .w-input:focus{border-color:var(--w-color)}",
    // 44px touch minimum on the send control (was ~32px tall).
    "#wasil-widget-root .w-send{border:none;background:var(--w-color);color:#fff;border-radius:10px;padding:0 14px;min-width:44px;min-height:44px;cursor:pointer;display:flex;align-items:center;justify-content:center}",
    "#wasil-widget-root .w-send svg{width:16px;height:16px;fill:#fff}",
    "#wasil-widget-root .w-send:disabled{opacity:.5;cursor:default}",
    // Char counter — appears only near the 2000-char ceiling (silent truncation
    // was the old behavior).
    "#wasil-widget-root .w-count{font-size:11px;color:#6f6f68;flex-shrink:0;font-variant-numeric:tabular-nums;display:none}",
    "#wasil-widget-root .w-count.show{display:block}",
    // Attribution footer — sits between the log and the composer (below
    // messages, above input), hidden entirely for white-label agents.
    "#wasil-widget-root .w-brand{font-size:11px;text-align:center;padding:3px 4px;color:#6b6b64;background:#fafaf8;flex-shrink:0}",
    "#wasil-widget-root .w-brand a{color:inherit;text-decoration:none}",
    "#wasil-widget-root .w-brand b{color:var(--w-color);font-weight:700}",
    // Suggested-prompt starter chips — same side as the greeting bubble, wrap
    // like pills, accent wash via inline rgba (tint()) so no color-mix needed.
    "#wasil-widget-root .w-chips{align-self:flex-start;display:flex;flex-wrap:wrap;gap:6px;max-width:88%}",
    "#wasil-widget-root .w-chip{border:1px solid transparent;border-radius:999px;padding:7px 12px;font-size:12px;line-height:1.6;font-family:inherit;cursor:pointer;max-width:100%;text-align:start}",
    "#wasil-widget-root .w-chip:hover{border-color:currentColor}",
    // CSAT row under a completed AI answer — muted icons, accent on hover/active.
    // Icons are Lucide-outline style (stroke), matching the share-page chat so
    // both "talk to the agent" surfaces share one icon language.
    "#wasil-widget-root .w-rate{align-self:flex-start;display:flex;align-items:center;gap:2px}",
    "#wasil-widget-root .w-rate-btn{border:none;background:none;padding:6px;cursor:pointer;color:#6f6f68;border-radius:8px;display:flex}",
    "#wasil-widget-root .w-rate-btn:hover{color:var(--w-color)}",
    "#wasil-widget-root .w-rate-btn.active{color:var(--w-color)}",
    "#wasil-widget-root .w-rate-btn:disabled{cursor:default}",
    "#wasil-widget-root .w-rate-btn:disabled:not(.active){opacity:.4}",
    "#wasil-widget-root .w-rate-btn svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;display:block}",
    "#wasil-widget-root .w-rate-thanks{font-size:11px;color:#6f6f68;line-height:1.7;align-self:center}",
    // iOS Safari auto-zooms the viewport when an input's font-size is <16px —
    // on the fullscreen mobile panel that clipped the header/composer.
    "@media (max-width:480px){#wasil-widget-root .w-panel{bottom:0;inset-inline-end:0;inset-inline-start:0;width:100vw;height:100dvh;border-radius:0}#wasil-widget-root .w-input{font-size:16px}}",
    // Slim scrollbar on the message list — mirrors the app's .scroll-slim
    // aesthetic (6px webkit + thin scrollbar-width, muted thumb, clear track).
    "#wasil-widget-root .w-msgs{scrollbar-width:thin;scrollbar-color:rgba(0,0,0,.18) transparent}",
    "#wasil-widget-root .w-msgs::-webkit-scrollbar{width:6px;height:6px}",
    "#wasil-widget-root .w-msgs::-webkit-scrollbar-track{background:transparent}",
    "#wasil-widget-root .w-msgs::-webkit-scrollbar-thumb{background:rgba(0,0,0,.18);border-radius:999px}",
    // Reduced motion: drop the panel pop-in and the typing-dot bounce.
    "@media (prefers-reduced-motion: reduce){#wasil-widget-root .w-panel.open{animation:none}#wasil-widget-root .w-typing i{animation:none}}",
    // RTL: mirror the send icon so the arrow points along the reading flow —
    // keyed on the .w-rtl class hook (same one as the direction rule), so the
    // mirror follows an agent-driven language flip (S1) rather than the
    // boot-time guess the island was first painted with.
    "#wasil-widget-root .w-rtl .w-send svg{transform:scaleX(-1)}",
    // ── Pre-chat form (ISSUE-127 C3) — same surface grammar as the composer:
    // 1px #ddd borders, 10px radii, #fafaf8 wash, brand-filled CTA. Inputs
    // keep the 44px touch minimum; the note/error copy reuse the 11px
    // #6f6f68 system-notice tokens (.w-sys / .w-brand grammar).
    "#wasil-widget-root .w-prechat{flex:1;display:flex;flex-direction:column;gap:10px;padding:16px;background:#fafaf8;overflow-y:auto;justify-content:center}",
    "#wasil-widget-root .w-pc-input{border:1px solid #ddd;border-radius:10px;padding:9px 12px;font-size:13.5px;outline:none;font-family:inherit;background:#fff;min-height:44px;width:100%}",
    "#wasil-widget-root .w-pc-input:focus{border-color:var(--w-color)}",
    "#wasil-widget-root .w-pc-go{border:none;background:var(--w-color);color:#fff;border-radius:10px;min-height:44px;padding:0 16px;font-size:13.5px;font-weight:700;font-family:inherit;cursor:pointer}",
    "#wasil-widget-root .w-pc-go:disabled{opacity:.5;cursor:default}",
    "#wasil-widget-root .w-pc-note{font-size:11px;color:#6f6f68;line-height:1.7;text-align:center}",
    "#wasil-widget-root .w-pc-err{align-self:center;font-size:11px;color:#6f6f68;background:#f0efe9;border-radius:999px;padding:4px 10px;text-align:center;display:none}",
    "#wasil-widget-root .w-pc-err.show{display:block}",
    // iOS zoom guard — same rule as the composer input (16px floor ≤480px).
    "@media (max-width:480px){#wasil-widget-root .w-prechat{justify-content:flex-start;padding-top:24px}#wasil-widget-root .w-pc-input{font-size:16px}}",
  ].join("");

  var botIcon = '<svg viewBox="0 0 24 24"><path d="M12 2a2 2 0 0 1 2 2c0 .74-.4 1.39-1 1.73V7h3a4 4 0 0 1 4 4v1h1a1 1 0 0 1 1 1v3a1 1 0 0 1-1 1h-1v2a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-2H3a1 1 0 0 1-1-1v-3a1 1 0 0 1 1-1h1v-1a4 4 0 0 1 4-4h3V5.73A2 2 0 0 1 12 2zM8.5 11a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zm7 0a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3z"/></svg>';
  var sendIcon = '<svg viewBox="0 0 24 24"><path d="M2 21 23 12 2 3v7l15 2-15 2z"/></svg>';
  var chatIcon = '<svg viewBox="0 0 24 24"><path d="M20 2H4a2 2 0 0 0-2 2v18l4-4h14a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2zM7 9h10v2H7V9zm0-4h10v2H7V5zm0 8h7v2H7v-2z"/></svg>';
  // Lucide thumbs (identical geometry to the share-page chat's ThumbsUp/
  // ThumbsDown) — the previous filled Material paths rendered as solid blobs
  // that clashed with the outline icon language used everywhere else.
  var thumbUpIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 10v12"/><path d="M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z"/></svg>';
  var thumbDownIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 14V2"/><path d="M9 18.12 10 14H4.17a2 2 0 0 1-1.92-2.56l2.33-8A2 2 0 0 1 6.5 2H20a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.76a2 2 0 0 0-1.79 1.11L12 22a3.13 3.13 0 0 1-3-3.88Z"/></svg>';

  var root, panel, msgs, input, sendBtn, typing, conversationId = null, history = [], streaming = false;
  var booted = false;
  var sessionToken = null; // server-issued capability token (poll/send auth pair)
  var pendingCites = null;
  var seenIds = {};
  var pollTimer = null; // module scope — poll() must be able to clear it
  var lastSseError = null; // dedupes the SYSTEM row the engine persists for an error already shown live
  var lastDoneId = null; // done-event message id — persisted with the history entry so restores seed seenIds
  var suggestedPrompts = []; // server prompt starters (max 4) — served by the public config route
  var chipsWrap = null; // starter chips row — fresh conversations only, removed on the first message
  var SHOW_BRANDING = true; // white-label toggle — config may omit it (defaults on)
  var brandEl = null; // attribution footer element (hidden when the agent is white-labeled)
  // Task 4-b behaviour fields (all fail-safe to neutral defaults when the
  // config route is unreachable or returns garbage):
  var AUTO_OPEN_DELAY = 0; // seconds after page load — 0 = never auto-open (config clamps to 0..60)
  var HIDE_BRANDING = false; // white-label v2 — hides the badge even when showBranding is unset
  var AVATAR_INITIAL = ""; // 1-2 letter bubble head; empty derives the letter from DISPLAY_NAME
  var userToggled = false; // visitor opened/closed the widget manually on this page load
  var autoOpenTimer = null; // pending auto-open timeout — cleared on any manual toggle
  var unreadClosed = 0; // unseen staff/AI replies that arrived while the panel was CLOSED
  var unreadBadge = null; // launcher badge element (created in init)
  var countEl = null; // composer char-counter element (created in init)
  // ISSUE-127 C3 — pre-chat form state. PRECHAT holds the armed field flags
  // (only for a FRESH visitor on an agent that enabled the form); preChatEl
  // is the live form surface while it gates the handshake. bootDeferred marks
  // a fresh visitor whose session call is waiting on the public config.
  var PRECHAT = null; // { askName: bool, askPhone: bool } — null = off
  var preChatEl = null; // .w-prechat container (between header and log)
  var preNameInput = null; // name field (only when askName)
  var prePhoneInput = null; // phone field (only when askPhone, dir=ltr)
  var preGoBtn = null; // continue button — disabled while the handshake runs
  var preErrEl = null; // inline error pill (.w-pc-err, .w-sys grammar)
  var bootDeferred = false; // fresh visitor: config decides form vs straight boot

  function applyConfig() {
    if (!root) return;
    root.style.setProperty("--w-color", COLOR);
    var isStart = POSITION === "start";
    root.style.setProperty("--w-end", isStart ? "auto" : "20px");
    root.style.setProperty("--w-start", isStart ? "20px" : "auto");
  }

  // Agent-driven language (S1): the conversation language is the AGENT's, not
  // the host page's, so loadConfig() applies config.lang (derived server-side
  // from the agent's defaultLanguage) over the boot-time guess and every
  // STATIC chrome string re-renders here. Dynamic copy (errors, system
  // notices, citations, rating labels/thanks, escalated line) reads LANG/RTL
  // at call time, so it follows the flip with no extra wiring. Physical
  // mirroring (direction, bubble tails, send icon, rating-row side) rides on
  // the single .w-rtl class hook below.
  function applyLang(lang) {
    if ((lang !== "ar" && lang !== "en") || lang === LANG) return;
    LANG = lang;
    RTL = LANG === "ar";
    // Fallback name/greeting re-derive so pre-session copy matches too (the
    // session handshake overwrites both with the agent's own values anyway).
    DISPLAY_NAME = RTL ? "المساعد الذكي" : "AI Assistant";
    GREETING = RTL ? "مرحبًا! كيف أقدر أخدمك اليوم؟" : "Hi! How can I help you today?";
    if (!root) return;
    root.className = RTL ? "w-rtl" : "";
    var launcher = root.querySelector(".w-launcher");
    if (launcher) launcher.setAttribute("aria-label", RTL ? "افتح المحادثة" : "Open chat");
    var closeBtn = root.querySelector(".w-close");
    if (closeBtn) closeBtn.setAttribute("aria-label", RTL ? "إغلاق المحادثة" : "Close chat");
    var sub = root.querySelector(".w-sub");
    if (sub) sub.textContent = RTL ? "يرد فورًا · مدعوم بالذكاء الاصطناعي" : "Instant replies · AI powered";
    if (msgs) msgs.setAttribute("aria-label", RTL ? "سجل المحادثة" : "Conversation log");
    if (input) {
      input.setAttribute("aria-label", RTL ? "اكتب رسالتك" : "Type a message");
      // A disabled composer keeps the "unavailable" placeholder — never clobber it.
      if (!input.disabled) input.placeholder = RTL ? "اكتب رسالتك…" : "Type a message…";
    }
    if (sendBtn) sendBtn.setAttribute("aria-label", RTL ? "إرسال" : "Send");
    if (typing) typing.setAttribute("aria-label", RTL ? "يكتب الآن…" : "Typing…");
    if (brandEl) {
      var brandLink = brandEl.querySelector("a");
      if (brandLink) {
        if (brandLink.firstChild) brandLink.firstChild.nodeValue = RTL ? "مدعوم بواسطة " : "Powered by ";
        var brandName = brandLink.querySelector("b");
        if (brandName) brandName.textContent = RTL ? "واصل AI" : "Wasil AI";
      }
    }
    // Pre-session header only — once booted, the name and the avatar letter
    // derive from the AGENT's displayName and must not regress to the
    // generic fallback.
    if (!booted) {
      if (panel) panel.setAttribute("aria-label", DISPLAY_NAME);
      var nameEl = root.querySelector(".w-name");
      if (nameEl) nameEl.textContent = DISPLAY_NAME;
      applyAvatar();
    }
  }

  // First N graphemes of a string — Intl.Segmenter keeps Arabic clusters and
  // emoji intact (a flag emoji is ONE letter); the charAt fallback covers
  // engines without Segmenter.
  function graphemeSlice(s, n) {
    var text = String(s || "");
    try {
      if (typeof Intl !== "undefined" && typeof Intl.Segmenter === "function") {
        var out = "";
        var count = 0;
        var it = new Intl.Segmenter(LANG, { granularity: "grapheme" }).segment(text)[Symbol.iterator]();
        var step = it.next();
        while (!step.done && count < n) {
          out += step.value.segment;
          count++;
          step = it.next();
        }
        return out;
      }
    } catch { /* older engine — fall through */ }
    // Code-point slice (surrogate-safe) — best we can do without Segmenter.
    return Array.from(text).slice(0, n).join("");
  }

  // Header avatar letter: config avatarInitial wins; otherwise the first
  // grapheme of the display name. The bot icon only renders when no letter can
  // be derived at all (empty displayName AND no configured initial).
  function applyAvatar() {
    if (!root) return;
    var ava = root.querySelector(".w-ava");
    if (!ava) return;
    var letter = graphemeSlice(AVATAR_INITIAL || firstGraphemeOfName(), 2);
    if (letter) {
      ava.textContent = letter;
      ava.style.fontSize = "15px";
      ava.style.fontWeight = "700";
    } else {
      ava.innerHTML = botIcon;
    }
  }
  function firstGraphemeOfName() {
    return graphemeSlice(DISPLAY_NAME, 1);
  }

  // ─────────── Auto-open (delay seconds after page load) ───────────
  // Scheduled once the public config lands; a manual open/close at any point
  // (before or while the timer is pending) cancels it for this page load.
  function scheduleAutoOpen() {
    if (autoOpenTimer !== null) {
      clearTimeout(autoOpenTimer);
      autoOpenTimer = null;
    }
    if (!AUTO_OPEN_DELAY || userToggled) return;
    autoOpenTimer = setTimeout(function () {
      autoOpenTimer = null;
      // Re-check every guard: the visitor may have toggled while the timer was
      // pending, and a swept root (SPA navigation) must not open a detached panel.
      if (!userToggled && panel && root && root.isConnected && !panel.classList.contains("open")) {
        openPanel(false); // no input focus — never steal focus from the host page
      }
    }, AUTO_OPEN_DELAY * 1000);
  }

  function openPanel(focusInput) {
    if (!panel || panel.classList.contains("open")) return;
    panel.classList.add("open");
    var launcher = root && root.querySelector(".w-launcher");
    if (launcher) launcher.setAttribute("aria-expanded", "true");
    // Opening surfaces every message that arrived while closed — the badge
    // has done its job and must reset (the rows themselves render via poll).
    unreadClosed = 0;
    if (unreadBadge) unreadBadge.classList.remove("show");
    if (msgs) msgs.scrollTop = msgs.scrollHeight;
    // ISSUE-127 C3 — while the pre-chat form gates the handshake, the FIRST
    // form field takes the focus (the composer is hidden and inert anyway).
    if (focusInput) {
      var target = preChatEl ? preNameInput || prePhoneInput : input;
      if (target) target.focus();
    }
  }

  function closePanel() {
    if (!panel) return;
    panel.classList.remove("open");
    var launcher = root && root.querySelector(".w-launcher");
    if (launcher) launcher.setAttribute("aria-expanded", "false");
    launcherFocus();
  }

  function init() {
    // Staleness check. The data-gen stamp alone is racy: the script fetch is
    // async and ALWAYS lands after the requesting component's effect cycle,
    // and a cleanup (React StrictMode, HMR re-mount, SPA transition) bumps
    // window.__wasilWidgetGen past the stamp without a matching re-append —
    // a wanted widget then aborted as "stale" and never booted. The honest
    // signal is the script tag's DOM connection: a detached tag means the
    // requesting page really moved on; a connected tag means the mount that
    // asked for the widget is still alive.
    if (gen !== window.__wasilWidgetGen && (!script || !script.isConnected)) {
      // Stale generation — the host page moved on. MUST clear the load-guard
      // before returning: leaving it set would make the NEXT legitimate script
      // early-return and the widget never boots again for this SPA session.
      window.__wasilWidgetLoaded = false;
      return;
    }
    // Host-page API (additive, namespaced): lets the embedding page open the
    // chat programmatically — the landing "Try the agent" button uses it.
    window.WasilWidget = {
      open: function () { openPanel(true); },
      close: closePanel,
      toggle: toggle,
    };
    // Dedupe: SPA re-entry used to append a duplicate <style> per boot.
    if (!document.getElementById("wasil-widget-style")) {
      var style = document.createElement("style");
      style.id = "wasil-widget-style";
      style.textContent = css;
      document.head.appendChild(style);
    }

    root = el("div");
    root.id = "wasil-widget-root";
    // Direction class hook — owns direction AND the mirrored geometry (bubble
    // tails, send icon, rating-row side) from the boot-time guess; applyLang()
    // (S1) flips it to the agent's language once the config lands.
    if (RTL) root.className = "w-rtl";
    document.body.appendChild(root);
    applyConfig();

    var launcher = el("button", "w-launcher", root);
    launcher.style.background = COLOR;
    launcher.innerHTML = chatIcon;
    launcher.setAttribute("aria-label", RTL ? "افتح المحادثة" : "Open chat");
    launcher.setAttribute("aria-expanded", "false"); // kept in sync by toggle()
    launcher.setAttribute("aria-controls", "wasil-widget-panel");
    launcher.onclick = toggle;
    // Unread counter bubble pinned to the launcher's end corner; the count is
    // folded into the accessible name via aria-live on the badge itself.
    unreadBadge = el("span", "w-unread", launcher);
    unreadBadge.setAttribute("aria-live", "polite");

    panel = el("div", "w-panel", root);
    panel.id = "wasil-widget-panel";
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-modal", "true");
    panel.setAttribute("aria-label", DISPLAY_NAME);
    var head = el("div", "w-head", panel);
    head.style.background = COLOR;
    var ava = el("div", "w-ava", head);
    ava.innerHTML = botIcon;
    var nameWrap = el("div", "", head);
    var nameEl = el("div", "w-name", nameWrap);
    nameEl.textContent = DISPLAY_NAME;
    el("div", "w-sub", nameWrap).textContent = RTL ? "يرد فورًا · مدعوم بالذكاء الاصطناعي" : "Instant replies · AI powered";
    var close = el("button", "w-close", head);
    close.textContent = "×";
    close.setAttribute("aria-label", RTL ? "إغلاق المحادثة" : "Close chat");
    close.onclick = toggle;

    msgs = el("div", "w-msgs", panel);
    msgs.setAttribute("role", "log");
    msgs.setAttribute("aria-live", "polite");
    msgs.setAttribute("aria-label", RTL ? "سجل المحادثة" : "Conversation log");

    // Attribution lives between the log and the composer (below messages,
    // above input). Config may white-label it away via showBranding:false.
    brandEl = el("div", "w-brand", panel);
    // Localized attribution — the line used to render Arabic on EN host sites.
    var brandLink = document.createElement("a");
    brandLink.href = "https://wasil.ai";
    brandLink.target = "_blank";
    brandLink.rel = "noopener noreferrer";
    brandLink.appendChild(document.createTextNode(RTL ? "مدعوم بواسطة " : "Powered by "));
    var brandName = el("b", null, brandLink);
    brandName.textContent = RTL ? "واصل AI" : "Wasil AI";
    brandEl.appendChild(brandLink);

    var foot = el("div", "w-foot", panel);
    input = el("input", "w-input", foot);
    input.placeholder = RTL ? "اكتب رسالتك…" : "Type a message…";
    input.setAttribute("aria-label", RTL ? "اكتب رسالتك" : "Type a message");
    // Parity with the share page's 2000-char cap — the server VALIDATION error
    // was the only guard before (silent truncation).
    input.maxLength = 2000;
    countEl = el("span", "w-count", foot);
    countEl.setAttribute("aria-live", "off");
    input.addEventListener("input", function () {
      var left = 2000 - (input.value || "").length;
      var near = left <= 200;
      countEl.textContent = String(left);
      countEl.className = near ? "w-count show" : "w-count";
    });
    input.onkeydown = function (e) {
      // isComposing: an IME confirm-Enter (Arabic/Japanese keyboards) must not
      // post the half-composed text — same guard as the in-app composers.
      if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        send();
      }
    };
    sendBtn = el("button", "w-send", foot);
    sendBtn.innerHTML = sendIcon;
    sendBtn.setAttribute("aria-label", RTL ? "إرسال" : "Send");
    sendBtn.onclick = send;

    typing = el("div", "w-typing", msgs);
    typing.style.display = "none";
    typing.setAttribute("role", "status");
    typing.setAttribute("aria-label", RTL ? "يكتب الآن…" : "Typing…");
    typing.innerHTML = "<i></i><i></i><i></i>";

    // Escape closes the panel (keyboard a11y) + a minimal focus trap so Tab
    // cannot fall through the fullscreen/mobile dialog into the host page.
    // Self-removing: the host may legitimately re-execute this script (SPA
    // re-entry), and an anonymous listener would leak one handler + detached
    // DOM per boot.
    var onKey = function (e) {
      if (!root || !root.isConnected) {
        document.removeEventListener("keydown", onKey);
        return;
      }
      if (!panel || !panel.classList.contains("open")) return;
      if (e.key === "Escape") {
        toggle();
        return;
      }
      if (e.key === "Tab") {
        // ISSUE-127 C3 — visibility filter: while the pre-chat form gates the
        // handshake the composer/attribution are display:none, and an
        // unfiltered query would Tab into an invisible input.
        var focusables = Array.prototype.filter.call(
          panel.querySelectorAll("button:not([disabled]), input:not([disabled]), a[href]"),
          function (n) { return n.offsetParent !== null; },
        );
        if (!focusables.length) return;
        var first = focusables[0];
        var last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", onKey);

    // Staff-reply polling: completes the human-handoff loop (agent replies are
    // persisted server-side; without polling the escalated visitor never saw them).
    // Self-cleaning: when the host sweeps the root (SPA navigation), the
    // interval stops instead of leaking one poller per boot forever.
    pollTimer = setInterval(poll, 4000);

    // Resume any previous thread's capability pair before the session call —
    // the handshake now echo-verifies (conversationId + sessionToken); a
    // missing/invalid pair simply yields a fresh thread.
    sessionToken = store(LS_STOKEN);
    conversationId = store(LS_CONV) || null;
    /* ISSUE-127 C3 — boot gating for a FRESH visitor: the session handshake
       (and its quota burn) is deferred until the public config lands, because
       a pre-chat-enabled agent must not mint a thread before the form is
       submitted. A visitor with a stored thread is RETURNING — boot now in
       parallel with the config (resume path; the form never re-appears for
       an existing conversation). Config failure/unreachable fails safe to a
       straight boot (PII-free default). */
    bootDeferred = !conversationId;
    if (!bootDeferred) boot();
    // Public config (prompt starters + white-label flag) — independent of the
    // session handshake, so branding/chips settle even while boot() streams in.
    loadConfig();
    /* ISSUE-107 P3-1 — embed-ping: one fire-and-forget POST tells the
       platform this snippet is live on an external page (the server ignores
       same-origin pings, so the Channels live preview never counts). Simple
       request — no headers, no body — so no CORS preflight; failures are
       swallowed: the ping must never break or slow the host page. */
    try {
      fetch(API_BASE + "/api/widget/" + PUBLIC_ID + "/embed", {
        method: "POST",
        keepalive: true,
      }).catch(function () {});
    } catch { /* ancient engines — the embed signal is best-effort */ }
  }

  /* ─────────── Pre-chat form (ISSUE-127 C3) ───────────
     One compact screen between the launcher tap and the chat: the enabled
     fields (name text input, phone tel input dir=ltr), a continue button and
     a one-line consent note. No skip button — the launcher already promised
     chat, and the agent opted into asking. Submit runs the deferred session
     handshake WITH the PII; success hides the form and reveals the chat. */

  function buildPreChat() {
    if (!panel || preChatEl || !PRECHAT) return;
    preChatEl = el("div", "w-prechat", panel);
    panel.insertBefore(preChatEl, msgs); // between the header and the log
    var onEnter = function (fn) {
      return function (e) {
        // isComposing: IME confirm-Enter must not submit half-composed text
        // (same guard as the composer's keydown).
        if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
          e.preventDefault();
          fn();
        }
      };
    };
    if (PRECHAT.askName) {
      preNameInput = el("input", "w-pc-input", preChatEl);
      preNameInput.type = "text";
      preNameInput.maxLength = 80; // server window: 1..80
      preNameInput.autocomplete = "name";
      preNameInput.placeholder = RTL ? "الاسم" : "Your name";
      preNameInput.setAttribute("aria-label", RTL ? "الاسم" : "Your name");
      preNameInput.addEventListener("keydown", onEnter(submitPreChat));
    }
    if (PRECHAT.askPhone) {
      prePhoneInput = el("input", "w-pc-input", preChatEl);
      prePhoneInput.type = "tel";
      prePhoneInput.dir = "ltr"; // digit runs are always LTR, even on AR chrome
      prePhoneInput.inputMode = "tel";
      prePhoneInput.maxLength = 24;
      prePhoneInput.autocomplete = "tel";
      prePhoneInput.placeholder = RTL ? "رقم الجوال — مثال: 05xxxxxxxx" : "Phone — e.g. +9665xxxxxxxx";
      prePhoneInput.setAttribute("aria-label", RTL ? "رقم الجوال" : "Phone number");
      prePhoneInput.addEventListener("keydown", onEnter(submitPreChat));
    }
    preErrEl = el("div", "w-pc-err", preChatEl);
    preErrEl.setAttribute("role", "alert");
    preGoBtn = el("button", "w-pc-go", preChatEl);
    preGoBtn.type = "button";
    preGoBtn.textContent = RTL ? "ابدأ المحادثة" : "Start chat";
    preGoBtn.onclick = submitPreChat;
    var note = el("p", "w-pc-note", preChatEl);
    // Consent copy — the product's privacy posture in one line: routing /
    // identification only, never stored in the message text.
    note.textContent = RTL
      ? "نستخدم بياناتك لتحديد هوية المحادثة وتوجيهها فقط — ولا تُخزَّن في نص الرسائل."
      : "We use your details only to identify and route this conversation — never stored in the message text.";
    // Chat surfaces stay hidden until the handshake lands.
    msgs.style.display = "none";
    if (brandEl) brandEl.style.display = "none";
    var foot = panel.querySelector(".w-foot");
    if (foot) foot.style.display = "none";
  }

  function hidePreChat() {
    PRECHAT = null;
    if (preChatEl && preChatEl.parentNode) preChatEl.parentNode.removeChild(preChatEl);
    preChatEl = null;
    preNameInput = null;
    prePhoneInput = null;
    preGoBtn = null;
    preErrEl = null;
    if (msgs) msgs.style.display = "";
    // Branding visibility is RECOMPUTED, not blindly restored — white-label
    // config may have hidden the badge while the form was up.
    if (brandEl) brandEl.style.display = SHOW_BRANDING && !HIDE_BRANDING ? "" : "none";
    var foot = panel && panel.querySelector(".w-foot");
    if (foot) foot.style.display = "";
    // A failed submit attempt disabled the composer (boot's catch) — the
    // reveal must undo both, or a successful RETRY would land on a dead
    // composer. No-ops on the clean first-boot path.
    if (input) {
      input.disabled = false;
      input.placeholder = RTL ? "اكتب رسالتك…" : "Type a message…";
    }
    if (sendBtn) sendBtn.disabled = false;
    // The continue button the visitor just clicked is gone with the form —
    // hand focus to the composer so the chat is immediately typeable.
    if (panel && panel.classList.contains("open") && input) input.focus();
  }

  function showPreChatError(text) {
    if (!preErrEl) return;
    preErrEl.textContent = text;
    preErrEl.dir = dirOf(text);
    preErrEl.className = "w-pc-err show";
  }

  function submitPreChat() {
    if (!PRECHAT || !preChatEl) return;
    var name = preNameInput ? preNameInput.value.trim() : "";
    var phone = prePhoneInput ? prePhoneInput.value.replace(/[\s\-().]/g, "") : "";
    // Client mirrors of the server windows (name 1..80, phone 8–15 digits
    // with optional +) — the server stays the source of truth; these only
    // avoid a doomed round trip.
    if (PRECHAT.askName && !name) {
      showPreChatError(RTL ? "أدخل اسمك للمتابعة" : "Enter your name to continue");
      if (preNameInput) preNameInput.focus();
      return;
    }
    if (PRECHAT.askPhone && !/^\+?\d{8,15}$/.test(phone)) {
      showPreChatError(RTL ? "رقم جوال غير صالح — مثال: 05xxxxxxxx" : "Invalid phone number — e.g. +9665xxxxxxxx");
      if (prePhoneInput) prePhoneInput.focus();
      return;
    }
    if (preErrEl) preErrEl.className = "w-pc-err";
    if (preGoBtn) preGoBtn.disabled = true;
    boot(name || undefined, phone || undefined);
  }

  function bubble(text, who, cite) {
    var b = el("div", "w-msg " + who, msgs);
    b.dir = dirOf(text);
    if (who === "bot") {
      // AI replies render rich (bold / inline code / fenced blocks) — parity
      // with the in-app surfaces that render markdown. Still 100% safe:
      // every text node goes through createTextNode, never innerHTML.
      renderRich(b, text);
    } else {
      b.textContent = text; // visitor input stays literal
    }
    if (cite) appendCite(b, cite);
    msgs.scrollTop = msgs.scrollHeight;
    return b;
  }

  // Minimal safe rich-text renderer for AI bubbles: fenced code blocks →
  // .w-code <pre>, **bold** → <strong>, `code` → .w-inline-code. All content
  // is attached with textContent — no HTML parsing of message data.
  function renderRich(container, text) {
    var s = String(text || "");
    var fence = s.split(/```(?:[a-zA-Z0-9_-]*\n)?/);
    for (var fi = 0; fi < fence.length; fi++) {
      var seg = fence[fi];
      if (fi % 2 === 1) {
        // Inside a fence — code block (strip one trailing newline pair).
        var pre = el("pre", "w-code", container);
        pre.appendChild(document.createTextNode(seg.replace(/\n$/, "")));
        continue;
      }
      renderInlineRich(container, seg);
    }
  }

  function renderInlineRich(container, seg) {
    // Token pass: **bold** and `code` — a single regex walk keeps nesting out
    // of scope on purpose (chat replies rarely nest).
    var re = /\*\*([^*]+)\*\*|`([^`]+)`/g;
    var last = 0, m;
    while ((m = re.exec(seg)) !== null) {
      if (m.index > last) container.appendChild(document.createTextNode(seg.slice(last, m.index)));
      if (m[1] !== undefined) {
        var st = el("strong", null, container);
        st.appendChild(document.createTextNode(m[1]));
      } else {
        var cd = el("code", "w-inline-code", container);
        cd.appendChild(document.createTextNode(m[2]));
      }
      last = re.lastIndex;
    }
    if (last < seg.length) container.appendChild(document.createTextNode(seg.slice(last)));
  }
  function appendCite(bubbleEl, cite) {
    var c = el("span", "w-cite", bubbleEl);
    c.textContent = cite;
  }
  function sysMsg(text) {
    var d = el("div", "w-sys", msgs);
    d.dir = dirOf(text); // Arabic server copy in an EN widget needs an RTL base direction
    d.textContent = text;
    msgs.scrollTop = msgs.scrollHeight;
  }

  /** Append + persist, trimming to the last MAX_HISTORY entries (storage never grows unbounded). */
  function pushHistory(entry) {
    history.push(entry);
    if (history.length > MAX_HISTORY) history = history.slice(-MAX_HISTORY);
    store(LS_HISTORY, history);
  }

  // Hex → rgba tint (the ~12% accent wash behind starter chips). Returns null
  // for non-hex config colors so callers can fall back to a neutral surface —
  // color-mix() would silently produce no background on older webviews.
  function tint(hex, alpha) {
    var h = String(hex || "").replace("#", "");
    if (/^[0-9a-fA-F]{3}$/.test(h)) h = h.charAt(0) + h.charAt(0) + h.charAt(1) + h.charAt(1) + h.charAt(2) + h.charAt(2);
    if (!/^[0-9a-fA-F]{6}$/.test(h)) return null;
    var n = parseInt(h, 16);
    return "rgba(" + ((n >> 16) & 255) + "," + ((n >> 8) & 255) + "," + (n & 255) + "," + alpha + ")";
  }

  /** Starter chips — rendered only while the conversation has no visitor turn yet. */
  function renderChips() {
    if (!msgs || chipsWrap || !booted || !suggestedPrompts.length) return;
    for (var i = 0; i < history.length; i++) {
      if (history[i] && history[i].who === "user") return; // a visitor message already exists
    }
    chipsWrap = el("div", "w-chips", msgs);
    suggestedPrompts.forEach(function (text) {
      var chip = el("button", "w-chip", chipsWrap);
      chip.type = "button";
      chip.textContent = text;
      chip.dir = dirOf(text);
      chip.style.background = tint(COLOR, 0.12) || "#f0efe9";
      chip.style.color = COLOR;
      // Reuse the input's exact send path — the composer value IS the channel
      // (same validation, bubble, history and stream handling as typing it).
      chip.onclick = function () {
        if (!input) return;
        input.value = text;
        send();
        if (input.value === text) input.value = ""; // send() no-op'd — don't leave stray text behind
      };
    });
    msgs.scrollTop = msgs.scrollHeight;
  }

  function hideChips() {
    if (chipsWrap && chipsWrap.parentNode) chipsWrap.parentNode.removeChild(chipsWrap);
    chipsWrap = null;
  }

  /** Rating row under a COMPLETED AI answer. Silent on any failure — never nags, never retries. */
  function attachRating(bubbleEl, messageId) {
    // The rate route validates the capability pair exactly like the messages
    // route — controls that would 403 must never render (fresh handshake).
    if (!bubbleEl || !messageId || !conversationId || !sessionToken) return;
    var row = el("div", "w-rate", msgs);
    var up = el("button", "w-rate-btn", row);
    up.type = "button";
    up.setAttribute("aria-label", RTL ? "إجابة مفيدة" : "Helpful answer");
    up.innerHTML = thumbUpIcon;
    var down = el("button", "w-rate-btn", row);
    down.type = "button";
    down.setAttribute("aria-label", RTL ? "إجابة غير مفيدة" : "Unhelpful answer");
    down.innerHTML = thumbDownIcon;
    // Thumbs are vertical affordances — never mirror them in RTL.
    var sent = false;
    function rate(rating) {
      if (sent) return;
      sent = true;
      up.disabled = true;
      down.disabled = true;
      (rating === "UP" ? up : down).className = "w-rate-btn active";
      fetch(API_BASE + "/api/widget/" + PUBLIC_ID + "/rate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          conversationId: conversationId,
          sessionToken: sessionToken,
          messageId: messageId,
          rating: rating,
        }),
      })
        .then(function (r) {
          if (!r.ok) throw new Error("rate-rejected");
          while (row.firstChild) row.removeChild(row.firstChild);
          var thanks = el("span", "w-rate-thanks", row);
          // Localized — the hardcoded Arabic string leaked into EN host sites.
          thanks.textContent = RTL ? "شكرًا لتقييمك" : "Thanks for your feedback!";
          thanks.dir = RTL ? "rtl" : "ltr";
        })
        .catch(function () {
          // Non-2xx / network — keep the controls usable, show nothing.
          sent = false;
          up.disabled = false;
          down.disabled = false;
          up.className = "w-rate-btn";
          down.className = "w-rate-btn";
        });
    }
    up.onclick = function () { rate("UP"); };
    down.onclick = function () { rate("DOWN"); };
    msgs.scrollTop = msgs.scrollHeight;
  }

  /** Public config (prompt starters, branding, auto-open, avatar letter) — optional, fails silent. */
  function loadConfig() {
    fetch(API_BASE + "/api/widget/" + PUBLIC_ID + "/config")
      .then(function (r) {
        if (!r.ok) throw new Error("config " + r.status);
        return r.json();
      })
      .then(function (c) {
        if (!c || c.active === false) {
          // paused/pausing agent — the session boot owns that UX (its 404
          // path renders the distinct, actionable failure). A deferred fresh
          // boot must still run: without it the widget would sit dead.
          if (bootDeferred) {
            bootDeferred = false;
            boot();
          }
          return;
        }
        // AGENT language (S1) — wins over the data-lang/navigator boot guess;
        // the conversation language is the agent's defaultLanguage.
        if (c.lang === "ar" || c.lang === "en") applyLang(c.lang);
        if (Array.isArray(c.suggestedPrompts)) {
          suggestedPrompts = c.suggestedPrompts
            .filter(function (p) { return typeof p === "string" && p.trim(); })
            .slice(0, 4);
        }
        if (typeof c.showBranding === "boolean") SHOW_BRANDING = c.showBranding;
        if (typeof c.hideBranding === "boolean") HIDE_BRANDING = c.hideBranding;
        // Badge stays visible only when BOTH toggles allow it (legacy
        // showBranding:false and the v2 hideBranding:true both white-label).
        if (brandEl && !preChatEl) brandEl.style.display = SHOW_BRANDING && !HIDE_BRANDING ? "" : "none";
        if (typeof c.avatarInitial === "string" && c.avatarInitial.trim()) {
          AVATAR_INITIAL = graphemeSlice(c.avatarInitial.trim(), 2);
        }
        applyAvatar(); // no-op before boot renders the header — idempotent afterwards
        if (c.delay !== undefined && c.delay !== null) {
          var d = Number(c.delay);
          if (isFinite(d)) AUTO_OPEN_DELAY = Math.max(0, Math.min(60, Math.floor(d)));
        }
        scheduleAutoOpen();
        renderChips(); // no-op unless the boot render already finished on a fresh thread
        /* ISSUE-127 C3 — pre-chat gate. Armed ONLY for a fresh visitor on an
           agent that enabled the form (the config route already degrades an
           enabled-but-empty config to disabled). The handshake stays deferred
           until the form is submitted; any other config boots now. */
        if (bootDeferred) {
          bootDeferred = false;
          var pc = c.preChat;
          if (pc && pc.enabled === true && (pc.askName === true || pc.askPhone === true)) {
            PRECHAT = { askName: pc.askName === true, askPhone: pc.askPhone === true };
            buildPreChat();
          } else {
            boot();
          }
        }
      })
      .catch(function () {
        /* config is decorative — defaults hold (PII-free default = straight
           boot; a stuck deferred boot would strand the visitor pre-chat). */
        if (bootDeferred) {
          bootDeferred = false;
          boot();
        }
      });
  }

  /** Session handshake. ISSUE-127 C3: the optional (name, phone) pair comes
   *  from the pre-chat form submit — it rides the SAME POST (no extra
   *  round-trip) and is only ever sent when the agent enabled the form. */
  function boot(visitorName, visitorPhone) {
    var hist = store(LS_HISTORY) || [];
    history = hist.slice(-MAX_HISTORY);
    history.forEach(function (m) {
      if (m.id) seenIds[m.id] = 1;
    });
    fetch(API_BASE + "/api/widget/" + PUBLIC_ID + "/session", {
      method: "POST",
      headers: { "content-type": "application/json" },
      // Echo-verify resume: re-present the stored capability pair so the
      // server can verify it (hash-at-rest — the raw token is never stored
      // server-side). No provable pair ⇒ a fresh thread is issued.
      body: JSON.stringify({
        visitorId: getVisitorId(),
        conversationId: conversationId || undefined,
        sessionToken: sessionToken || undefined,
        visitorName: visitorName || undefined,
        visitorPhone: visitorPhone || undefined,
      }),
    })
      .then(function (r) {
        if (!r.ok) {
          // Distinct, actionable boot failures — "reload the page" never fixes
          // a wrong publicId (404) or a non-allowlisted domain (403).
          return r
            .json()
            .catch(function () { return null; })
            .then(function (j) {
              var err = new Error((j && j.message) || "");
              err.status = r.status;
              err.handled = true;
              throw err;
            });
        }
        return r.json();
      })
      .then(function (s) {
        booted = true;
        COLOR = s.color || COLOR;
        DISPLAY_NAME = s.displayName || DISPLAY_NAME;
        POSITION = s.position === "start" ? "start" : "end";
        conversationId = s.conversationId;
        sessionToken = s.sessionToken || sessionToken;
        if (sessionToken) store(LS_STOKEN, sessionToken);
        store(LS_CONV, s.conversationId);
        applyConfig();
        var launcher = root.querySelector(".w-launcher");
        var head = root.querySelector(".w-head");
        if (launcher) launcher.style.background = COLOR;
        if (head) head.style.background = COLOR;
        root.querySelector(".w-name").textContent = DISPLAY_NAME;
        if (panel) panel.setAttribute("aria-label", DISPLAY_NAME);
        applyAvatar(); // display name settled — re-derive the header letter
        var greeting = s.greeting || GREETING;
        if (!history.length) {
          bubble(greeting, "bot");
          history = [{ who: "bot", text: greeting }];
          store(LS_HISTORY, history);
        } else {
          history.forEach(function (m) {
            bubble(m.text, m.who, m.cite);
          });
        }
        renderChips(); // starters — only while no visitor turn exists yet
        // ISSUE-127 C3 — the handshake landed: retire the pre-chat form and
        // reveal the chat surfaces (log, attribution, composer).
        if (preChatEl) hidePreChat();
      })
      .catch(function (err) {
        // Boot failure must be visible AND block the composer — a silent
        // dead-send (typing into a void) is the worst possible feedback.
        booted = false;
        if (input) {
          input.disabled = true;
          input.placeholder = RTL ? "المحادثة غير متاحة الآن" : "Chat unavailable";
        }
        if (sendBtn) sendBtn.disabled = true;
        var msg = RTL ? "تعذر تحميل المحادثة — أعد تحميل الصفحة" : "Could not load chat — reload the page";
        if (err && err.handled) {
          if (err.status === 404) msg = RTL
            ? "رقم الوكيل في كود التضمين غير صحيح — راجع data-agent"
            : "Invalid agent id — check the data-agent value in the embed snippet";
          else if (err.status === 403) msg = RTL
            ? "هذا النطاق غير مصرح له بهذا الوكيل — أضِفه إلى قائمة النطاقات المسموحة"
            : "This domain is not allowlisted for this agent";
          else if (err.status === 429 && err.message) msg = err.message;
          else if (err.message) msg = err.message;
        }
        if (preChatEl) {
          // ISSUE-127 C3 — the form is the live surface (the log is hidden
          // behind it): surface the failure inline and re-arm the continue
          // button so the visitor can retry without losing their entries.
          // VALIDATION gets a form-specific line — the shared VALIDATION copy
          // talks about "messages", which reads wrong on an identity form.
          var formMsg = err && err.handled && err.code === "VALIDATION"
            ? (RTL ? "تحقق من البيانات المدخلة ثم أعد المحاولة" : "Please check your entries and try again")
            : err && err.handled
              ? errText(err.code, msg)
              : msg;
          showPreChatError(formMsg);
          if (preGoBtn) preGoBtn.disabled = false;
          return;
        }
        sysMsg(msg);
      });
  }

  /**
   * Capability-loss recovery. A 404 from the messages poll means the saved
   * (conversationId, sessionToken) pair no longer matches a live conversation
   * — the thread was deleted or pruned server-side (dev DB resets, retention
   * sweeps). The old poll treated EVERY failure as transient, so a stale pair
   * 404'd every 4s for the page's lifetime: unread badges never updated, logs
   * filled with NOT_FOUND noise, and the visitor silently lost live updates.
   * Recovery: re-handshake WITHOUT the dead pair (server mints a fresh thread),
   * swap the capability pair in memory + storage, and let polling continue.
   * Visible history stays — only the server-side thread is new.
   */
  var recovering = false;
  function recoverSession() {
    if (recovering) return; // single-flight — overlapping handshakes mint threads
    recovering = true;
    fetch(API_BASE + "/api/widget/" + PUBLIC_ID + "/session", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ visitorId: getVisitorId() }),
    })
      .then(function (r) {
        if (r.status === 404 || r.status === 403) {
          // The agent itself is gone/unembedded — no handshake can succeed.
          // Stop the poller (same terminal state as boot failure) instead of
          // retrying a dead handshake every 4s.
          if (pollTimer) clearInterval(pollTimer);
          throw new Error("agent gone");
        }
        return r.ok ? r.json() : null;
      })
      .then(function (s) {
        if (!s || typeof s.conversationId !== "string") return; // transient — next poll 404 retries
        conversationId = s.conversationId;
        sessionToken = s.sessionToken || sessionToken;
        if (sessionToken) store(LS_STOKEN, sessionToken);
        store(LS_CONV, s.conversationId);
        seenIds = {}; // new thread — its SYSTEM/AI rows must be allowed to render
        sysMsg(RTL ? "بدأت محادثة جديدة" : "Started a new conversation");
      })
      .catch(function () { /* handled above or transient */ })
      .then(function () { recovering = false; });
  }

  /**
   * Polls visitor-visible messages (AGENT replies + SYSTEM notices). Internal
   * staff NOTEs are never returned by the endpoint. Every row not already seen
   * renders — silent priming previously marked whole history windows as seen
   * WITHOUT rendering them, permanently swallowing staff replies that arrived
   * while the panel was closed.
   */
  function poll() {
    // Disconnect check FIRST — the previous placement (after the panel/hidden
    // guards) never ran while the panel was closed, the normal state, so a
    // swept widget leaked its 4s interval for the page's lifetime.
    if (!root || !root.isConnected) {
      clearInterval(pollTimer);
      return;
    }
    if (!booted || !conversationId || !sessionToken || streaming || document.hidden) return;
    // Closed panel: the poll now CONTINUES (was an early return) but only
    // counts unseen rows into the launcher badge — nothing renders and no
    // seenId is written while closed, so every row still renders on open
    // (the silent-priming bug this poll was built against stays fixed).
    var panelClosed = !panel || !panel.classList.contains("open");
    // POST (not GET): the capability pair must stay out of URLs — proxies,
    // access logs and analytics routinely capture query strings.
    fetch(API_BASE + "/api/widget/" + PUBLIC_ID + "/messages", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ conversationId: conversationId, sessionToken: sessionToken }),
    })
      .then(function (r) {
        // 404 = capability pair is dead (thread deleted/pruned server-side).
        // Anything else (429, 5xx, network) stays transient — the catch below
        // lets the next tick retry.
        if (r.status === 404) {
          recoverSession();
          return null;
        }
        if (!r.ok) throw new Error("bad");
        return r.json();
      })
      .then(function (d) {
        if (!d) return; // 404 path — recovery already kicked off
        // The response may land while a send() stream is active — rows it
        // carries are the in-flight reply and would duplicate the streaming
        // bubble (the stream only marks them seen on its done event).
        if (streaming) return;
        if (panelClosed) {
          var newWhileClosed = 0;
          (d.messages || []).forEach(function (m) {
            if (!seenIds[m.id] && (m.senderType === "AGENT" || m.senderType === "SYSTEM" || m.senderType === "AI")) newWhileClosed++;
          });
          if (newWhileClosed > 0) {
            unreadClosed += newWhileClosed;
            if (unreadBadge) {
              unreadBadge.textContent = unreadClosed > 9 ? "9+" : String(unreadClosed);
              unreadBadge.classList.add("show");
            }
          }
          return; // nothing renders while closed — rows stay unseen for open
        }
        (d.messages || []).forEach(function (m) {
          if (seenIds[m.id]) return;
          if (m.senderType !== "AGENT" && m.senderType !== "SYSTEM" && m.senderType !== "AI") return;
          if (m.senderType === "SYSTEM" && lastSseError && m.content === lastSseError) {
            // Already shown live by the SSE error event — don't render it twice.
            lastSseError = null;
            seenIds[m.id] = 1;
            return;
          }
          seenIds[m.id] = 1;
          if (m.senderType === "SYSTEM") {
            sysMsg(m.content);
          } else {
            var pb = bubble(m.content, "bot");
            pushHistory({ who: "bot", text: m.content, id: m.id });
            // Only AI answers carry the rating row — never staff (AGENT) replies.
            if (m.senderType === "AI") attachRating(pb, m.id);
          }
          hideChips(); // any delivered message ends the fresh-conversation state
        });
      })
      .catch(function () { /* transient — next tick retries */ });
  }

  function toggle() {
    // Any manual open/close is an explicit visitor intent on this page load —
    // it cancels a pending auto-open AND disables future auto-opens.
    userToggled = true;
    if (autoOpenTimer !== null) {
      clearTimeout(autoOpenTimer);
      autoOpenTimer = null;
    }
    if (panel && panel.classList.contains("open")) {
      closePanel();
    } else {
      openPanel(true);
    }
  }
  function launcherFocus() {
    var l = root && root.querySelector(".w-launcher");
    if (l) l.focus();
  }

  function send() {
    var text = (input.value || "").trim();
    if (!text || streaming || !booted || !conversationId || !sessionToken) return;
    hideChips(); // any visitor send retires the starter chips
    input.value = "";
    bubble(text, "user");
    pushHistory({ who: "user", text: text });
    streaming = true;
    sendBtn.disabled = true;
    // Screen readers would otherwise re-announce the growing bubble on every
    // SSE delta (aria-live="polite" on the log) — mark the region busy until
    // the stream finishes and announce the completed message once.
    msgs.setAttribute("aria-busy", "true");
    msgs.appendChild(typing); // stay under the latest bubble — history/greeting append after it
    typing.style.display = "flex";
    msgs.scrollTop = msgs.scrollHeight;

    var botBubble = null;
    var acc = "";
    fetch(API_BASE + "/api/widget/" + PUBLIC_ID + "/message", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ visitorId: getVisitorId(), sessionToken: sessionToken, conversationId: conversationId, message: text }),
    })
      .then(function (res) {
        if (!res.ok || !res.body) {
          // Surface a LOCALIZED server rejection (rate limits, quota, …) — the
          // server copy is Arabic-only and would leak into EN host sites.
          return res
            .json()
            .catch(function () { return null; })
            .then(function (j) {
              var err = new Error("");
              err.handled = true;
              err.code = j && j.code;
              err.serverMessage = j && j.message;
              throw err;
            });
        }
        var reader = res.body.getReader();
        var decoder = new TextDecoder();
        var buf = "";
        function pump() {
          return reader.read().then(function (r) {
            if (r.done) return finish();
            buf += decoder.decode(r.value, { stream: true });
            var lines = buf.split("\n");
            buf = lines.pop() || "";
            lines.forEach(function (line) {
              line = line.trim();
              if (line.indexOf("data:") !== 0) return;
              var payload = line.slice(5).trim();
              if (!payload || payload === "[DONE]") return;
              try {
                var ev = JSON.parse(payload);
                if (ev.type === "meta") {
                  if (ev.conversationId) {
                    conversationId = ev.conversationId;
                    store(LS_CONV, conversationId); // fallback-create path: keep storage in sync with the new thread
                  }
                  pendingCites = ev.sources || null;
                }
                if (ev.type === "delta") {
                  if (!botBubble) {
                    typing.style.display = "none";
                    botBubble = bubble("", "bot");
                  }
                  acc += ev.text || "";
                  botBubble.textContent = acc;
                  botBubble.dir = dirOf(acc);
                  msgs.scrollTop = msgs.scrollHeight;
                }
                if (ev.type === "done") {
                  if (ev.messageId) {
                    seenIds[ev.messageId] = 1;
                    lastDoneId = ev.messageId; // kept with history so a restore won't re-render it
                  }
                }
                if (ev.type === "action" && ev.action === "escalated") {
                  sysMsg(RTL ? "تم تحويلك لأحد أعضاء الفريق 🤝" : "Transferring you to our team 🤝");
                }
                if (ev.type === "error") {
                  typing.style.display = "none";
                  lastSseError = ev.message || null; // the poll must not render the same error again
                  sysMsg(errText(ev.code, ev.message));
                }
              } catch {}
            });
            return pump();
          });
        }
        return pump();
      })
      .catch(function (err) {
        typing.style.display = "none";
        sysMsg(
          (err && err.handled && errText(err.code, err.serverMessage)) ||
            (RTL ? "تعذر الإرسال — تحقق من اتصالك" : "Send failed — check connection"),
        );
        // Draft restore: the input was cleared optimistically — if NOTHING
        // streamed the visitor gets their text back instead of retyping it.
        if (!acc) {
          input.value = text;
          input.focus();
          var left = 2000 - text.length;
          countEl.textContent = String(left);
          countEl.className = left <= 200 ? "w-count show" : "w-count";
        }
        streaming = false;
        sendBtn.disabled = false;
        msgs.removeAttribute("aria-busy");
        msgs.scrollTop = msgs.scrollHeight;
      });

    function finish() {
      typing.style.display = "none";
      msgs.removeAttribute("aria-busy");
      if (acc) {
        var citeText = "";
        if (pendingCites && pendingCites.length) {
          // Citation parity with the in-app surfaces — the landing hero mock
          // advertises a citation chip, so the real widget must show sources.
          var titles = [];
          for (var i = 0; i < pendingCites.length && titles.length < 3; i++) {
            if (pendingCites[i] && pendingCites[i].title) titles.push(pendingCites[i].title);
          }
          if (titles.length) citeText = (RTL ? "المصادر: " : "Sources: ") + titles.join(RTL ? "، " : ", ");
        }
        if (botBubble && citeText) appendCite(botBubble, citeText);
        pushHistory({ who: "bot", text: acc, cite: citeText || undefined, id: lastDoneId || undefined });
        // Streamed AI answer completed — offer the rating row (needs the
        // done-event message id; attachRating re-checks the capability pair).
        if (botBubble && lastDoneId) attachRating(botBubble, lastDoneId);
      }
      pendingCites = null;
      lastDoneId = null;
      streaming = false;
      sendBtn.disabled = false;
      msgs.scrollTop = msgs.scrollHeight;
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
