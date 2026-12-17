/* AvRack Radio: the owner's listening-stats page (listening.html).
   Reads listen-stats.json, which the music PC (C:\AvRack\listen-stats.ps1) writes every 10 minutes: totals only.
   ?data=<url> reads another file (used by the tests). */
(function () {
  "use strict";
  var q = location.search.match(/[?&]data=([^&]+)/);
  var URL_ = q ? decodeURIComponent(q[1]) : "https://stream.avrackradio.com/listen-stats.json";
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var data = null, period = "today";
  try { period = sessionStorage.getItem("ls-period") || "today"; } catch (e) { }

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function n(x) { return (x || 0).toLocaleString("en-US"); }
  function hrs(h) { h = h || 0; return h >= 100 ? n(Math.round(h)) : h >= 10 ? h.toFixed(0) : h.toFixed(1); }
  function dur(s) {
    s = Math.round(s || 0);
    if (s < 60) return s + " s";
    var h = Math.floor(s / 3600), m = Math.round((s % 3600) / 60);
    if (m === 60) { h++; m = 0; }
    return h ? h + " h " + (m ? m + " min" : "") : m + " min";
  }
  function mins(m) { return dur((m || 0) * 60); }
  function when(unix, withDay) {
    if (!unix) return "";
    var d = new Date(unix * 1000);
    var t = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
    return withDay === false ? t : d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }) + ", " + t;
  }
  function ago(unix) {
    var m = Math.round((Date.now() / 1000 - unix) / 60);
    return m < 1 ? "just now" : m < 60 ? m + " min ago" : Math.round(m / 60) + " h ago";
  }

  // ---- hover tooltip for chart columns
  var tip = $("[data-ls-tip]");
  function showTip(e, text) {
    tip.textContent = text; tip.hidden = false;
    var r = e.currentTarget.getBoundingClientRect(), w = tip.offsetWidth;
    tip.style.left = Math.max(6, Math.min(innerWidth - w - 6, r.left + r.width / 2 - w / 2)) + "px";
    tip.style.top = Math.max(6, r.top - tip.offsetHeight - 8) + "px";
  }
  function hideTip() { tip.hidden = true; }

  function columns(box, items, axis, unit) {
    box.textContent = "";
    var max = Math.max.apply(null, items.map(function (i) { return i.v; }).concat([0]));
    var cols = el("div", "ls-cols");
    items.forEach(function (i) {
      var c = el("div", "c" + (i.v ? "" : " zero")); c.tabIndex = 0;
      var bar = el("i"); bar.style.height = (max ? Math.max(2, i.v / max * 100) : 0) + "%"; c.appendChild(bar);
      var label = i.label + ": " + hrs(i.v) + " " + unit;
      c.setAttribute("aria-label", label);
      c.addEventListener("mouseenter", function (e) { showTip(e, label); });
      c.addEventListener("focus", function (e) { showTip(e, label); });
      c.addEventListener("mouseleave", hideTip); c.addEventListener("blur", hideTip);
      cols.appendChild(c);
    });
    box.appendChild(cols);
    if (max) box.appendChild(el("span", "ls-max", "top " + hrs(max) + " " + unit));
    var ax = el("div", "ls-axis"); axis.forEach(function (a) { ax.appendChild(el("span", null, a)); }); box.appendChild(ax);
    // the same numbers as a table
    var det = el("details"); det.appendChild(el("summary", null, "Show as a table"));
    var t = el("table"), tb = el("tbody");
    items.forEach(function (i) { var tr = el("tr"); tr.appendChild(el("td", null, i.label)); tr.appendChild(el("td", null, hrs(i.v) + " " + unit)); tb.appendChild(tr); });
    t.appendChild(tb); det.appendChild(t); box.appendChild(det);
  }

  function bars(list, items, valueText, quiet) {
    list.textContent = "";
    if (!items.length) { list.appendChild(el("li", "ls-empty", "Nothing yet.")); return; }
    var max = Math.max.apply(null, items.map(function (i) { return i.v; }));
    items.forEach(function (i) {
      var li = el("li"), tr = el("span", "tr"), fl = el("span", "fl");
      li.appendChild(el("span", "nm", i.name)).title = i.name;
      fl.style.width = (max ? i.v / max * 100 : 0) + "%"; tr.appendChild(fl); li.appendChild(tr);
      li.appendChild(el("span", "vl", valueText(i)));
      list.appendChild(li);
    });
  }

  function tile(ul, value, label, sub) {
    var li = el("li"); li.appendChild(el("strong", null, value)); li.appendChild(el("span", null, label));
    if (sub) li.appendChild(el("em", null, sub));
    ul.appendChild(li);
  }

  function renderNow() {
    var now = data.now || { streams: {}, total: 0 };
    $("[data-ls-now]").textContent = n(now.total);
    $("[data-ls-now-word]").textContent = now.total === 1 ? "listener" : "listeners";
    var ul = $("[data-ls-now-streams]"); ul.textContent = "";
    Object.keys(data.streamNames || {}).forEach(function (k) {
      var c = (now.streams || {})[k] || 0, li = el("li", c ? "" : "zero");
      li.appendChild(el("b", null, String(c))); li.appendChild(document.createTextNode(data.streamNames[k].split(" · ")[0] + (/^(direct|sc)/.test(k) ? " " + data.streamNames[k].split(" · ")[1] : "")));
      ul.appendChild(li);
    });
    $("[data-ls-updated]").textContent = "Updated " + ago(data.updated) + " (" + when(data.updated, false) + ") · every 10 minutes";
    $("[data-ls-now-when]").textContent = "at " + when(data.updated, false) + ", " + ago(data.updated);
  }

  function renderPeriod() {
    var p = data.periods[period]; if (!p) return;
    [].forEach.call(document.querySelectorAll("[data-ls-tabs] button"), function (b) { b.setAttribute("aria-selected", b.dataset.p === period ? "true" : "false"); });
    var t = p.total, ul = $("[data-ls-tiles]"); ul.textContent = "";
    tile(ul, hrs(t.hours), "hours listened");
    tile(ul, n(t.sessions), "listening sessions");
    tile(ul, n(t.unique), "different listeners", "devices or apps");
    tile(ul, p.peak && p.peak.n ? n(p.peak.n) : "–", "most at once", p.peak && p.peak.n ? when(p.peak.at) : "");
    tile(ul, mins(t.avgMin), "average session");
    var lg = period === "all" && data.allTime && data.allTime.longest ? data.allTime.longest : null;
    tile(ul, dur(lg ? lg.s : t.longest), "longest session", lg ? when(lg.t) : "");
    $("[data-ls-split]").textContent = "Outside listeners: " + hrs(p.outside.hours) + " h in " + n(p.outside.sessions) + " sessions · from home: " +
      hrs(p.home.hours) + " h in " + n(p.home.sessions) + " · plus " + n(p.checks) + " quick checks under a minute" +
      (p.from ? " · since " + new Date(p.from + "T00:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "");

    var tb = $("[data-ls-streams] tbody"), tf = $("[data-ls-streams] tfoot"); tb.textContent = ""; tf.textContent = "";
    p.streams.forEach(function (s) {
      var tr = el("tr", s.sessions ? "" : "zero"), name = el("td"), parts = s.name.split(" · ");
      name.appendChild(document.createTextNode(parts[0]));
      if (parts.length > 1) name.appendChild(el("small", null, parts.slice(1).join(" · ") + (data.since && data.since[s.key] && period === "all" ? " · since " + data.since[s.key] : "")));
      tr.appendChild(name);
      [n(s.sessions), hrs(s.hours), s.unique == null ? "–" : n(s.unique), s.sessions ? mins(s.avgMin) : "–", s.sessions ? dur(s.longest) : "–"].forEach(function (v) { tr.appendChild(el("td", null, v)); });
      tb.appendChild(tr);
    });
    var tr = el("tr"); tr.appendChild(el("td", null, "All streams"));
    [n(t.sessions), hrs(t.hours), n(t.unique), t.sessions ? mins(t.avgMin) : "–", t.sessions ? dur(t.longest) : "–"].forEach(function (v) { tr.appendChild(el("td", null, v)); });
    tf.appendChild(tr);

    bars($("[data-ls-how]"), (p.how || []).map(function (h) { return { name: h.name, v: h.hours, s: h.sessions }; }).sort(function (a, b) { return b.v - a.v; }),
      function (i) { return hrs(i.v) + " h · " + n(i.s); });
    var r = p.robots || { visits: 0, hours: 0, top: [] };
    $("[data-ls-bots-sum]").textContent = n(r.visits) + " visits, " + hrs(r.hours) + " hours connected in all.";
    bars($("[data-ls-bots]"), (r.top || []).map(function (b) { return { name: b.name, v: b.visits, h: b.hours }; }).sort(function (a, b) { return b.v - a.v; }),
      function (i) { return n(i.v) + (i.h >= 0.1 ? " · " + hrs(i.h) + " h" : ""); }, true);
  }

  function renderCharts() {
    var h = data.hourOfDay || [];
    columns($("[data-ls-hours]"), h.map(function (v, i) {
      var a = i % 12 || 12, b = (i + 1) % 12 || 12;
      return { v: v, label: a + (i < 12 ? " am" : " pm") + "–" + b + (i + 1 < 12 || i + 1 === 24 ? " am" : " pm") };
    }), ["12 am", "6 am", "noon", "6 pm", "12 am"], "h");
    var d = data.daily || [];
    var fmt = function (s) { return new Date(s + "T00:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" }); };
    columns($("[data-ls-days]"), d.map(function (x) { return { v: x.hours, label: fmt(x.date) }; }),
      d.length ? [fmt(d[0].date), fmt(d[d.length - 1].date)] : [], "h");
  }

  function renderRb() {
    var rb = data.radioBrowser, ul = $("[data-ls-rb]"); ul.textContent = "";
    if (!rb) { ul.appendChild(el("li", "ls-empty", "Not checked yet.")); return; }
    tile(ul, n(rb.clicks), "plays started", "last 24 hours");
    tile(ul, (rb.trend > 0 ? "+" : "") + n(rb.trend), "vs the day before");
    tile(ul, n(rb.votes), "votes");
    tile(ul, rb.ok ? "OK" : "Failing", "their stream check", rb.verified ? "verified" : "");
  }

  function render() { renderNow(); renderPeriod(); renderCharts(); renderRb(); }

  $("[data-ls-tabs]").addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b || !data) return;
    period = b.dataset.p; try { sessionStorage.setItem("ls-period", period); } catch (x) { }
    renderPeriod();
  });

  function load() {
    fetch(URL_ + (URL_.indexOf("?") < 0 ? "?" : "&") + "t=" + Date.now(), { cache: "no-store" })
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (j) { data = j; if (!data.periods[period]) period = "today"; render(); })
      .catch(function () { $("[data-ls-updated]").textContent = "Couldn't load the stats right now. Try again in a minute."; });
  }
  load();
  setInterval(function () { if (!document.hidden) load(); }, 60000);
  document.addEventListener("visibilitychange", function () { if (!document.hidden) load(); });
})();
