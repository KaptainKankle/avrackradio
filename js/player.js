/* AvRack Radio site. No dependencies. Reads window.AVRACK_CONFIG (js/config.js). */
(function () {
  "use strict";

  var cfg = window.AVRACK_CONFIG;
  var P = cfg.player;
  var $ = function (sel) { return document.querySelector(sel); };
  var $$ = function (sel) { return Array.prototype.slice.call(document.querySelectorAll(sel)); };
  var store = {
    get: function (k, d) { try { var v = localStorage.getItem("avrack." + k); return v === null ? d : v; } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem("avrack." + k, v); } catch (e) { /* private mode */ } }
  };
  var LOGO = "assets/logo.svg";

  var body = document.body;
  var audio = $("[data-audio]");
  var playBtns = $$("[data-play]");
  var el = {
    badgeText: $("[data-badge-text]"), title: $("[data-np-title]"), artist: $("[data-np-artist]"),
    meta: $("[data-np-meta]"), status: $("[data-status]"), quality: $("[data-quality]"),
    cover: $("[data-cover-img]"), coverFallback: $("[data-cover-fallback]"), ambient: $("[data-ambient]"),
    links: $("[data-np-links]"), apple: $("[data-np-apple]"), youtube: $("[data-np-youtube]"),
    mini: $("[data-mini]"), miniArt: $("[data-mini-art]"), miniTitle: $("[data-mini-title]"), miniArtist: $("[data-mini-artist]"),
    vol: $("[data-volume]"), mute: $("[data-mute]"),
    recent: $("[data-recent]"), recentEmpty: $("[data-recent-empty]"), recentNote: $("[data-recent-note]")
  };

  var secure = location.protocol === "https:";
  function blocked(url) { return secure && /^http:/i.test(url || ""); }
  function withParam(url, k, v) { return url + (url.indexOf("?") === -1 ? "?" : "&") + k + "=" + v; }

  var qualityKeys = Object.keys(P.streams);
  var quality = store.get("quality", "high");
  if (!P.streams[quality]) quality = qualityKeys[0];
  function stream() { return P.streams[quality]; }

  /* ================= playback ================= */

  var wantPlaying = false, retried = false, connectTimer = null;
  var startedAt = 0;            // when start() last ran, to ignore pause events caused by our own reload
  var pausedBySystem = false;   // the device paused us (iOS does this in background tabs, calls, etc.)
  var lastTime = 0, lastProgress = 0;

  function setStatus(text, kind) {
    el.status.textContent = text || "";
    el.status.className = "status" + (kind ? " " + kind : "");
  }

  function setState(state) {
    body.classList.toggle("is-playing", state === "playing");
    body.classList.toggle("is-loading", state === "loading");
    el.badgeText.textContent = state === "playing" ? "On air" : state === "loading" ? "Connecting" : "Live";
    playBtns.forEach(function (b) { b.setAttribute("aria-label", state === "idle" ? "Play" : "Stop"); });
    if ("mediaSession" in navigator) navigator.mediaSession.playbackState = state === "playing" ? "playing" : "paused";
  }

  function start() {
    var s = stream();
    wantPlaying = true;
    clearTimeout(connectTimer);
    if (blocked(s.url)) {
      fail("Your browser won't play this stream on a secure page yet. Use a link under “Listen anywhere” in your own player.");
      return;
    }
    setState("loading");
    pausedBySystem = false;
    startedAt = lastProgress = Date.now();
    // Always load fresh, so a resumed stream is live, not minutes behind.
    audio.src = withParam(s.url, "t", Date.now());
    var p = audio.play();
    if (p && p.catch) p.catch(function (err) {
      if (err && err.name === "NotAllowedError") { stop(); setStatus("Press play to start."); }
      // Other errors arrive through the "error" event.
    });
    connectTimer = setTimeout(function () { if (audio.paused || audio.readyState < 3) onError(); }, 12000);
  }

  function stop() {
    wantPlaying = false;
    clearTimeout(connectTimer);
    audio.pause();
    audio.removeAttribute("src");
    audio.load(); // drops the connection so it stops using bandwidth
    setState("idle");
  }

  function fail(msg) { stop(); setStatus(msg, "err"); }

  function onError() {
    if (!wantPlaying) return;
    clearTimeout(connectTimer);
    if (!retried) { retried = true; setStatus("Reconnecting…", "warn"); start(); return; }
    fail("Couldn’t reach the stream. It may be down for a moment; try again shortly.");
  }

  audio.addEventListener("playing", function () {
    clearTimeout(connectTimer);
    retried = false;
    setState("playing");
    setStatus("");
    refreshMeta();
  });
  audio.addEventListener("waiting", function () { if (wantPlaying) setState("loading"); });
  audio.addEventListener("error", function () { if (audio.getAttribute("src")) onError(); });
  audio.addEventListener("ended", function () { if (wantPlaying) onError(); }); // server dropped us
  audio.addEventListener("timeupdate", function () {
    if (audio.currentTime !== lastTime) { lastTime = audio.currentTime; lastProgress = Date.now(); }
  });

  // The device paused us, not the listener (iOS pauses audio in background tabs, on calls, etc.).
  // Show it honestly, and resume when the page is back if the browser allows it.
  audio.addEventListener("pause", function () {
    if (!wantPlaying || Date.now() - startedAt < 1500) return;
    wantPlaying = false;
    pausedBySystem = true;
    clearTimeout(connectTimer);
    setState("idle");
    setStatus("Paused by your device. Press play to resume.");
  });

  // Stall watchdog: playing but no progress for 15 s (weak signal, woke from sleep) → reconnect.
  setInterval(function () {
    if (!wantPlaying || audio.paused || document.hidden) return;
    if (Date.now() - lastProgress > 15000) { retried = false; setStatus("Reconnecting…", "warn"); start(); }
  }, 5000);

  function toggle() {
    if (casting) { castToggle(); return; }
    if (wantPlaying) { stop(); setStatus(""); }
    else { retried = false; setStatus(""); start(); }
  }
  playBtns.forEach(function (b) { b.addEventListener("click", toggle); });

  document.addEventListener("keydown", function (e) {
    if (e.code !== "Space" || e.target.closest("input, button, a, textarea, select")) return;
    e.preventDefault();
    toggle();
  });

  /* ================= volume ================= */

  function applyVolume(v) {
    audio.volume = v / 100;
    el.vol.value = v;
    el.vol.style.setProperty("--fill", v + "%");
    body.classList.toggle("is-muted", audio.muted || v === 0);
    el.mute.setAttribute("aria-label", audio.muted ? "Unmute" : "Mute");
  }
  el.vol.addEventListener("input", function () { audio.muted = false; applyVolume(+el.vol.value); store.set("volume", el.vol.value); });
  el.mute.addEventListener("click", function () { audio.muted = !audio.muted; applyVolume(+el.vol.value); });
  // Start at full volume so the device's own volume is in charge; the slider only turns it down.
  applyVolume(+store.get("volume", 100));

  /* ================= quality ================= */

  function renderQuality() {
    el.quality.innerHTML = "";
    qualityKeys.forEach(function (k) {
      var s = P.streams[k];
      var b = document.createElement("button");
      b.type = "button";
      b.setAttribute("role", "radio");
      b.setAttribute("aria-checked", k === quality);
      b.tabIndex = k === quality ? 0 : -1;
      b.title = s.bitrate + " " + s.codec;
      b.textContent = s.label || k;
      b.addEventListener("click", function () { setQuality(k); });
      el.quality.appendChild(b);
    });
    var cur = stream();
    el.meta.textContent = cur.bitrate + " " + cur.codec + " · Icecast";
  }
  function setQuality(k) {
    if (k === quality) return;
    quality = k;
    store.set("quality", k);
    renderQuality();
    if (casting) { castLoad(); return; }
    if (wantPlaying) { retried = false; start(); }
  }
  el.quality.addEventListener("keydown", function (e) {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    var i = (qualityKeys.indexOf(quality) + (e.key === "ArrowRight" ? 1 : -1) + qualityKeys.length) % qualityKeys.length;
    setQuality(qualityKeys[i]);
    el.quality.children[i].focus();
  });

  /* ================= now playing ================= */

  var lastTitle = "";

  function parseTitle(t) {
    var i = t.indexOf(" - ");
    return i > 0 ? { artist: t.slice(0, i).trim(), title: t.slice(i + 3).trim() } : { artist: "", title: t.trim() };
  }

  // Station artwork and the Apple/Deezer lookup run at the same time. Whichever cover is ready
  // first is shown; the station's own artwork replaces a looked-up one when it arrives, since it
  // is the exact cover from the file. The store link always comes from the lookup.
  var artTriedAt = 0;
  function loadArt(t, p) {
    artTriedAt = Date.now();
    var ownShown = false, anyShown = false;
    function ready(info) {
      if (!info) return Promise.resolve(null);
      return preload(info.art).then(function (ok) { return ok ? info : null; });
    }
    function show(info) {
      if (t !== lastTitle || !info) return;
      applyArt(info);
      setMediaSession(p, info);
      anyShown = true;
    }
    var own = stationArt(t).then(ready).then(function (info) { if (info) { show(info); ownShown = true; } });
    var found = lookupArt(t, true).then(function (info) {
      if (t === lastTitle && info && info.url) {
        el.apple.href = info.url;
        el.apple.textContent = info.artistPhoto ? "Find " + p.artist + " on " + info.source : "Find on " + info.source;
        el.apple.hidden = false;
      }
      return ready(info);
    }).then(function (info) { if (!ownShown) show(info); });
    // Nothing anywhere: show the logo rather than the previous song's cover.
    Promise.all([own, found]).then(function () { if (t === lastTitle && !anyShown) applyArt(null); });
  }

  function showNow(t) {
    t = (t || "").trim();
    if (!t) return;
    if (t === lastTitle) {
      // Same song, but no cover yet (e.g. the lookup failed while the device was asleep): try again.
      if (el.cover.hidden && Date.now() - artTriedAt > 30000) loadArt(t, parseTitle(t));
      return;
    }
    lastTitle = t;
    var p = parseTitle(t);
    el.title.textContent = p.title;
    el.title.title = p.title;
    el.artist.textContent = p.artist || cfg.stationName;
    el.miniTitle.textContent = p.title;
    el.miniArtist.textContent = p.artist || cfg.stationName;
    document.title = (p.artist ? p.artist + " – " : "") + p.title + " · " + cfg.stationName;
    el.youtube.href = "https://www.youtube.com/results?search_query=" + encodeURIComponent(t);
    el.apple.hidden = true;
    el.links.hidden = false;
    setMediaSession(p, null);
    // Keep the previous cover on screen until the new one has loaded (see loadArt).
    addLocal(t);
    if (remote) renderRecent(remote);
    loadArt(t, p);
  }

  // Troubleshooting: open the site with ?art and a label under the cover says where it came from.
  var artLabel = null;
  if (/[?&]art\b/.test(location.search)) {
    artLabel = document.createElement("p");
    artLabel.className = "art-source";
    el.cover.parentNode.parentNode.appendChild(artLabel);
  }
  function artSourceText(info) {
    if (!info || !info.art) return "Artwork: none found (logo)";
    if (info.own) return "Artwork: your RadioBOSS file";
    if (info.artistPhoto) return "Artwork: " + info.source + " (artist photo)";
    return "Artwork: " + info.source + (info.source === "Deezer" ? " (album cover)" : "");
  }

  function applyArt(info) {
    if (artLabel) artLabel.textContent = artSourceText(info);
    if (info && info.art) {
      el.cover.src = info.art;
      el.cover.alt = "Album art";
      el.cover.hidden = false;
      el.coverFallback.hidden = true;
      el.ambient.style.backgroundImage = 'url("' + info.art + '")';
      el.miniArt.src = info.thumb || info.art;
    } else {
      el.cover.hidden = true;
      el.coverFallback.hidden = false;
      el.ambient.style.backgroundImage = "";
      el.miniArt.src = LOGO;
    }
  }

  function setMediaSession(p, info) {
    if (!("mediaSession" in navigator) || !window.MediaMetadata) return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: p.title,
      artist: p.artist || cfg.stationName,
      album: cfg.stationName,
      artwork: info && info.art
        ? [{ src: info.art }] // size and format vary by source (own file, Apple, Deezer); let the device read them
        // PNG, not the SVG logo: iOS/iPadOS ignore SVG artwork in Now Playing.
        : [{ src: new URL("assets/icons/icon-512.png", location.href).href, sizes: "512x512", type: "image/png" }]
    });
  }
  if ("mediaSession" in navigator) {
    ["play", "pause", "stop"].forEach(function (a) {
      try {
        navigator.mediaSession.setActionHandler(a, function () {
          if ((a === "play") !== wantPlaying) toggle();
        });
      } catch (e) { /* unsupported action */ }
    });
  }

  function mountPath(url) { try { return new URL(url).pathname.replace(/\/+$/, ""); } catch (e) { return ""; } }

  // 1) Icecast status-json.xsl.  2) If that can't be read, the title inside the stream.
  var statusBroken = false;
  function fetchTitle(done) {
    var url = stream().url;
    if (!P.statusUrl || statusBroken || blocked(P.statusUrl)) return icyTitle(url, done);
    fetch(P.statusUrl, { cache: "no-store" })
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (j) {
        var src = j && j.icestats && j.icestats.source;
        if (!src) throw new Error("no sources");
        if (!Array.isArray(src)) src = [src];
        var want = mountPath(url);
        var hit = src.filter(function (s) { return mountPath(s.listenurl || "") === want; })[0] || src[0];
        var t = hit.title || "";
        if (hit.artist && t.indexOf(hit.artist) === -1) t = hit.artist + " - " + t;
        done(t);
      })
      .catch(function () { statusBroken = true; icyTitle(url, done); });
  }

  // In-stream (ICY) metadata: ask for "Icy-MetaData: 1", read up to the first
  // metadata block (about 16 KB), take StreamTitle, disconnect.
  function icyTitle(url, done) {
    if (blocked(url) || !window.fetch || !window.AbortController || !window.TextDecoder) return done("");
    var ctl = new AbortController();
    var timer = setTimeout(function () { ctl.abort(); }, 10000);
    function finish(t) { clearTimeout(timer); ctl.abort(); done(t || ""); }
    fetch(withParam(url, "meta", Date.now()), { headers: { "Icy-MetaData": "1" }, cache: "no-store", signal: ctl.signal })
      .then(function (r) {
        var metaint = parseInt(r.headers.get("icy-metaint"), 10);
        if (!r.ok || !metaint || !r.body) throw new Error("no icy metadata");
        var reader = r.body.getReader();
        var buf = new Uint8Array(metaint + 1 + 255 * 16);
        var have = 0;
        function pump() {
          return reader.read().then(function (res) {
            if (res.done) throw new Error("stream ended");
            var n = Math.min(res.value.length, buf.length - have);
            buf.set(res.value.subarray(0, n), have);
            have += n;
            if (have > metaint) {
              var len = buf[metaint] * 16;
              if (have >= metaint + 1 + len) return parseIcy(buf.subarray(metaint + 1, metaint + 1 + len));
            }
            return pump();
          });
        }
        return pump();
      })
      .then(finish, function () { finish(""); });
  }
  function parseIcy(bytes) {
    var s = new TextDecoder("utf-8").decode(bytes);
    if (s.indexOf("�") !== -1) s = new TextDecoder("windows-1252").decode(bytes);
    var m = /StreamTitle='([\s\S]*?)';(?=Stream\w+=|$)/.exec(s.replace(/\0+$/, ""));
    return m ? m[1] : "";
  }

  function refreshMeta() {
    fetchTitle(showNow);
    if (cfg.historyUrl) loadHistory();
  }

  var metaTimer = null;
  function scheduleMeta() {
    clearInterval(metaTimer);
    if (document.hidden && !wantPlaying) return;
    metaTimer = setInterval(refreshMeta, (cfg.nowPlayingInterval || 15) * 1000);
  }
  document.addEventListener("visibilitychange", function () {
    if (!document.hidden) {
      lastProgress = Date.now(); // progress events are throttled while hidden; don't mistake that for a stall
      refreshMeta();
      if (pausedBySystem) { retried = false; setStatus(""); start(); } // if not allowed, start() asks for a tap
    }
    scheduleMeta();
  });

  /* ================= album art ================= */

  var artCache = {};
  function norm(s) { return (s || "").toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]/g, ""); }
  function cleanTitle(s) { return s.replace(/\s*[\(\[][^\)\]]*[\)\]]/g, "").replace(/\s+(feat\.?|ft\.?)\s.*$/i, "").trim(); }

  function artistMatches(want, name) {
    var n = norm(name).slice(0, 8);
    return !want || norm(name).indexOf(want) !== -1 || want.indexOf(n) !== -1;
  }

  // Apple's iTunes search. Chrome/Firefox/Edge on iPhone and iPad get redirected to
  // the Apple Music app (a musics:// link) instead of results, so that fails there.
  function itunesArt(p, term) {
    return fetch("https://itunes.apple.com/search?media=music&entity=song&limit=8&term=" + encodeURIComponent(term))
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (j) {
        var want = norm(p.artist).slice(0, 8);
        var r = (j.results || []).filter(function (r) { return r.artworkUrl100 && artistMatches(want, r.artistName); })[0];
        return r ? {
          art: r.artworkUrl100.replace(/\/\d+x\d+bb\./, "/600x600bb."),
          thumb: r.artworkUrl100.replace(/\/\d+x\d+bb\./, "/120x120bb."),
          url: r.trackViewUrl || r.collectionViewUrl || "", source: "Apple Music"
        } : null;
      });
  }

  // Deezer's search, through JSONP (it sends no CORS headers). Works in every browser.
  var jsonpN = 0;
  function jsonp(url) {
    return new Promise(function (resolve, reject) {
      var name = "__avrackCb" + (++jsonpN);
      var tag = document.createElement("script");
      var timer = setTimeout(function () { done(); reject(new Error("timeout")); }, 8000);
      function done() { clearTimeout(timer); delete window[name]; tag.remove(); }
      window[name] = function (data) { done(); resolve(data); };
      tag.onerror = function () { done(); reject(new Error("load failed")); };
      tag.src = withParam(url, "callback", name);
      document.head.appendChild(tag);
    });
  }
  function deezerArt(p, term) {
    return jsonp("https://api.deezer.com/search?limit=8&output=jsonp&q=" + encodeURIComponent(term))
      .then(function (j) {
        var want = norm(p.artist).slice(0, 8);
        var r = (j && j.data || []).filter(function (r) { return r.album && r.album.cover_xl && artistMatches(want, r.artist && r.artist.name); })[0];
        return r ? { art: r.album.cover_xl, thumb: r.album.cover_medium || r.album.cover_xl, url: r.link || "", source: "Deezer" } : null;
      });
  }

  // Covers found before, remembered in this browser (the station repeats songs, so
  // a repeat shows its cover instantly). Capped so it can't grow without limit.
  var ART_KEY = "avrack.art.v1", ART_MAX = 400;
  var artMemory = (function () { try { return JSON.parse(localStorage.getItem(ART_KEY)) || {}; } catch (e) { return {}; } })();
  function rememberArt(t, info) {
    artMemory[t] = { art: info.art, thumb: info.thumb, url: info.url, source: info.source, at: Date.now() };
    var keys = Object.keys(artMemory);
    if (keys.length > ART_MAX) {
      keys.sort(function (a, b) { return artMemory[a].at - artMemory[b].at; })
        .slice(0, keys.length - ART_MAX).forEach(function (k) { delete artMemory[k]; });
    }
    try { localStorage.setItem(ART_KEY, JSON.stringify(artMemory)); } catch (e) { /* storage full or blocked */ }
  }

  // Last resort before the logo: a photo of the artist (Deezer has one for almost everyone).
  function deezerArtist(p) {
    if (!p.artist) return Promise.resolve(null);
    return jsonp("https://api.deezer.com/search/artist?limit=5&output=jsonp&q=" + encodeURIComponent(p.artist))
      .then(function (j) {
        var want = norm(p.artist).slice(0, 8);
        var r = (j && j.data || []).filter(function (r) {
          return r.picture_xl && r.picture_xl.indexOf("/artist//") === -1 && artistMatches(want, r.name); // skip Deezer's blank placeholder
        })[0];
        return r ? { art: r.picture_xl, thumb: r.picture_medium || r.picture_xl, url: r.link || "", source: "Deezer", artistPhoto: true } : null;
      });
  }

  // Apple → Deezer cover → Deezer artist photo. For the current song (urgent) all three are
  // asked at once, so a fallback adds no wait; for the Recently played list they're asked in
  // turn to go easy on Deezer. Real covers are remembered, so a repeat needs no lookup at all.
  function lookupArt(t, urgent) {
    if (!cfg.artwork) return Promise.resolve(null);
    if (artCache[t]) return artCache[t];
    if (artMemory[t]) return (artCache[t] = Promise.resolve(artMemory[t]));
    var p = parseTitle(t);
    var term = (p.artist + " " + cleanTitle(p.title)).trim();
    function none() { return null; }
    var apple = itunesArt(p, term).catch(none);
    var deezer = urgent ? deezerArt(p, term).catch(none) : null;
    var artist = urgent ? deezerArtist(p).catch(none) : null;
    artCache[t] = apple
      .then(function (info) { return info || deezer || deezerArt(p, term).catch(none); })
      .then(function (info) { return info || artist || deezerArtist(p).catch(none); })
      .then(function (info) {
        if (info && !info.artistPhoto) rememberArt(t, info);
        if (!info || info.artistPhoto) delete artCache[t]; // try again later for a real cover
        return info;
      });
    return artCache[t];
  }

  // The station's own artwork for the current song. The music PC updates cover.json a few
  // seconds after a song change, so ask a few times until it names this song.
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function stationArt(t) {
    if (!cfg.artwork || !cfg.coverUrl || blocked(cfg.coverUrl)) return Promise.resolve(null);
    var tries = 0;
    function attempt() {
      return fetch(withParam(cfg.coverUrl, "n", Date.now()), { cache: "no-store" })
        .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
        .then(function (j) {
          if (j && j.title === t) {
            if (!j.v) return null; // this song has no embedded artwork
            var url = new URL("cover.jpg?v=" + j.v, cfg.coverUrl).href;
            return { art: url, thumb: url, url: "", source: "", own: true };
          }
          if (++tries < 6 && t === lastTitle) return wait(2000).then(attempt);
          return null;
        })
        .catch(function () { return null; });
    }
    return attempt();
  }

  // Resolve once the image has actually downloaded, so the cover never appears half-drawn.
  function preload(url) {
    return new Promise(function (resolve) {
      var img = new Image();
      img.onload = function () { resolve(true); };
      img.onerror = function () { resolve(false); };
      img.src = url;
    });
  }

  /* ================= recently played ================= */

  var max = cfg.historyCount || 12;
  var local = [];
  var remote = null;

  function addLocal(t) {
    if (local[0] && local[0].title === t) return;
    local.unshift({ t: Date.now() / 1000, title: t });
    local = local.slice(0, max);
    if (!remote) renderRecent(local);
  }

  function loadHistory() {
    if (blocked(cfg.historyUrl)) return;
    fetch(cfg.historyUrl, { cache: "no-store" })
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (list) {
        if (!Array.isArray(list)) throw new Error("not a list");
        remote = list.filter(function (x) { return x && x.title; }).slice(0, max);
        el.recentNote.textContent = "The latest songs on " + cfg.stationName + ".";
        renderRecent(remote);
      })
      .catch(function () { if (remote === null) renderRecent(local); });
  }

  var renderedKey = "";
  function renderRecent(list) {
    // lastTitle is part of the key so "Now playing" updates when the current song becomes known.
    var key = lastTitle + "#" + list.map(function (x) { return x.t + x.title; }).join("|");
    if (key === renderedKey) return updateTimes();
    renderedKey = key;
    el.recent.innerHTML = "";
    el.recentEmpty.hidden = list.length > 0;
    list.forEach(function (item, i) {
      var p = parseTitle(item.title);
      var li = document.createElement("li");
      if (i === 0 && item.title === lastTitle) li.className = "now";
      var img = document.createElement("img");
      img.className = "thumb"; img.alt = ""; img.loading = "lazy"; img.src = LOGO;
      var meta = document.createElement("div"); meta.className = "meta";
      var tt = document.createElement("span"); tt.className = "t"; tt.textContent = p.title; tt.title = p.title;
      var aa = document.createElement("span"); aa.className = "a"; aa.textContent = p.artist || cfg.stationName;
      meta.appendChild(tt); meta.appendChild(aa);
      var when = document.createElement("span"); when.className = "when"; when.dataset.t = item.t; when.dataset.now = li.className === "now" ? "1" : "";
      li.appendChild(img); li.appendChild(meta); li.appendChild(when);
      el.recent.appendChild(li);
      lookupArt(item.title).then(function (info) { if (info) img.src = info.thumb; });
    });
    updateTimes();
  }

  function ago(sec) {
    var d = Date.now() / 1000 - sec;
    if (d < 60) return "Just now";
    if (d < 3600) return Math.floor(d / 60) + " min ago";
    if (d < 86400) return Math.floor(d / 3600) + " h ago";
    return new Date(sec * 1000).toLocaleDateString();
  }
  function updateTimes() {
    $$(".recent .when").forEach(function (w) {
      var now = w.dataset.now === "1";
      w.textContent = now ? "Now playing" : ago(+w.dataset.t);
      w.classList.toggle("live-now", now);
    });
  }
  setInterval(updateTimes, 30000);

  /* ================= listen anywhere ================= */

  function make(tag, attrs, kids) {
    var n = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) { if (k === "text") n.textContent = attrs[k]; else n.setAttribute(k, attrs[k]); });
    (kids || []).forEach(function (c) { n.appendChild(c); });
    return n;
  }
  function playlistHref(kind, title, url) {
    var body = kind === "pls"
      ? "[playlist]\nNumberOfEntries=1\nFile1=" + url + "\nTitle1=" + title + "\nLength1=-1\nVersion=2\n"
      : "#EXTM3U\n#EXTINF:-1," + title + "\n" + url + "\n";
    return URL.createObjectURL(new Blob([body], { type: kind === "pls" ? "audio/x-scpls" : "audio/x-mpegurl" }));
  }
  function copy(text, btn) {
    var ok = function () {
      btn.textContent = "Copied"; btn.classList.add("done");
      setTimeout(function () { btn.textContent = "Copy"; btn.classList.remove("done"); }, 1600);
    };
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(ok, function () { fallbackCopy(text); ok(); });
    else { fallbackCopy(text); ok(); }
  }
  function fallbackCopy(text) {
    var t = make("textarea", { readonly: "" });
    t.value = text; t.style.position = "fixed"; t.style.opacity = "0";
    document.body.appendChild(t); t.select();
    try { document.execCommand("copy"); } catch (e) { /* ignore */ }
    t.remove();
  }

  (cfg.directLinks || []).forEach(function (server) {
    var card = make("article", { class: "server" }, [make("h3", { text: server.label })]);
    server.streams.forEach(function (s) {
      var name = cfg.stationName + " (" + s.bitrate + " " + s.codec + ", " + server.label + ")";
      var slug = ("avrack-" + server.label + "-" + s.bitrate).toLowerCase().replace(/[^a-z0-9]+/g, "-");
      var input = make("input", { type: "text", readonly: "", value: s.url, "aria-label": name + " URL" });
      input.addEventListener("focus", function () { input.select(); });
      var btn = make("button", { type: "button", class: "chip-btn", text: "Copy" });
      btn.addEventListener("click", function () { copy(s.url, btn); });
      card.appendChild(make("div", { class: "stream" }, [
        make("div", { class: "stream-head" }, [make("strong", { text: s.name }), make("span", { text: s.bitrate + " " + s.codec })]),
        make("div", { class: "url-row" }, [input, btn]),
        make("div", { class: "files" }, [
          make("a", { class: "chip-btn", href: playlistHref("pls", name, s.url), download: slug + ".pls", text: "Download .pls" }),
          make("a", { class: "chip-btn", href: playlistHref("m3u", name, s.url), download: slug + ".m3u", text: "Download .m3u" }),
          make("a", { class: "chip-btn", href: s.url, target: "_blank", rel: "noopener", text: "Open direct" })
        ])
      ]));
    });
    $("[data-links]").appendChild(card);
  });

  /* ================= about & contact ================= */

  (cfg.about || []).forEach(function (p) { $("[data-about]").appendChild(make("p", { text: p })); });
  (cfg.genres || []).forEach(function (g) { $("[data-genres]").appendChild(make("li", { text: g })); });

  var socialNames = { facebook: "Facebook", instagram: "Instagram", x: "X", youtube: "YouTube", tiktok: "TikTok", discord: "Discord" };
  var actions = $("[data-contact-actions]");
  if (cfg.contact && cfg.contact.email) {
    actions.appendChild(make("a", { class: "chip-btn primary", href: "mailto:" + cfg.contact.email, text: "Email us" }));
  }
  Object.keys(cfg.socials || {}).forEach(function (k) {
    var url = cfg.socials[k];
    if (url) actions.appendChild(make("a", { class: "chip-btn", href: url, target: "_blank", rel: "noopener", text: socialNames[k] || k }));
  });
  if (!actions.children.length) { $("[data-contact]").hidden = true; $("[data-contact-nav]").hidden = true; }

  /* ================= casting: AirPlay and Chromecast ================= */

  var casting = false;              // a Chromecast session is active
  var castCtx = null, remote = null, remoteCtl = null;
  var castBtn = $("[data-cast]");

  // AirPlay: by default Safari hands the stream's URL to the AirPlay device, which then fetches
  // it itself, and many third-party AirPlay receivers can't play a live AAC stream that way
  // (they download, never start, and retry every ~20 s). "deny" keeps playback on the
  // iPhone/iPad, which then sends the decoded audio over AirPlay like a music app does. AirPlay
  // is started from Control Center (Now Playing → AirPlay), so the page shows no AirPlay button.
  //
  // Test mode, ?airplay in the address: the old behaviour, with an AirPlay button on the page
  // that hands the stream URL to the device (to check which receivers can play it that way).
  var airplayBtn = $("[data-airplay]");
  if (/[?&]airplay\b/.test(location.search) && window.WebKitPlaybackTargetAvailabilityEvent && audio.webkitShowPlaybackTargetPicker) {
    audio.setAttribute("x-webkit-airplay", "allow");
    audio.addEventListener("webkitplaybacktargetavailabilitychanged", function (e) {
      airplayBtn.hidden = e.availability !== "available";
    });
    audio.addEventListener("webkitcurrentplaybacktargetiswirelesschanged", function () {
      var on = audio.webkitCurrentPlaybackTargetIsWireless;
      airplayBtn.classList.toggle("on", on);
      setStatus(on ? "Playing on AirPlay (test mode)." : "");
    });
    airplayBtn.addEventListener("click", function () {
      if (!wantPlaying) { retried = false; start(); } // the picker needs something to send
      audio.webkitShowPlaybackTargetPicker();
    });
  } else {
    audio.setAttribute("x-webkit-airplay", "deny");
  }

  // Chromecast (Chrome on Android, Windows, Mac). Google's Cast library is loaded only in
  // Chrome, never on iPhone/iPad (Chrome there can't cast from web pages).
  var appleMobile = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  if (window.chrome && !appleMobile && !blocked(stream().url)) {
    window.__onGCastApiAvailable = function (ok) { if (ok) initCast(); };
    var castScript = document.createElement("script");
    castScript.src = "https://www.gstatic.com/cv/js/sender/v1/cast_sender.js?loadCastFramework=1";
    castScript.async = true;
    document.head.appendChild(castScript);
  }

  function initCast() {
    var F = cast.framework;
    castCtx = F.CastContext.getInstance();
    castCtx.setOptions({
      receiverApplicationId: chrome.cast.media.DEFAULT_MEDIA_RECEIVER_APP_ID,
      autoJoinPolicy: chrome.cast.AutoJoinPolicy.ORIGIN_SCOPED
    });
    function onCastState() {
      var st = castCtx.getCastState();
      castBtn.hidden = st === F.CastState.NO_DEVICES_AVAILABLE;
      castBtn.classList.toggle("on", st === F.CastState.CONNECTED);
    }
    castCtx.addEventListener(F.CastContextEventType.CAST_STATE_CHANGED, onCastState);
    onCastState();

    castCtx.addEventListener(F.CastContextEventType.SESSION_STATE_CHANGED, function (e) {
      var S = F.SessionState;
      if (e.sessionState === S.SESSION_STARTED) beginCasting(e.session, true);
      else if (e.sessionState === S.SESSION_RESUMED) beginCasting(e.session, !e.session.getMediaSession());
      else if (e.sessionState === S.SESSION_ENDED) endCasting();
    });

    remote = new F.RemotePlayer();
    remoteCtl = new F.RemotePlayerController(remote);
    remoteCtl.addEventListener(F.RemotePlayerEventType.PLAYER_STATE_CHANGED, function () {
      if (!casting) return;
      var st = remote.playerState;
      setState(st === "PLAYING" ? "playing" : (st === "BUFFERING" || st === "LOADING") ? "loading" : "idle");
    });
  }

  castBtn.addEventListener("click", function () {
    // Opens Chrome's device list; when already casting it offers "Stop casting".
    if (castCtx) castCtx.requestSession().catch(function () { /* closed the picker */ });
  });

  function castDeviceName() {
    var s = castCtx && castCtx.getCurrentSession();
    return (s && s.getCastDevice().friendlyName) || "your device";
  }

  // What the TV/speaker shows. Google's standard receiver can't follow song changes on a live
  // stream, so it shows the station rather than a title that would go stale.
  function castMediaInfo() {
    var s = stream();
    var mi = new chrome.cast.media.MediaInfo(s.url, "audio/aac");
    mi.streamType = chrome.cast.media.StreamType.LIVE;
    var md = new chrome.cast.media.MusicTrackMediaMetadata();
    md.title = cfg.stationName;
    md.artist = cfg.tagline;
    md.albumName = cfg.stationName;
    md.images = [new chrome.cast.Image(new URL("assets/icons/icon-512.png", location.href).href)];
    mi.metadata = md;
    return mi;
  }

  function castLoad() {
    var session = castCtx && castCtx.getCurrentSession();
    if (!session) return;
    var req = new chrome.cast.media.LoadRequest(castMediaInfo());
    req.autoplay = true;
    setState("loading");
    setStatus("Casting to " + castDeviceName() + ".");
    session.loadMedia(req).catch(function () {
      setState("idle");
      setStatus("Couldn’t start the stream on " + castDeviceName() + ".", "err");
    });
  }

  function beginCasting(session, load) {
    casting = true;
    body.classList.add("is-casting");
    if (wantPlaying) stop();   // the device plays it now, not this page
    setStatus("Casting to " + castDeviceName() + ".");
    if (load) castLoad();
    else setState(remote && remote.playerState === "PLAYING" ? "playing" : "idle");
  }

  function endCasting() {
    casting = false;
    body.classList.remove("is-casting");
    setState("idle");
    setStatus("");
  }

  // The big play button while casting: stop the device, or start it again.
  function castToggle() {
    if (remote && remote.playerState && remote.playerState !== "IDLE") { remoteCtl.stop(); setState("idle"); }
    else castLoad();
  }

  /* ================= mini player ================= */

  el.mini.hidden = false;
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(function (entries) {
      el.mini.classList.toggle("show", !entries[0].isIntersecting);
    }, { rootMargin: "-80px 0px 0px 0px" }).observe($("#listen"));
  }

  /* ================= init ================= */

  $("[data-tagline]").textContent = cfg.tagline;
  $("[data-year]").textContent = new Date().getFullYear();
  renderQuality();
  setState("idle");
  renderRecent(local);
  refreshMeta();
  scheduleMeta();
  if (blocked(stream().url)) {
    setStatus("The web player needs a secure (https) stream, coming soon. Until then, use a link under “Listen anywhere”.", "warn");
  }
})();
