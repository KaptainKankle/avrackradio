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

  // Apple devices play the HLS copy (AirPlay to TVs needs it). navigator.vendor is Apple's for
  // Safari and for every browser on iPhone/iPad; Chrome/Edge/Firefox on a Mac report their own.
  var useHls = /Apple/.test(navigator.vendor || "") && !!audio.canPlayType("application/vnd.apple.mpegurl");
  // While AirPlaying, play hls/tv.m3u8: the same 256k audio plus a "Now Playing" card picture,
  // because TVs play the stream themselves and only show what's in it. Not used otherwise:
  // the picture costs ~67 kbps.
  var airplayTv = false;
  // AirPlay with the "Now Playing" card (hidden <video> playing hls/tv.m3u8, see AirPlay below).
  // On for everyone since 2026-12-08 (tested: card, sound, song changes, back and forth).
  // ?noapcard turns it off for troubleshooting (plain AirPlay of the normal stream).
  var apcardTest = !/[?&]noapcard\b/.test(location.search);
  function streamUrl() {
    var s = stream();
    if (useHls && airplayTv && s.hls) return s.hls.replace(/[^\/]+\.m3u8$/, "tv.m3u8");
    return useHls && s.hls ? s.hls : s.url;
  }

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
    var b = document.querySelector("[data-badge]");
    if (b) b.setAttribute("aria-label", state === "idle" ? "Play live" : el.badgeText.textContent);
    playBtns.forEach(function (b) { b.setAttribute("aria-label", state === "idle" ? "Play" : "Stop"); });
    if ("mediaSession" in navigator) navigator.mediaSession.playbackState = state === "playing" ? "playing" : "paused";
  }

  function start() {
    var s = { url: streamUrl() };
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
    if (useHls) { resetAnchor(); readPlaylist(s.url); } // same playlist the player is loading now
    var p = audio.play();
    if (p && p.catch) p.catch(function (err) {
      if (err && err.name === "NotAllowedError") {
        stop(); setStatus("Press play to start.");
        if (POPOUT && /[?&]autoplay\b/.test(location.search)) offerHandoff();   // the player window couldn't take over by itself
      }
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
    if (tvMode) { tvPlayPause(); return; }        // AirPlay with the card: pause/resume that player
    if (wantPlaying) { stop(); setStatus(""); }
    else { retried = false; setStatus(""); start(); }
  }
  playBtns.forEach(function (b) { b.addEventListener("click", toggle); });

  // The "Live" badge starts playback too; once playing ("On air") it's just a label.
  var badge = $("[data-badge]");
  badge.addEventListener("click", function () {
    if (!body.classList.contains("is-playing") && !body.classList.contains("is-loading")) toggle();
  });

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
    // v76: show Apple/Deezer only once the station has answered (it may still be looking the song up on
    // MusicBrainz), so the original release's cover isn't preceded by a compilation's for a few seconds.
    }).then(function (info) { return own.then(function () { if (!ownShown) show(info); }); });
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
  var artLabel = null, syncLabel = null, diagLabel = null;
  if (/[?&]art\b/.test(location.search)) {
    artLabel = document.createElement("p");
    artLabel.className = "art-source";
    el.cover.parentNode.parentNode.appendChild(artLabel);
    syncLabel = document.createElement("p");
    syncLabel.className = "art-source";
    el.cover.parentNode.parentNode.appendChild(syncLabel);
    diagLabel = document.createElement("p");
    diagLabel.className = "art-source";
    diagLabel.textContent = "AirPlay: " + (window.WebKitPlaybackTargetAvailabilityEvent ? "supported, waiting for devices" : "not supported here") +
      " · " + (window.isSecureContext ? "secure page" : "NOT a secure page");
    el.cover.parentNode.parentNode.appendChild(diagLabel);
    window.addEventListener("error", function (e) { diagLabel.textContent += " · ERROR: " + e.message; });
    window.addEventListener("unhandledrejection", function (e) { diagLabel.textContent += " · ERROR: " + (e.reason && e.reason.message || e.reason); });
  }
  // Where the station's own cover came from (the music PC sends it as "src", 2026-12-10).
  var OWN_SRC = {
    "file": "your song file",
    "folder": "your album folder",
    "file+apple": "Apple Music",
    "folder+apple": "Apple Music",
    "radioboss": "RadioBOSS",
    "radioboss+apple": "Apple Music",
    "musicbrainz": "MusicBrainz (the original release)"
  };
  function artSourceText(info) {
    if (!info || !info.art) return "Artwork: none found (logo)";
    if (info.own) return "Artwork: " + (OWN_SRC[info.ownSrc] || "the station's own cover");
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

  /* ---------- HLS: titles and covers follow what's being heard ---------- */

  // Timing for browsers that don't report the chunks' times (Safari can't read ffmpeg's
  // "-0700" offsets): when playback starts, the page reads the same playlist the player just
  // loaded. Players join 3 chunks from the live end (the HLS rule), so that chunk's
  // EXT-X-PROGRAM-DATE-TIME is the real time at the moment playback began, and currentTime
  // counts on from there.
  var hlsAnchor = null, joinStamp = null, joinCt = null;
  function resetAnchor() { hlsAnchor = null; joinStamp = null; joinCt = null; }
  function tryAnchor() { if (joinStamp !== null && joinCt !== null) hlsAnchor = { wall: joinStamp, ct: joinCt }; }
  function readPlaylist(url) {
    fetch(withParam(url, "a", Date.now()), { cache: "no-store" })
      .then(function (r) { return r.text(); })
      .then(function (txt) {
        var stamps = [];
        txt.split(/\r?\n/).forEach(function (line) {
          var m = /^#EXT-X-PROGRAM-DATE-TIME:(.+)$/.exec(line.trim());
          if (m) stamps.push(Date.parse(m[1].replace(/([+-]\d\d)(\d\d)$/, "$1:$2"))); // -0700 → -07:00
        });
        stamps = stamps.filter(function (x) { return !isNaN(x); });
        if (stamps.length && streamUrl() === url && joinStamp === null) {
          joinStamp = stamps[Math.max(0, stamps.length - 3)];
          tryAnchor();
        }
      })
      .catch(function () { /* stays live-titled */ });
  }
  // the first "playing" after a (re)start marks where in currentTime the join point is
  audio.addEventListener("playing", function () {
    if (useHls && joinCt === null) { joinCt = audio.currentTime; tryAnchor(); }
  });

  // Real time of the moment being played (ms), or null when not playing HLS.
  // (No paused/readyState checks: during AirPlay the TV plays, and this page only mirrors it.)
  function playheadWall() {
    if (tvMode) return tvWall();   // AirPlay with the card: follow the TV (or live titles if unknown)
    if (!useHls || !wantPlaying) return null;
    try {
      var d = audio.getStartDate && audio.getStartDate(); // from the chunks' time stamps, if readable
      if (d && !isNaN(d.getTime()) && d.getTime() > 0) return d.getTime() + audio.currentTime * 1000;
    } catch (e) { /* not supported */ }
    if (hlsAnchor) return hlsAnchor.wall + (audio.currentTime - hlsAnchor.ct) * 1000;
    return null;
  }
  // Synced mode: playing HLS and the history is loaded, so "now playing" comes from the history.
  function syncedWall() { var w = playheadWall(); return w !== null && remote && remote.length ? w : null; }
  // The music PC notices a song change on its next check (every 2 s, so ~1 s late on average);
  // count each song as starting 1 s before its recorded time.
  var EARLY_MS = 1000;
  function heard(entry, wall) { return entry.t * 1000 - EARLY_MS <= wall; }
  function entryAt(wall) {
    for (var i = 0; i < remote.length; i++) if (heard(remote[i], wall)) return remote[i];
    return null;
  }
  setInterval(function () {
    if (syncLabel) {
      var pw = playheadWall();
      var which = useHls ? (streamUrl().match(/[^\/]+\.m3u8$/) || [""])[0] : "";
      syncLabel.textContent = "Site v" + BUILD + " · " + (!useHls ? "Stream: live (not HLS)"
        : pw === null ? "Stream: HLS " + which + " (timing not known yet)"
        : "Stream: HLS " + which + ", hearing " + Math.round((Date.now() - pw) / 1000) + " s behind live")
        + (castCtx ? " · Cast: " + castCtx.getCastState() + (casting ? ", casting" : "") + ", device "
          + ((castCtx.getCurrentSession() && castCtx.getCurrentSession().getMediaSession() && castCtx.getCurrentSession().getMediaSession().playerState) || "-") : "");
    }
    var w = syncedWall();
    if (w === null) return;
    var e = entryAt(w);
    if (e) showNow(e.title);
    renderRecent(remote); // re-filters to what's been heard; does nothing if unchanged
  }, 1000);

  function refreshMeta() {
    if (syncedWall() === null) fetchTitle(showNow); // live title, unless following the history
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
    if (!cfg.artwork) return Promise.resolve(null);
    // Following HLS (behind live): the history knows this song's own cover, if it has one.
    if (syncedWall() !== null) {
      var e = historyEntry(t);
      if (e) return Promise.resolve(e.v ? { art: ownCoverUrl(e.v), thumb: ownCoverUrl(e.v), url: "", source: "", own: true, ownSrc: e.src || "" } : null);
    }
    if (!cfg.coverUrl || blocked(cfg.coverUrl)) return Promise.resolve(null);
    var tries = 0, waits = 0;
    function attempt() {
      return fetch(withParam(cfg.coverUrl, "n", Date.now()), { cache: "no-store" })
        .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
        .then(function (j) {
          if (j && j.title === t) {
            // "pending": no cover of its own, the music PC is looking it up on MusicBrainz (a few seconds,
            // up to ~15 when MusicBrainz is busy): wait for that before falling back to Apple/Deezer.
            if (!j.v && j.pending && ++waits <= 9 && t === lastTitle) return wait(2000).then(attempt);
            if (!j.v) return null; // this song has no cover of its own
            var url = ownCoverUrl(j.v); // covers/<v>.jpg: the same address the history uses
            return { art: url, thumb: url, url: "", source: "", own: true, ownSrc: j.src || "" };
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
        // Keep a few more than shown: while following HLS, the newest ones may not be heard yet.
        remote = list.filter(function (x) { return x && typeof x.title === "string" && x.title && +x.t > 0; }).slice(0, max + 5);
        el.recentNote.textContent = "The latest songs on " + cfg.stationName + ".";
        renderRecent(remote);
        // This song's own cover was recorded (or upgraded to Apple's sharper copy) after we looked:
        // show the newer one.
        var e = historyEntry(lastTitle);
        if (e && e.v && el.cover.src !== ownCoverUrl(e.v)) loadArt(lastTitle, parseTitle(lastTitle));
      })
      .catch(function () { if (remote === null) renderRecent(local); });
  }

  // A song's own RadioBOSS cover, saved on the music PC as covers/<v>.jpg (v from history.json).
  function ownCoverUrl(v) { return v && cfg.historyUrl ? new URL("covers/" + v + ".jpg", cfg.historyUrl).href : ""; }
  function historyEntry(t) {
    if (!remote) return null;
    for (var i = 0; i < remote.length; i++) if (remote[i].title === t) return remote[i];
    return null;
  }

  var renderedKey = "";
  function renderRecent(list) {
    // While following HLS, hide songs that start after the moment being played.
    var w = syncedWall();
    if (w !== null) list = list.filter(function (x) { return heard(x, w); });
    list = list.slice(0, max);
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
      if (item.v) img.src = ownCoverUrl(item.v); // the song's own artwork
      else lookupArt(item.title).then(function (info) { if (info) img.src = info.thumb; });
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
  // A random station quote (from the old jingles) on each visit; the page's own text is the fallback.
  if (cfg.quotes && cfg.quotes.length && $("[data-quote]")) {
    var q = cfg.quotes[Math.floor(Math.random() * cfg.quotes.length)];
    if (typeof q === "string") q = [q, "AvRack Radio"];
    $("[data-quote]").textContent = "\u201C" + q[0] + "\u201D";
    if ($("[data-quote-by]")) $("[data-quote-by]").textContent = q[1] || "AvRack Radio";
  }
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
  var castLoading = false;          // the stream was just sent to the device, waiting for its answer
  var castStoppedHere = false, castStopTimer = null;   // Stop pressed on this page (cleared by Play)
  var castRejoining = false;        // about to reload to re-join a cast: nothing may step history meanwhile
  var castCtx = null, castPlayer = null, remoteCtl = null;   // (not "remote": that name is the Recently played list above)
  var castBtn = $("[data-cast]");

  // AirPlay (Safari and other WebKit browsers on Apple devices): Apple's own picker.
  // Tested: audio receivers (e.g. a Denon AVR) get audio sent from the iPhone/iPad and play
  // fine. TVs with AirPlay (e.g. a Sony Google TV) are handed the stream URL instead, fetch it
  // and never start playing a live AAC stream; they should use Chromecast instead.
  var airplayBtn = $("[data-airplay]");
  if (window.WebKitPlaybackTargetAvailabilityEvent && audio.webkitShowPlaybackTargetPicker) {
    audio.setAttribute("x-webkit-airplay", "allow");
    audio.addEventListener("webkitplaybacktargetavailabilitychanged", function (e) {
      // While already on AirPlay, Safari can report "not available"; keep the button for switching back.
      airplayBtn.hidden = e.availability !== "available" && !audio.webkitCurrentPlaybackTargetIsWireless;
      if (diagLabel) diagLabel.textContent = diagLabel.textContent.replace(/^AirPlay: [^·]*/, "AirPlay: " + (e.availability === "available" ? "devices found " : "no devices found "));
    });
    var airplayTimer = null, airplaySwitches = [];
    audio.addEventListener("webkitcurrentplaybacktargetiswirelesschanged", function () {
      var on = audio.webkitCurrentPlaybackTargetIsWireless;
      airplayBtn.classList.toggle("on", on);
      if (on) airplayBtn.hidden = false;
      setStatus(on ? "Playing on AirPlay." : "");
      // No stream swapping DURING AirPlay (2026-12-08): swapping to hls/tv.m3u8 mid-AirPlay first
      // looped, then Safari stopped handing the new stream to the TV. Default AirPlay keeps the
      // normal stream, which TVs and receivers play reliably.
      // The card version is handled by the hidden <video> (tvMode, below), not by this element.
    });
    airplayBtn.addEventListener("click", function () {
      if (apcardTest && useHls && tvVideo && tvVideo.webkitShowPlaybackTargetPicker) {
        if (!tvMode && !audio.webkitCurrentPlaybackTargetIsWireless) enterTvMode();
        if (tvMode) { tvVideo.webkitShowPlaybackTargetPicker(); return; }
      }
      if (!wantPlaying) { retried = false; start(); } // the picker needs something to send
      audio.webkitShowPlaybackTargetPicker();
    });
  }

  /* ---------- TEST (?apcard): AirPlay to TVs with the "Now Playing" card ----------
     The AirPlay button hands playback to a hidden <video> playing hls/tv.m3u8 (audio plus the
     card picture) and opens the AirPlay menu for THAT element, so a TV gets the card stream from
     the start. Nothing swaps during AirPlay. Back to the normal <audio> player when AirPlay has
     been off for 6 s, when the menu was cancelled (30 s), or if the card stream fails. */
  var tvVideo = $("[data-tv]"), tvMode = false, tvTimer = null, tvStarted = 0;
  var tvPaused = false;   // Stop pressed while AirPlaying the card: paused, still connected to the TV
  function tvUrl() { var s = stream(); return withParam(s.hls.replace(/[^\/]+\.m3u8$/, "tv.m3u8"), "t", Date.now()); }

  // v50: what the TV is playing, for titles/art in sync with it during AirPlay. Safari mirrors the
  // TV's position in the card <video>, and getStartDate() reads the stream's time stamps (the iPad
  // measurement on 2026-12-09 matched the TV best: "sd"). Anything odd → null = live titles.
  // The TV shows things ~12-15 s after the position the iPad reports (its own buffer); 11 s on purpose so the page switches a little BEFORE the TV (the owner prefers that). The owner saw the
  // page switch 10-15 s before the TV with v50, ~5 s before with 12 s (v52), ~4 s after with 17 s (v53) (2026-12-09). Varies ± a few s per session (4 s chunks).
  var TV_EXTRA_MS = 11000;
  function tvWall() {
    if (!tvVideo || tvPaused || !wantPlaying) return null;
    try {
      var d = tvVideo.getStartDate && tvVideo.getStartDate();
      if (!d || !(d.getTime() > 0)) return null;
      var w = d.getTime() + (tvVideo.currentTime || 0) * 1000 - TV_EXTRA_MS, behind = Date.now() - w;
      return behind >= 0 && behind <= 120000 ? w : null;
    } catch (e) { return null; }
  }

  // The play button while the card player is in use. On AirPlay, Stop only pauses it and keeps the
  // TV connected; Play restarts it at live, so the TV gets the card again (2026-12-09: tearing it
  // down made Play start the plain <audio> player, and the TV showed a bare black screen).
  // (v48: iOS reports "not wireless" while paused and for a while after Play, and a TV took ~23 s
  // to pick the card up again; so Play always restarts the card player, and only a long "off"
  // falls back to the normal player: see checkTvOff.)
  function tvPlayPause() {
    if (tvPaused) {
      tvPaused = false; wantPlaying = true; tvStarted = Date.now();
      setState("loading"); setStatus("Playing on AirPlay (with Now Playing card).");
      tvVideo.src = tvUrl();
      var p = tvVideo.play();
      if (p && p.catch) p.catch(function () { /* errors handled by the "error" event */ });
      checkTvOff();
      return;
    }
    if (!tvVideo.webkitCurrentPlaybackTargetIsWireless) { leaveTvMode(false); return; }   // not on AirPlay yet: just stop
    tvPaused = true; wantPlaying = false; clearTimeout(tvTimer);
    tvVideo.pause();
    setState("idle"); setStatus("Paused · still connected to AirPlay.");
  }

  // AirPlay looks off: give the TV up to 25 s from the (re)start to take the card stream, and at
  // least 6 s of "off", before going back to the normal player. Never while paused.
  var TV_GRACE = 25000;
  function checkTvOff() {
    clearTimeout(tvTimer);
    if (!tvMode || tvPaused || tvVideo.webkitCurrentPlaybackTargetIsWireless) return;
    tvTimer = setTimeout(function () {
      if (tvMode && !tvPaused && !tvVideo.webkitCurrentPlaybackTargetIsWireless) leaveTvMode(true);
    }, Math.max(6000, TV_GRACE - (Date.now() - tvStarted)));
  }

  function enterTvMode() {
    tvMode = true; tvStarted = Date.now(); tvPaused = false;
    // Stop the normal player without it looking like "the device paused us".
    startedAt = Date.now(); clearTimeout(connectTimer);
    audio.pause(); audio.removeAttribute("src"); audio.load();
    wantPlaying = true;
    setState("loading");
    tvVideo.src = tvUrl();
    var p = tvVideo.play();
    if (p && p.catch) p.catch(function () { /* errors handled by the "error" event */ });
    // Menu cancelled (never went wireless)? Back to the normal player after 30 s.
    clearTimeout(tvTimer);
    tvTimer = setTimeout(function () { if (tvMode && !tvVideo.webkitCurrentPlaybackTargetIsWireless) leaveTvMode(true); }, 30000);
  }

  function leaveTvMode(resume) {
    if (!tvMode) return;
    tvMode = false; clearTimeout(tvTimer);
    if (tvPaused) resume = false;   // paused by the listener: stay stopped
    tvPaused = false;
    tvVideo.pause(); tvVideo.removeAttribute("src"); tvVideo.load();
    airplayBtn.classList.remove("on");
    if (resume) { retried = false; setStatus(""); start(); }   // normal player, normal stream
    else { wantPlaying = false; setState("idle"); setStatus(""); }
  }

  if (tvVideo) {
    tvVideo.addEventListener("playing", function () {
      if (tvMode) setState("playing");
    });
    tvVideo.addEventListener("waiting", function () { if (tvMode) setState("loading"); });
    tvVideo.addEventListener("error", function () { if (tvMode && tvVideo.getAttribute("src")) leaveTvMode(true); });
    tvVideo.addEventListener("webkitcurrentplaybacktargetiswirelesschanged", function () {
      if (!tvMode) return;
      var on = tvVideo.webkitCurrentPlaybackTargetIsWireless;
      airplayBtn.classList.toggle("on", on);
      setStatus(tvPaused ? "Paused · still connected to AirPlay." : on ? "Playing on AirPlay (with Now Playing card)." : "");
      if (on) clearTimeout(tvTimer); else checkTvOff();
    });
  }

  // Chromecast (Chrome on Android, Windows, Mac). Google's Cast library is loaded only in
  // Chrome, never on iPhone/iPad (Chrome there can't cast from web pages).
  var appleMobile = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  if (window.chrome && !appleMobile && !blocked(stream().url)) {
    // Chrome's own built-in casting of <audio>/<video> would compete with our Cast button, so turn
    // it off here. (Never on Apple devices: there the same switch also turns off AirPlay.)
    audio.disableRemotePlayback = true;
    if (tvVideo) tvVideo.disableRemotePlayback = true;
    window.__onGCastApiAvailable = function (ok) { if (ok) initCast(); };
    var castScript = document.createElement("script");
    castScript.src = "https://www.gstatic.com/cv/js/sender/v1/cast_sender.js?loadCastFramework=1";
    castScript.async = true;
    document.head.appendChild(castScript);
  }

  function initCast() {
    var F = cast.framework;
    castCtx = F.CastContext.getInstance();
    // The AvRack receiver (live cover, title, artist): cfg.castAppId, published 2026-12-08.
    // ?nocastapp = Google's standard receiver (for a device that doesn't list the AvRack one yet);
    // ?castapp = the AvRack receiver even if castAppId is empty; ?castdebug = show its debug panel.
    var receiverId = /[?&]nocastapp\b/.test(location.search) ? ""
      : cfg.castAppId || (/[?&]castapp\b/.test(location.search) ? "6BF25C5E" : "");
    castCtx.setOptions({
      receiverApplicationId: receiverId || chrome.cast.media.DEFAULT_MEDIA_RECEIVER_APP_ID,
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
      // RESUMED = this tab joined a cast that's already running (another tab, or this page reloaded).
      // Only attach to it: never start the stream again (2026-12-09: two open tabs both loading
      // the stream collided, the cast failed and the other tab was left with an error).
      else if (e.sessionState === S.SESSION_RESUMED) beginCasting(e.session, false);
      else if (e.sessionState === S.SESSION_ENDED) endCasting();
    });

    castPlayer = new F.RemotePlayer();
    remoteCtl = new F.RemotePlayerController(castPlayer);
    remoteCtl.addEventListener(F.RemotePlayerEventType.PLAYER_STATE_CHANGED, syncCast);
    remoteCtl.addEventListener(F.RemotePlayerEventType.IS_CONNECTED_CHANGED, syncCast);

    // The page can miss updates (phone locked, Chrome in the background), so check again whenever
    // it's back on screen, and every few seconds while casting.
    // After a longer lock, Android Chrome can drop this page's cast connection altogether while the
    // TV keeps playing; a reload re-joins it (seen 2026-12-09). So: casting when hidden, back on
    // screen and no longer connected → reload once (at most once a minute).
    // v51: after a longer lock the library can still CLAIM to be connected while the connection is
    // dead (Stop does nothing, the cast menu lists every device). So casting + hidden for 30 s or
    // more → reload as soon as the page is back, no questions asked.
    var castAtHide = false, hiddenAt = 0;
    function rejoinByReload() {
      var last = 0;
      try { last = +(sessionStorage.getItem("avrack-cast-rejoin") || 0); sessionStorage.setItem("avrack-cast-rejoin", String(Date.now())); } catch (e) { /* no storage: still fine */ }
      if (Date.now() - last <= 60000) return;
      // v58: the full-screen player closing at the same moment (phone left full screen when locked)
      // stepped history back and CANCELLED this reload. Flag it so that close skips its history
      // step, and reload a moment later so nothing else can cancel it.
      castRejoining = true;
      setTimeout(function () { location.reload(); }, 400);
    }
    document.addEventListener("visibilitychange", function () {
      if (document.hidden) { castAtHide = casting; hiddenAt = Date.now(); return; }
      syncCast();
      if (!castAtHide) return;
      castAtHide = false;
      if (Date.now() - hiddenAt >= 30000) { rejoinByReload(); return; }
      setTimeout(function () {
        var cs = castCtx.getCastState();
        if (document.hidden || cs === F.CastState.CONNECTED || cs === F.CastState.CONNECTING) return;
        rejoinByReload();
      }, 2000);
    });
    setInterval(function () { if (casting || castCtx.getCurrentSession()) syncCast(); }, 4000);
    syncCast();
  }

  // Make the page match the real cast: attach to a running cast it didn't know about, and show
  // what the device is doing (playing / connecting / stopped).
  function syncCast() {
    if (!castCtx) return;
    var s = castCtx.getCurrentSession();
    if (s && !casting) beginCasting(s, false);
    else if (!s && casting) { endCasting(); return; }
    if (!casting) return;
    var ms = s.getMediaSession && s.getMediaSession();
    // (castPlayer says "IDLE" when it simply hasn't seen any media yet, e.g. right after a reload:
    // only trust it when it has media loaded.)
    var st = (ms && ms.playerState) || (castPlayer && castPlayer.isMediaLoaded ? castPlayer.playerState : null);
    // Connected but no word on what the device plays: Chrome on Android doesn't hand that back
    // after a reload or a locked screen (2026-12-09, "device -" in ?art). Assume it's playing,
    // so the button offers Stop, unless it was stopped from here.
    if (!st) st = castStoppedHere ? "IDLE" : "PLAYING";
    if (castLoading && st === "IDLE") return;   // just sent the stream; the device hasn't reported yet
    setState(st === "PLAYING" ? "playing" : (st === "BUFFERING" || st === "LOADING") ? "loading" : "idle");
  }

  castBtn.addEventListener("click", function () {
    // Opens Chrome's device list; when already casting it offers "Stop casting".
    if (castCtx) castCtx.requestSession().catch(function (err) {
      // "cancel" = the picker was closed. Anything else is a real failure: show Google's error code.
      var code = (err && (err.code || err)) || "unknown";
      if (code !== "cancel" && code !== chrome.cast.ErrorCode.CANCEL) setStatus("Couldn’t start casting (" + code + ").", "err");
    });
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
    if (/[?&]castdebug\b/.test(location.search)) req.customData = { debug: true };
    setState("loading");
    setStatus("Casting to " + castDeviceName() + ".");
    castLoading = true; castStoppedHere = false;
    session.loadMedia(req).then(function () {
      castLoading = false;
      syncCast();
    }, function (err) {
      castLoading = false;
      setState("idle");
      setStatus("Couldn’t start the stream on " + castDeviceName() + " (" + ((err && (err.code || err.description)) || err || "error") + ").", "err");
    });
  }

  function beginCasting(session, load) {
    casting = true;
    body.classList.add("is-casting");
    if (wantPlaying) stop();   // the device plays it now, not this page
    setStatus("Casting to " + castDeviceName() + ".");
    if (load) castLoad();
    else syncCast();   // joined a running cast: show what the device is doing
  }

  function endCasting() {
    casting = false; castStoppedHere = false; clearTimeout(castStopTimer);
    body.classList.remove("is-casting");
    setState("idle");
    setStatus("");
  }

  // The big play button while casting: stop the device, or start it again. Decided from what the
  // button shows (playing / connecting), not from the device's reported state, which can lag or
  // never arrive, so Stop always stops.
  // If the device doesn't confirm the stop (or this page has no handle on what it plays, e.g.
  // after a reload or a locked phone), end the cast instead, like "Stop casting" in the menu.
  function castToggle() {
    var active = body.classList.contains("is-playing") || body.classList.contains("is-loading");
    if (active) {
      castStoppedHere = true;
      setState("idle");
      var s = castCtx && castCtx.getCurrentSession(), ms = s && s.getMediaSession && s.getMediaSession();
      if (!ms) { endCast(); return; }
      try { remoteCtl.stop(); } catch (e) { /* fall through */ }
      try { ms.stop(new chrome.cast.media.StopRequest(), function () {}, function () {}); } catch (e) { /* ignore */ }
      clearTimeout(castStopTimer);
      castStopTimer = setTimeout(function () {
        if (casting && castStoppedHere && ms.playerState !== "IDLE") endCast();
      }, 2500);
    } else castLoad();
  }
  function endCast() {
    try { castCtx.endCurrentSession(true); } catch (e) { /* the SESSION_ENDED event, or syncCast, tidies up */ }
  }

  /* ================= mini player ================= */

  el.mini.hidden = false;
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(function (entries) {
      el.mini.classList.toggle("show", !entries[0].isIntersecting);
    }, { rootMargin: "-80px 0px 0px 0px" }).observe($("#listen"));
  }

  /* ================= full-screen player (phones) ================= */
  // Tap the cover (or the mini player's art/title) on a phone: the same player fills the screen.
  // Close with the ⌄ button, a swipe down, the phone's back gesture (it adds a history step, so
  // Back closes it instead of leaving the site), or Escape. (2026-12-09)
  // (phones: narrow, or short = a phone turned sideways)
  var npFull = false, phoneMq = window.matchMedia ? window.matchMedia("(max-width: 860px), (max-height: 500px)") : null;
  // v57: on Android, also ask for real full screen (browser bars and status bar hidden), the owner's
  // Pixel showed the browser's bottom bar. iPhone Safari doesn't allow it for pages (only video).
  // v67: iPads too (iPadOS 16.4+ allows full screen for pages; iPads report as "MacIntel" with touch). iPhones still
  // don't allow it for pages (only video), so they keep the page view; the Home Screen app has no browser bars.
  var iPhone = /iP(hone|od)/.test(navigator.userAgent);
  var fsApi = !iPhone && document.documentElement.requestFullscreen && document.exitFullscreen;
  function openFull() {
    if (npFull || !phoneMq || !phoneMq.matches || POPOUT) return;   // the computer's player window is small, not a phone
    npFull = true;
    body.classList.add("np-full");
    try { history.pushState({ npFull: true }, ""); } catch (e) { /* fine without */ }
    if (fsApi && !document.fullscreenElement) {
      try { var r = document.documentElement.requestFullscreen({ navigationUI: "hide" }); if (r && r.catch) r.catch(function () { /* not allowed: the page view still works */ }); } catch (e) { }
    }
  }
  function closeFull(fromBack) {
    if (!npFull) return;
    npFull = false;
    body.classList.remove("np-full");
    if (fsApi && document.fullscreenElement) { try { var r = document.exitFullscreen(); if (r && r.catch) r.catch(function () { }); } catch (e) { } }
    if (!fromBack && !castRejoining && history.state && history.state.npFull) { try { history.back(); } catch (e) { } }
  }
  // Leaving real full screen some other way (Android back gesture, swipe from the edge): close too.
  document.addEventListener("fullscreenchange", function () { if (!document.fullscreenElement && npFull) closeFull(false); });
  $("[data-cover]").addEventListener("click", openFull);
  document.querySelectorAll("[data-np-open]").forEach(function (n) { n.addEventListener("click", openFull); });
  $("[data-np-close]").addEventListener("click", function () { closeFull(false); });
  window.addEventListener("popstate", function () { if (npFull) closeFull(true); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") closeFull(false); });
  if (phoneMq && phoneMq.addEventListener) phoneMq.addEventListener("change", function () { if (!phoneMq.matches) closeFull(false); });
  // Swipe down (from the top of the full-screen player) closes it
  var hero = $("#listen"), swipeY = null;
  hero.addEventListener("touchstart", function (e) {
    swipeY = npFull && hero.scrollTop <= 0 && !(e.target.closest && e.target.closest("input, button")) ? e.touches[0].clientY : null;
  }, { passive: true });
  hero.addEventListener("touchend", function (e) {
    if (swipeY !== null && e.changedTouches[0].clientY - swipeY > 90) closeFull(false);
    swipeY = null;
  }, { passive: true });

  /* ================= Share ================= */
  // The device's own share sheet (texts, WhatsApp, social apps...) with the song and the link;
  // where that isn't available (most computers), copy the link instead. (2026-12-09)
  (function () {
    var btn = $("[data-share]");
    if (!btn) return;
    var SITE = "https://avrackradio.com/";
    btn.addEventListener("click", function () {
      var t = (el.title.textContent || "").trim(), a = (el.artist.textContent || "").trim();
      var song = t && t !== cfg.stationName && a && a !== "Streaming 24/7" ? (a + " – " + t) : "";
      var text = song ? "Listening to " + song + " on AvRack Radio" : "Listen to AvRack Radio · A to Z In Music Genre";
      if (navigator.share) {
        navigator.share({ title: "AvRack Radio", text: text, url: SITE }).catch(function () { /* cancelled */ });
        return;
      }
      var done = function () { setStatus("Link copied – paste it anywhere to share AvRack."); setTimeout(function () { if (/^Link copied/.test(el.status.textContent)) setStatus(""); }, 4000); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text + " " + SITE).then(done, function () { prompt("Copy this link to share:", SITE); });
      else prompt("Copy this link to share:", SITE);
    });
  })();

  /* ================= one player at a time (v77) ================= */
  // The site can now be open in more than one window (the pop-out player window, other tabs).
  // When one starts playing, any other that's playing stops, so the radio is never heard twice.
  var POPOUT = /[?&]popout\b/.test(location.search);
  var bc = null, myId = Math.random().toString(36).slice(2);
  try { bc = new BroadcastChannel("avrack-player"); } catch (e) { /* old browser: no coordination */ }
  if (bc) {
    bc.onmessage = function (e) {
      var m = e.data || {};
      if (m.type === "playing" && m.from !== myId && wantPlaying && !casting && !tvMode) {
        stop();
        setStatus(m.popout ? "Now playing in the player window." : "Now playing in another window.");
      }
    };
    audio.addEventListener("playing", function () { try { bc.postMessage({ type: "playing", from: myId, popout: POPOUT }); } catch (e) { } });
  }

  /* ================= pop out (computers only, v77) ================= */
  // A "Pop out" button (computers only: never phones, iPhones or iPads) with up to three choices:
  //  1. Floating player: a small always-on-top window (Chrome/Edge "Document Picture-in-Picture").
  //     It shows this page's player (cover, song, play/stop, volume); the music keeps playing in this
  //     tab, so closing the tab closes it too.
  //  2. Player window: this site in a small window of its own (?popout), playing the radio itself, so
  //     this tab (or the whole browser window) can be closed. Any browser.
  //  3. Install the AvRack app: the browser's own install, when it offers one (Chrome/Edge); on a Mac in
  //     Safari, a tip (File > Add to Dock). Its own window and taskbar/dock icon.
  if (POPOUT) body.classList.add("popout");
  (function () {
    var btn = $("[data-popout]");
    // a computer: a mouse or trackpad, not Android/iPhone/iPad (by input, not width: a narrow window still counts)
    var desktop = !appleMobile && !/Android|Mobi/i.test(navigator.userAgent) &&
      !!window.matchMedia && matchMedia("(hover: hover) and (pointer: fine)").matches;
    if (!btn || !desktop) return;
    var standalone = !!window.matchMedia && matchMedia("(display-mode: standalone)").matches;
    var macSafari = /Apple/.test(navigator.vendor || "") && /Macintosh/.test(navigator.userAgent) && !window.chrome;
    var canFloat = "documentPictureInPicture" in window;
    var deferred = null, menu = null, pipWin = null;
    window.addEventListener("beforeinstallprompt", function (e) { e.preventDefault(); deferred = e; });
    window.addEventListener("appinstalled", function () { deferred = null; });
    function hasChoices() { return canFloat || !POPOUT || (!standalone && (deferred || macSafari)); }
    btn.hidden = !hasChoices();

    function item(cls, title, text) {
      return '<button type="button" role="menuitem" class="po-item ' + cls + '"><strong>' + title + '</strong><span>' + text + '</span></button>';
    }
    function closeMenu() {
      if (!menu) return;
      menu.remove(); menu = null; btn.setAttribute("aria-expanded", "false");
      document.removeEventListener("click", outside, true); document.removeEventListener("keydown", esc);
    }
    function outside(e) { if (menu && !menu.contains(e.target) && !btn.contains(e.target)) closeMenu(); }
    function esc(e) { if (e.key === "Escape") { closeMenu(); btn.focus(); } }
    function openMenu() {
      menu = document.createElement("div");
      menu.className = "popout-menu"; menu.setAttribute("role", "menu"); menu.setAttribute("data-popout-menu", "");
      var html = "";
      if (canFloat) html += item("po-float", "Floating player", "A mini player that stays on top of your other windows. Keep this tab open.");
      if (!POPOUT) html += item("po-window", "Player window", "A small window of its own. You can close this tab and keep listening.");
      if (!standalone && deferred) html += item("po-install", "Install the AvRack app", "Its own app window and icon, no browser needed.");
      else if (!standalone && macSafari) html += '<div class="po-item po-tip"><strong>Get the AvRack app</strong><span>In Safari: File &rsaquo; Add to Dock.</span></div>';
      menu.innerHTML = html;
      var r = btn.getBoundingClientRect();
      menu.style.top = Math.round(r.bottom + window.scrollY + 8) + "px";
      menu.style.left = Math.round(Math.max(12, Math.min(r.left + window.scrollX - 120, document.documentElement.clientWidth - 312))) + "px";
      document.body.appendChild(menu);
      // no room below (e.g. in the small player window): open upward
      if (r.bottom + 8 + menu.offsetHeight > window.innerHeight && r.top - 8 - menu.offsetHeight > 0) {
        menu.style.top = Math.round(r.top + window.scrollY - 8 - menu.offsetHeight) + "px";
      }
      btn.setAttribute("aria-expanded", "true");
      var f = menu.querySelector(".po-float"), w = menu.querySelector(".po-window"), i = menu.querySelector(".po-install");
      if (f) f.addEventListener("click", function () { closeMenu(); openFloat(); });
      if (w) w.addEventListener("click", function () { closeMenu(); openWindow(); });
      if (i) i.addEventListener("click", function () {
        closeMenu();
        if (!deferred) return;
        deferred.prompt(); deferred = null; btn.hidden = !hasChoices();
      });
      setTimeout(function () { document.addEventListener("click", outside, true); document.addEventListener("keydown", esc); }, 0);
      var first = menu.querySelector("button"); if (first) first.focus();
    }
    btn.addEventListener("click", function () { if (menu) closeMenu(); else openMenu(); });

    // 2. Player window. Playing here → the new window starts itself (if the browser lets it) and this
    //    tab stops when it does ("one player at a time" above).
    function openWindow() {
      var u = new URL(location.href);
      u.search = "?popout" + (wantPlaying ? "&autoplay" : ""); u.hash = "";
      var win = window.open(u.href, "avrack-player", "popup,width=380,height=640");
      if (win) { try { win.focus(); } catch (e) { } setStatus(wantPlaying ? "Opening the player window…" : ""); }
      else setStatus("Your browser blocked the player window. Allow pop-ups for this site and try again.", "warn");
    }

    // 1. Floating player.
    function openFloat() {
      if (pipWin) { try { pipWin.focus(); } catch (e) { } return; }
      documentPictureInPicture.requestWindow({ width: 300, height: 400 }).then(function (w) {
        pipWin = w;
        var d = w.document;
        $$('link[rel="stylesheet"]').forEach(function (l) { var c = d.createElement("link"); c.rel = "stylesheet"; c.href = l.href; d.head.appendChild(c); });
        d.title = cfg.stationName || "AvRack Radio";
        d.body.className = "pip";
        d.body.innerHTML =
          '<div class="pip-player">' +
            '<div class="pip-art"><img alt="" data-pip-art></div>' +
            '<div class="pip-info"><div class="pip-title" data-pip-title></div><div class="pip-artist" data-pip-artist></div></div>' +
            '<div class="pip-controls">' +
              '<button class="play small" type="button" data-pip-play aria-label="Play">' + playBtns[0].innerHTML + '</button>' +
              '<button class="icon-btn" type="button" data-pip-mute aria-label="Mute">' + el.mute.innerHTML + '</button>' +
              '<input type="range" min="0" max="100" data-pip-vol aria-label="Volume">' +
            '</div>' +
          '</div>';
        var q = function (s) { return d.querySelector(s); };
        var art = q("[data-pip-art]"), ttl = q("[data-pip-title]"), art2 = q("[data-pip-artist]"), vol = q("[data-pip-vol]");
        q("[data-pip-play]").addEventListener("click", toggle);
        q("[data-pip-mute]").addEventListener("click", function () { el.mute.click(); });
        vol.addEventListener("input", function () { el.vol.value = vol.value; el.vol.dispatchEvent(new Event("input")); });
        d.addEventListener("keydown", function (e) { if (e.code === "Space" && !e.target.closest("input, button")) { e.preventDefault(); toggle(); } });
        function sync() {
          d.body.className = "pip" + ["is-playing", "is-loading", "is-muted"].filter(function (c) { return body.classList.contains(c); }).map(function (c) { return " " + c; }).join("");
          var src = !el.cover.hidden && el.cover.src ? el.cover.src : new URL(LOGO, location.href).href;
          if (art.src !== src) art.src = src;
          art.parentNode.classList.toggle("logo", el.cover.hidden);
          ttl.textContent = el.title.textContent; art2.textContent = el.artist.textContent;
          if (d.activeElement !== vol) { vol.value = el.vol.value; vol.style.setProperty("--fill", el.vol.value + "%"); }
          var label = playBtns[0].getAttribute("aria-label"); q("[data-pip-play]").setAttribute("aria-label", label);
        }
        var mo = new MutationObserver(sync);
        mo.observe(body, { attributes: true, attributeFilter: ["class"] });
        [el.title, el.artist].forEach(function (n) { mo.observe(n, { childList: true, characterData: true, subtree: true }); });
        mo.observe(el.cover, { attributes: true, attributeFilter: ["src", "hidden"] });
        mo.observe(el.vol, { attributes: true });
        el.vol.addEventListener("input", sync);
        sync();
        body.classList.add("pip-open");
        w.addEventListener("pagehide", function () { mo.disconnect(); el.vol.removeEventListener("input", sync); pipWin = null; body.classList.remove("pip-open"); });
      }).catch(function () { setStatus("The floating player couldn't open here. Try “Player window”.", "warn"); });
    }
  })();
  // Browsers don't let a new window start sound until it's clicked once (Safari always, Chrome usually): the
  // window then shows one big "Continue listening here" button. The tab keeps playing until it's pressed, then
  // stops ("one player at a time"), so there's no silence in between.
  function offerHandoff() {
    if ($("[data-handoff]")) return;
    var o = document.createElement("div");
    o.className = "handoff"; o.setAttribute("data-handoff", "");
    o.innerHTML = '<button type="button" class="handoff-btn"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.4-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z"/></svg>Continue listening here</button>' +
      '<p>Your browser needs one click to start the sound in this window. The other tab keeps playing until then.</p>';
    o.querySelector("button").addEventListener("click", function () { o.remove(); retried = false; setStatus(""); start(); });
    document.body.appendChild(o);
    o.querySelector("button").focus();
  }
  // The player window was opened while music played in the other tab: start here (the other tab stops
  // when this one plays). If the browser won't start sound without a click, the Play button is there.
  if (POPOUT && /[?&]autoplay\b/.test(location.search)) setTimeout(function () { if (!wantPlaying) { retried = false; start(); } }, 300);

  /* ================= "Get the app" hint (phones) ================= */
  // Android/Chrome: the site is installable (manifest), so Chrome hands us an install prompt; we
  // show our own small card with an Install button. iPhone: no install button is allowed, so the
  // card explains Share → "Add to Home Screen". Shown after ~20 s on the page, not in full screen,
  // never inside the installed app; ✕ hides it for 30 days. ?installhint shows it at once (testing).
  (function () {
    var KEY = "avrack.installHint", DAYS30 = 30 * 864e5;
    var standalone = (window.matchMedia && matchMedia("(display-mode: standalone)").matches) || navigator.standalone === true;
    var testNow = /[?&]installhint\b/.test(location.search);
    function dismissedRecently() { try { var t = +(localStorage.getItem(KEY) || 0); return t === -1 || Date.now() - t < DAYS30; } catch (e) { return false; } }
    function remember(v) { try { localStorage.setItem(KEY, String(v)); } catch (e) { /* fine */ } }
    if (POPOUT || standalone || (!testNow && dismissedRecently()) || !phoneMq || !phoneMq.matches) return;

    var deferred = null, card = null, shown = false, ready = false;
    window.addEventListener("beforeinstallprompt", function (e) { e.preventDefault(); deferred = e; maybeShow(); });
    window.addEventListener("appinstalled", function () { remember(-1); hide(); });

    function build() {
      card = document.createElement("div");
      card.className = "install-hint";
      card.setAttribute("role", "dialog");
      card.setAttribute("aria-label", "Get the AvRack app");
      var ios = appleMobile && !deferred;
      card.innerHTML =
        '<img src="assets/icons/icon-192.png" alt="">' +
        '<div class="ih-text"><strong>' + (ios ? "Add AvRack to your Home Screen" : "Get the AvRack app") + '</strong>' +
        '<span>' + (ios
          ? 'Tap <svg viewBox="0 0 24 24" aria-label="Share"><path d="M12 3v12M8 7l4-4 4 4M5 11v8a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-8"/></svg> Share, then “Add to Home Screen”. Opens full screen, like an app.'
          : "Full screen, on your home screen. Free, no app store.") + '</span></div>' +
        (ios ? "" : '<button type="button" class="ih-install">Install</button>') +
        '<button type="button" class="ih-close" aria-label="Not now">✕</button>';
      card.querySelector(".ih-close").addEventListener("click", function () { remember(Date.now()); hide(); });
      var inst = card.querySelector(".ih-install");
      if (inst) inst.addEventListener("click", function () {
        if (!deferred) return;
        deferred.prompt();
        var choice = deferred.userChoice;
        deferred = null;
        if (choice && choice.then) choice.then(function (c) { remember(c && c.outcome === "accepted" ? -1 : Date.now()); });
        hide();
      });
      document.body.appendChild(card);
    }
    function maybeShow() {
      if (shown || !ready || npFull || updateNote) return;
      if (!deferred && !appleMobile) return;   // Android/desktop Chrome: only when Chrome says it can install
      shown = true; build();
    }
    function hide() { if (card) { card.remove(); card = null; } }
    setTimeout(function () { ready = true; maybeShow(); }, testNow ? 300 : 20000);
    // if it was waiting (full screen open), try again when it closes
    setInterval(function () { if (!shown) maybeShow(); }, 5000);
  })();

  /* ================= update check ================= */
  // Home Screen apps (and tabs left open) can keep running an old version for days, because
  // iOS resumes them instead of reloading. Compare this page's version (the ?v= on its own
  // script tag) with version.json; when a newer one is published, reload quietly if nothing is
  // playing, otherwise offer a tap-to-refresh note (never interrupts the music by itself).
  // Publishing: bump ?v= in index.html AND "v" in version.json together.
  var BUILD = +(((document.currentScript && document.currentScript.src) || "").match(/[?&]v=(\d+)/) || [0, 0])[1];
  var updateNote = null, pendingVersion = 0;

  function reloadInto(v) {
    try { sessionStorage.setItem("avrack.reloadedFor", String(v)); } catch (e) { /* ignore */ }
    // A new address, so neither the browser nor GitHub's cache hands back the old page.
    var params = new URLSearchParams(location.search);
    params.set("u", v);
    location.replace(location.pathname + "?" + params.toString() + location.hash);
  }

  function offerUpdate(v) {
    if (!updateNote) {
      updateNote = document.createElement("button");
      updateNote.type = "button";
      updateNote.className = "update-note";
      updateNote.textContent = "Update available · tap to refresh";
      updateNote.addEventListener("click", function () { reloadInto(pendingVersion); });
      document.body.appendChild(updateNote);
    }
    pendingVersion = v;
  }

  function checkForUpdate() {
    if (!BUILD || !window.fetch) return;
    fetch("version.json?n=" + Date.now(), { cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        var v = j && +j.v;
        if (!v || v <= BUILD) return;
        var tried = null;
        try { tried = sessionStorage.getItem("avrack.reloadedFor"); } catch (e) { /* ignore */ }
        if (!wantPlaying && !casting && tried !== String(v)) reloadInto(v); // quiet, nothing playing
        else offerUpdate(v);                                              // playing, or already tried once
      })
      .catch(function () { /* offline: try again later */ });
  }
  setTimeout(checkForUpdate, 5000);
  setInterval(checkForUpdate, 10 * 60 * 1000);
  document.addEventListener("visibilitychange", function () { if (!document.hidden) checkForUpdate(); });

  /* ================= init ================= */

  $("[data-tagline]").textContent = cfg.tagline;
  $("[data-station-name]").textContent = cfg.stationName;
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
