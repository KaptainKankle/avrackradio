/* AvRack Radio: the phone menu (added 2026-12-12). On narrow screens the header's links don't fit, so a
   ☰ button opens them as a drop-down (CSS: .menu-btn, .site-header.menu-open). It closes when a link is
   picked, on a tap outside, on Escape, or when the screen gets wide again. Computers keep the normal bar. */
(function () {
  "use strict";
  var header = document.querySelector(".site-header"), btn = document.querySelector("[data-menu-btn]");
  if (!header || !btn) return;
  function set(open) {
    header.classList.toggle("menu-open", open);
    btn.setAttribute("aria-expanded", String(open));
    btn.setAttribute("aria-label", open ? "Close menu" : "Menu");
  }
  btn.addEventListener("click", function (e) { e.stopPropagation(); set(!header.classList.contains("menu-open")); });
  header.querySelectorAll("nav a").forEach(function (a) { a.addEventListener("click", function () { set(false); }); });
  document.addEventListener("click", function (e) { if (header.classList.contains("menu-open") && !header.contains(e.target)) set(false); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && header.classList.contains("menu-open")) { set(false); btn.focus(); } });
  if (window.matchMedia) {
    var mq = window.matchMedia("(max-width: 640px)");
    var off = function () { if (!mq.matches) set(false); };
    if (mq.addEventListener) mq.addEventListener("change", off); else if (mq.addListener) mq.addListener(off);
  }
})();
