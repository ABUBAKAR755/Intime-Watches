/* ============================================================
   LOGO CLOCK — draws the 24 hour ticks of the Intime clock logo
   inside the large hero watermark (see index.html .hero-watermark).
   The ticks are made here so the HTML stays short. The hands and
   the fade-in are animated in css/motion.css.
   ============================================================ */
(function () {
  const group = document.getElementById("logoTicks");
  if (!group) return;
  const NS = "http://www.w3.org/2000/svg";
  const cx = 200, cy = 200;

  for (let i = 0; i < 24; i++) {
    const angle = (i * 15) * Math.PI / 180;      // 15 degrees between ticks
    const major = i % 6 === 0;                   // every quarter hour is a thicker tick
    const outer = 160, inner = major ? 128 : 138;
    const line = document.createElementNS(NS, "line");
    line.setAttribute("x1", (cx + outer * Math.sin(angle)).toFixed(2));
    line.setAttribute("y1", (cy - outer * Math.cos(angle)).toFixed(2));
    line.setAttribute("x2", (cx + inner * Math.sin(angle)).toFixed(2));
    line.setAttribute("y2", (cy - inner * Math.cos(angle)).toFixed(2));
    line.setAttribute("class", "lc-tick" + (major ? " major" : ""));
    line.style.setProperty("--i", i);            // the ticks light up one after another
    group.appendChild(line);
  }
})();
