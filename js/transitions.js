/* ============================================================
   PAGE TRANSITIONS — fades the page out before going to another
   page of the site (shop, login, sign up, admin). Links to the
   same page (#anchors), other websites, phone and email links are
   left alone. The fade-in on arrival is in css/motion.css.
   Does nothing for visitors who ask for reduced motion.
   ============================================================ */
(function () {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  document.addEventListener("click", function (e) {
    // Only plain left clicks on a link, without Ctrl / Shift / Cmd
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target.closest("a[href]");
    if (!a || a.target) return;

    const url = new URL(a.href, location.href);
    if (url.origin !== location.origin) return;                          // other websites, tel:, mailto:
    if (url.pathname === location.pathname && url.hash) return;          // jump within this page
    if (!/\.html$/.test(url.pathname)) return;                           // only our own pages

    e.preventDefault();
    document.body.classList.add("leaving");
    setTimeout(function () { location.href = url.href; }, 380);
  });

  // Coming back with the browser's Back button: show the page again
  window.addEventListener("pageshow", function (e) {
    if (e.persisted) document.body.classList.remove("leaving");
  });
})();
