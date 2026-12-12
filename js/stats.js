/* AvRack Radio: the Stats page (added 2026-12-11).
   Top artists today (resets at midnight) and this week (resets Sunday at midnight), station time.
   The music PC counts them from RadioBOSS's play reports every 5 minutes (C:\AvRack\stats.ps1) and
   publishes stats.json + the artists' pictures next to history.json.
   It's a view of the same page (avrackradio.com/#stats), not a separate page, so opening it never
   stops the music: the main sections hide, the mini player stays. Any other link brings them back. */
(function () {
  "use strict";
  var cfg = window.AVRACK_CONFIG || {};
  var base = (cfg.historyUrl || "https://stream.avrackradio.com/history.json").replace(/[^\/]*$/, "");
  var url = cfg.statsUrl || base + "stats.json";
  var view = document.querySelector("[data-stats]");
  if (!view) return;
  var list = view.querySelector("[data-stats-list]"), summary = view.querySelector("[data-stats-summary]"),
      empty = view.querySelector("[data-stats-empty]"), tabs = view.querySelectorAll("[data-stats-tab]");
  var data = null, period = "today", timer = null, loadedAt = 0;

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function fmtDay(iso) {   // "2026-12-06" → "Sun, Dec 6"
    var p = iso.split("-"), d = new Date(+p[0], +p[1] - 1, +p[2]);
    return d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
  }

  function render() {
    tabs.forEach(function (t) { t.setAttribute("aria-checked", String(t.getAttribute("data-stats-tab") === period)); });
    var p = data && data[period];
    if (!p || !p.top || !p.top.length) {
      list.innerHTML = ""; summary.textContent = "";
      empty.hidden = false;
      empty.textContent = data ? (period === "today" ? "No songs yet today: check back soon." : "No songs yet this week.") :
        "The stats couldn't be loaded right now. Try again in a minute.";
      return;
    }
    empty.hidden = true;
    summary.textContent = p.plays.toLocaleString() + " songs from " + p.artists.toLocaleString() + " artists " +
      (period === "today" ? "today" : "since " + fmtDay(p.from));
    list.innerHTML = p.top.map(function (a, i) {
      var img = a.img ? base + a.img : "assets/logo.svg";
      return '<li class="ta' + (a.img ? "" : " no-img") + '">' +
        '<span class="ta-pic"><img src="' + esc(img) + '" alt="" loading="lazy" onerror="this.onerror=null;this.src=\'assets/logo.svg\';this.parentNode.parentNode.classList.add(\'no-img\')"></span>' +
        '<span class="ta-rank">' + (i + 1) + '</span>' +
        '<span class="ta-text"><strong>' + esc(a.name) + '</strong><span>' + a.plays + (a.plays === 1 ? " play" : " plays") + "</span></span></li>";
    }).join("");
  }

  function load() {
    loadedAt = Date.now();
    fetch(url + "?t=" + Date.now(), { cache: "no-store" }).then(function (r) { return r.json(); })
      .then(function (j) { data = j; render(); })
      .catch(function () { if (!data) render(); });
  }

  function show(on) {
    document.body.classList.toggle("view-stats", on);
    document.querySelectorAll('nav a[href="#stats"]').forEach(function (a) { a.classList.toggle("active", on); });
    clearInterval(timer);
    if (on) {
      window.scrollTo(0, 0);
      if (Date.now() - loadedAt > 60000) load();
      timer = setInterval(function () { if (!document.hidden) load(); }, 5 * 60 * 1000);
    }
  }
  function route() {
    var on = location.hash === "#stats";
    var was = document.body.classList.contains("view-stats");
    show(on);
    // Leaving Stats for another section: bring it into view (it was hidden when the link was clicked)
    if (was && !on && location.hash.length > 1) {
      var t = document.getElementById(location.hash.slice(1));
      if (t) t.scrollIntoView();
    }
  }

  tabs.forEach(function (t) {
    t.addEventListener("click", function () { period = t.getAttribute("data-stats-tab"); render(); });
  });
  window.addEventListener("hashchange", route);
  route();
})();
