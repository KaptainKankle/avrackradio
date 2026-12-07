/* AvRack Radio web player. No dependencies. Reads window.AVRACK_CONFIG. */
(function () {
  "use strict";

  var cfg = window.AVRACK_CONFIG;
  var $ = function (sel) { return document.querySelector(sel); };
  var store = {
    get: function (k, d) { try { var v = localStorage.getItem("avrack." + k); return v === null ? d : v; } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem("avrack." + k, v); } catch (e) { /* private mode */ } }
  };

  var player = $("#player");
  var audio = $("[data-audio]");
  var playBtn = $("[data-play]");
  var muteBtn = $("[data-mute]");
  var vol = $("[data-volume]");
  var badge = $("[data-state-badge]");
  var titleEl = $("[data-now-title]");
  var subEl = $("[data-now-sub]");
  var statusEl = $("[data-status]");
  var segEl = $("[data-source-group]");

  var serverKeys = Object.keys(cfg.servers);
  var current = store.get("server", cfg.preferredServer);
  if (!cfg.servers[current]) current = serverKeys[0];

  var wantPlaying = false;   // user intent
  var triedFallback = false; // one automatic fallback per press of play
  var connectTimer = null;
  var metaTimer = null;
  var lastTitle = "";

  /* ---------- helpers ---------- */

  function streamOf(key) { return cfg.servers[key].streams.high; }
  function otherServer(key) { return serverKeys.filter(function (k) { return k !== key; })[0]; }
  function isBlockedMixed(url) { return location.protocol === "https:" && /^http:/i.test(url); }

  function setStatus(text, kind) {
    statusEl.textContent = text || "";
    statusEl.className = "status" + (kind ? " " + kind : "");
  }

  function setState(state) {
    player.classList.toggle("is-playing", state === "playing");
    player.classList.toggle("is-loading", state === "loading");
    badge.textContent = state === "playing" ? "Live" : state === "loading" ? "Connecting" : "Ready";
    playBtn.setAttribute("aria-label", state === "idle" ? "Play" : "Stop");
    if ("mediaSession" in navigator) {
      navigator.mediaSession.playbackState = state === "playing" ? "playing" : "paused";
    }
  }

  function setSub() {
    var s = streamOf(current);
    subEl.textContent = s.bitrate + " " + s.codec + " · " + cfg.servers[current].label;
  }

  /* ---------- playback ---------- */

  function start() {
    var s = streamOf(current);
    wantPlaying = true;
    clearTimeout(connectTimer);
    setState("loading");
    setStatus("Connecting to " + cfg.servers[current].label + "…");

    if (isBlockedMixed(s.url)) {
      fail("This page is on https, so your browser blocks the http stream. Use a link below in your own player.");
      return;
    }

    // Always load fresh, so a resumed stream is live, not minutes behind.
    audio.src = s.url + (s.url.indexOf("?") === -1 ? "?" : "&") + "t=" + Date.now();
    var p = audio.play();
    if (p && p.catch) p.catch(function (err) {
      if (err && err.name === "NotAllowedError") { stop(); setStatus("Press play to start.", ""); }
      // Other errors arrive through the "error" event.
    });

    connectTimer = setTimeout(function () {
      if (audio.paused || audio.readyState < 3) onError();
    }, 12000);
  }

  function stop() {
    wantPlaying = false;
    clearTimeout(connectTimer);
    audio.pause();
    audio.removeAttribute("src");
    audio.load(); // drops the connection so it stops using bandwidth
    setState("idle");
  }

  function fail(msg) {
    stop();
    setStatus(msg, "err");
  }

  function onError() {
    if (!wantPlaying) return;
    clearTimeout(connectTimer);
    var other = otherServer(current);
    if (other && !triedFallback) {
      triedFallback = true;
      var from = cfg.servers[current].label;
      selectServer(other, false);
      setStatus(from + " didn’t answer, trying " + cfg.servers[current].label + "…", "warn");
      start();
      return;
    }
    fail("Couldn’t reach the stream. It may be down for a moment; try again shortly.");
  }

  audio.addEventListener("playing", function () {
    clearTimeout(connectTimer);
    setState("playing");
    setStatus(triedFallback ? "Playing from " + cfg.servers[current].label + "." : "");
    refreshMeta();
  });
  audio.addEventListener("waiting", function () { if (wantPlaying) setState("loading"); });
  audio.addEventListener("error", function () { if (audio.getAttribute("src")) onError(); });
  audio.addEventListener("ended", function () { if (wantPlaying) onError(); }); // server dropped us

  playBtn.addEventListener("click", function () {
    if (wantPlaying) { stop(); setStatus(""); }
    else { triedFallback = false; start(); }
  });

  document.addEventListener("keydown", function (e) {
    if (e.code !== "Space" || e.target.closest("input, button, a, textarea")) return;
    e.preventDefault();
    playBtn.click();
  });

  /* ---------- volume ---------- */

  function applyVolume(v) {
    audio.volume = v / 100;
    vol.value = v;
    vol.style.setProperty("--fill", v + "%");
    player.classList.toggle("is-muted", audio.muted || v === 0);
    muteBtn.setAttribute("aria-label", audio.muted ? "Unmute" : "Mute");
  }
  vol.addEventListener("input", function () {
    audio.muted = false;
    applyVolume(+vol.value);
    store.set("volume", vol.value);
  });
  muteBtn.addEventListener("click", function () {
    audio.muted = !audio.muted;
    applyVolume(+vol.value);
  });
  applyVolume(+store.get("volume", 80));

  /* ---------- server switch ---------- */

  function selectServer(key, restart) {
    current = key;
    store.set("server", key);
    Array.prototype.forEach.call(segEl.children, function (b) {
      var on = b.dataset.key === key;
      b.setAttribute("aria-checked", on);
      b.tabIndex = on ? 0 : -1;
    });
    setSub();
    lastTitle = "";
    if (restart && wantPlaying) { triedFallback = true; start(); }
    refreshMeta();
  }

  serverKeys.forEach(function (key) {
    var b = document.createElement("button");
    b.type = "button";
    b.setAttribute("role", "radio");
    b.dataset.key = key;
    b.textContent = cfg.servers[key].label;
    b.addEventListener("click", function () { if (key !== current) selectServer(key, true); });
    segEl.appendChild(b);
  });
  segEl.addEventListener("keydown", function (e) {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    var i = serverKeys.indexOf(current) + (e.key === "ArrowRight" ? 1 : -1);
    var key = serverKeys[(i + serverKeys.length) % serverKeys.length];
    selectServer(key, true);
    segEl.querySelector('[data-key="' + key + '"]').focus();
  });

  /* ---------- now playing ---------- */

  function showTitle(t) {
    t = (t || "").trim();
    if (!t || t === lastTitle) return;
    lastTitle = t;
    titleEl.textContent = t;
    titleEl.title = t;
    document.title = t + " · " + cfg.stationName;
    if ("mediaSession" in navigator && window.MediaMetadata) {
      var parts = t.split(" - ");
      navigator.mediaSession.metadata = new MediaMetadata({
        title: parts.length > 1 ? parts.slice(1).join(" - ") : t,
        artist: parts.length > 1 ? parts[0] : cfg.stationName,
        album: cfg.stationName,
        artwork: [{ src: new URL("assets/logo.svg", location.href).href, sizes: "512x512", type: "image/svg+xml" }]
      });
    }
  }

  function mountPath(url) {
    try { return new URL(url).pathname.replace(/\/+$/, ""); } catch (e) { return ""; }
  }

  // Icecast: status-json.xsl, which Icecast 2.4+ serves with CORS headers.
  function icecastTitle(server, done) {
    fetch(server.statusUrl, { cache: "no-store" })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        var src = j && j.icestats && j.icestats.source;
        if (!src) return done("");
        if (!Array.isArray(src)) src = [src];
        var want = mountPath(server.streams.high.url);
        var hit = src.filter(function (s) { return mountPath(s.listenurl || "") === want; })[0] || src[0];
        var t = hit.title || "";
        if (hit.artist && t.indexOf(hit.artist) === -1) t = hit.artist + " - " + t;
        done(t);
      })
      .catch(function () { done(""); });
  }

  // SHOUTcast DNAS v2: /stats?sid=N&json=1 supports a JSONP callback,
  // which works even though the server sends no CORS headers.
  var jsonpN = 0;
  function shoutcastTitle(server, done) {
    var name = "__avrackSC" + (++jsonpN);
    var tag = document.createElement("script");
    var finished = false;
    function finish(t) {
      if (finished) return;
      finished = true;
      delete window[name];
      tag.remove();
      done(t);
    }
    window[name] = function (j) { finish((j && j.songtitle) || ""); };
    tag.onerror = function () { finish(""); };
    setTimeout(function () { finish(""); }, 8000);
    tag.src = server.statusUrl + (server.statusUrl.indexOf("?") === -1 ? "?" : "&") + "callback=" + name;
    document.head.appendChild(tag);
  }

  function refreshMeta() {
    var server = cfg.servers[current];
    if (!server.statusUrl || isBlockedMixed(server.statusUrl)) return;
    var key = current;
    var fn = key === "shoutcast" ? shoutcastTitle : icecastTitle;
    fn(server, function (t) { if (key === current) showTitle(t); });
  }

  function scheduleMeta() {
    clearInterval(metaTimer);
    if (document.hidden && !wantPlaying) return;
    metaTimer = setInterval(refreshMeta, (cfg.nowPlayingInterval || 15) * 1000);
  }
  document.addEventListener("visibilitychange", function () { if (!document.hidden) refreshMeta(); scheduleMeta(); });

  if ("mediaSession" in navigator) {
    navigator.mediaSession.setActionHandler("play", function () { if (!wantPlaying) playBtn.click(); });
    navigator.mediaSession.setActionHandler("pause", function () { if (wantPlaying) playBtn.click(); });
    navigator.mediaSession.setActionHandler("stop", function () { if (wantPlaying) playBtn.click(); });
  }

  /* ---------- stream links ---------- */

  function playlistHref(kind, title, url) {
    var body = kind === "pls"
      ? "[playlist]\nNumberOfEntries=1\nFile1=" + url + "\nTitle1=" + title + "\nLength1=-1\nVersion=2\n"
      : "#EXTM3U\n#EXTINF:-1," + title + "\n" + url + "\n";
    var type = kind === "pls" ? "audio/x-scpls" : "audio/x-mpegurl";
    return URL.createObjectURL(new Blob([body], { type: type }));
  }

  function el(tag, attrs, kids) {
    var n = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === "text") n.textContent = attrs[k]; else n.setAttribute(k, attrs[k]);
    });
    (kids || []).forEach(function (c) { n.appendChild(c); });
    return n;
  }

  function copy(text, btn) {
    var ok = function () {
      btn.textContent = "Copied";
      btn.classList.add("done");
      setTimeout(function () { btn.textContent = "Copy"; btn.classList.remove("done"); }, 1600);
    };
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(ok, function () { fallbackCopy(text); ok(); });
    } else { fallbackCopy(text); ok(); }
  }
  function fallbackCopy(text) {
    var t = el("textarea", { readonly: "" });
    t.value = text;
    t.style.position = "fixed"; t.style.opacity = "0";
    document.body.appendChild(t);
    t.select();
    try { document.execCommand("copy"); } catch (e) { /* ignore */ }
    t.remove();
  }

  var grid = $("[data-stream-grid]");
  var qualityNames = { high: "High quality", mobile: "Mobile / low bandwidth" };
  serverKeys.forEach(function (key) {
    var server = cfg.servers[key];
    var card = el("article", { class: "server" }, [
      el("h3", { text: server.label })
    ]);
    Object.keys(server.streams).forEach(function (q) {
      var s = server.streams[q];
      var name = cfg.stationName + " (" + s.bitrate + " " + s.codec + ", " + server.label + ")";
      var slug = "avrack-" + key + "-" + q;
      var input = el("input", { type: "text", readonly: "", value: s.url, "aria-label": name + " URL" });
      input.addEventListener("focus", function () { input.select(); });
      var btn = el("button", { type: "button", class: "chip", text: "Copy" });
      btn.addEventListener("click", function () { copy(s.url, btn); });
      card.appendChild(el("div", { class: "stream" }, [
        el("div", { class: "stream-head" }, [
          el("strong", { text: qualityNames[q] || q }),
          el("span", { text: s.bitrate + " " + s.codec })
        ]),
        el("div", { class: "url-row" }, [input, btn]),
        el("div", { class: "files" }, [
          el("a", { class: "chip", href: playlistHref("pls", name, s.url), download: slug + ".pls", text: "Download .pls" }),
          el("a", { class: "chip", href: playlistHref("m3u", name, s.url), download: slug + ".m3u", text: "Download .m3u" }),
          el("a", { class: "chip", href: s.url, target: "_blank", rel: "noopener", text: "Open direct" })
        ])
      ]));
    });
    grid.appendChild(card);
  });

  /* ---------- init ---------- */

  $("[data-tagline]").textContent = cfg.tagline + ".";
  $("[data-year]").textContent = new Date().getFullYear();
  selectServer(current, false);
  setState("idle");
  scheduleMeta();
  if (isBlockedMixed(streamOf(current).url)) {
    setStatus("Heads up: this page is served over https and the streams are http, so browsers may block the web player. The links below still work in any player.", "warn");
  }
})();
