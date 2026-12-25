/* ============================================================
   HOME — everything that moves on the home page: opening screen,
   gold dust, countdown, light/dark theme, menu, scrolling
   effects, and the parts that change for UK / Pakistan
   (announcement, how to pay, contact details).
   ============================================================ */
const Home = (function () {
  const esc = Store.esc;
  const $ = function (id) { return document.getElementById(id); };
  let revealWatcher = null;

  /* ---------- Opening screen ---------- */
  function hideLoader() { $("loader").classList.add("done"); }

  /* ---------- Sale countdown ---------- */
  function pad(n) { return String(n).padStart(2, "0"); }
  function everySecond() {
    const left = new Date(Store.state.settings.saleEnd || 0).getTime() - Date.now();
    $("countdown").style.display = left > 0 ? "" : "none";
    if (left > 0) {
      flipTo($("cdDays"), pad(Math.floor(left / 86400000)));
      flipTo($("cdHours"), pad(Math.floor(left / 3600000) % 24));
      flipTo($("cdMins"), pad(Math.floor(left / 60000) % 60));
      flipTo($("cdSecs"), pad(Math.floor(left / 1000) % 60));
    }
  }
  /* Only a number that changed flips over, like the cards of an old flip clock */
  function flipTo(el, value) {
    if (el.textContent === value) return;
    el.textContent = value;
    el.classList.remove("flip"); void el.offsetWidth; el.classList.add("flip");
  }

  /* ---------- Hero: the gold dust follows the mouse ---------- */
  const mouse = { x: 0.5, y: 0.5 };
  function heroMouse() {
    const hero = $("hero");
    hero.addEventListener("mousemove", function (e) {
      const box = hero.getBoundingClientRect();
      mouse.x = (e.clientX - box.left) / box.width;
      mouse.y = (e.clientY - box.top) / box.height;
    });
    hero.addEventListener("mouseleave", function () { mouse.x = mouse.y = 0.5; });
  }

  /* ---------- Hero: slow gold dust over the banner ---------- */
  function heroDust() {
    const canvas = $("heroDust"), hero = $("hero");
    if (!canvas.getContext || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const ctx = canvas.getContext("2d");
    let w = 0, h = 0, running = false, frame = 0, colour = "#c9a467";
    const dots = [];
    for (let i = 0; i < 110; i++) {
      dots.push({ x: Math.random(), y: Math.random(), size: 0.6 + Math.random() * 1.8, speed: 0.00015 + Math.random() * 0.0005, depth: 0.2 + Math.random() * 0.8, phase: Math.random() * 6.28 });
    }
    function resize() {
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      w = hero.clientWidth; h = hero.clientHeight;
      canvas.width = w * ratio; canvas.height = h * ratio;
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    }
    function draw() {
      if (!running) return;
      if (frame++ % 60 === 0) colour = getComputedStyle(document.documentElement).getPropertyValue("--gold").trim() || colour;
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = colour;
      dots.forEach(function (d) {
        d.y -= d.speed;
        if (d.y < -0.02) { d.y = 1.02; d.x = Math.random(); }
        // Dots that are "closer" move more when the mouse moves
        const x = d.x * w + (mouse.x - 0.5) * -40 * d.depth + Math.sin(frame * 0.008 + d.phase) * 8;
        const y = d.y * h + (mouse.y - 0.5) * -40 * d.depth;
        ctx.globalAlpha = (0.25 + 0.35 * Math.sin(frame * 0.02 + d.phase) ** 2) * d.depth;
        ctx.beginPath();
        ctx.arc(x, y, d.size * d.depth + 0.4, 0, 6.2832);
        ctx.fill();
      });
      requestAnimationFrame(draw);
    }
    resize();
    window.addEventListener("resize", resize);
    // Only draw while the hero is on the screen
    if (!("IntersectionObserver" in window)) { running = true; return draw(); }
    new IntersectionObserver(function (entries) {
      const visible = entries[0].isIntersecting;
      if (visible && !running) { running = true; draw(); }
      running = visible;
    }).observe(hero);
  }

  /* ---------- Scrolling: progress line, header shadow, spotlight photo drift ---------- */
  function onScroll() {
    const max = document.documentElement.scrollHeight - window.innerHeight;
    $("progress").style.width = (max > 0 ? (window.scrollY / max) * 100 : 0) + "%";
    $("header").classList.toggle("scrolled", window.scrollY > 40);
    // The banner watch turns up to 75° while you scroll past the hero (skipped for reduced motion)
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const heroHeight = Math.max($("hero").offsetHeight, 1);
      const turn = Math.min(window.scrollY / heroHeight, 1);
      document.documentElement.style.setProperty("--turn", (turn * 75).toFixed(1) + "deg");
    }
    const art = document.querySelector(".spot-art");
    if (art) {
      const box = art.getBoundingClientRect();
      if (box.bottom > 0 && box.top < window.innerHeight) {
        const amount = (box.top + box.height / 2 - window.innerHeight / 2) / window.innerHeight; // -1 … 1
        art.querySelector("img").style.transform = "translateY(" + amount * -7 + "%)";
      }
    }
  }

  /* Sections fade up when you scroll to them. Call again after adding new parts to the page. */
  function watchReveals(scope) {
    const items = (scope || document).querySelectorAll(".reveal:not(.in)");
    if (!("IntersectionObserver" in window)) { items.forEach(function (el) { el.classList.add("in"); }); return; }
    if (!revealWatcher) {
      revealWatcher = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) return;
          entry.target.classList.add("in");
          revealWatcher.unobserve(entry.target);
          if (entry.target.dataset.count) countUp(entry.target);
        });
      }, { threshold: 0.12 });
    }
    items.forEach(function (el) { revealWatcher.observe(el); });
  }

  /* ---------- Collections row: arrows and the "1 / 7" counter ---------- */
  function rowStep() {
    const row = $("catGrid"), card = row.firstElementChild;
    return card ? card.getBoundingClientRect().width + parseFloat(getComputedStyle(row).columnGap || 0) : 1;
  }
  function updateRow() {
    const row = $("catGrid"), total = row.children.length;
    const first = Math.min(total, Math.round(row.scrollLeft / rowStep()) + 1);
    const end = row.scrollLeft + row.clientWidth >= row.scrollWidth - 2;
    $("catCount").textContent = total ? first + " / " + total : "";
    $("catPrev").disabled = row.scrollLeft < 2;
    $("catNext").disabled = end;
  }
  function collectionRow() {
    const row = $("catGrid");
    $("catPrev").addEventListener("click", function () { row.scrollBy({ left: -rowStep(), behavior: "smooth" }); });
    $("catNext").addEventListener("click", function () { row.scrollBy({ left: rowStep(), behavior: "smooth" }); });
    row.addEventListener("scroll", updateRow, { passive: true });
    window.addEventListener("resize", updateRow);
  }

  /* Numbers count up from zero */
  function countUp(box) {
    const el = box.querySelector("strong"), target = Number(box.dataset.count), started = performance.now();
    (function step(now) {
      const t = Math.min(1, (now - started) / 1400);
      el.textContent = Math.round(target * (1 - Math.pow(1 - t, 3))) + (box.dataset.suffix || "");
      if (t < 1) requestAnimationFrame(step);
    })(started);
  }

  function renderStats() {
    const list = Store.visible();
    const photos = list.reduce(function (n, p) { return n + p.images; }, 0);
    const brands = new Set(list.map(function (p) { return p.brand; })).size;
    const stats = [[list.length, "Watches"], [brands, "Brands"], [photos, "Real photos"], [100, "Automatic", "%"]];
    $("stats").innerHTML = stats.map(function (s, i) {
      return '<div class="stat reveal" data-count="' + s[0] + '" data-suffix="' + (s[2] || "") + '" style="--d:' + i * 0.08 + 's"><strong>0</strong><span>' + s[1] + "</span></div>";
    }).join("");
    watchReveals($("stats"));
  }

  /* ---------- Phone menu ---------- */
  function menu() {
    const nav = $("nav");
    $("menuBtn").addEventListener("click", function () { nav.classList.toggle("open"); });
    nav.addEventListener("click", function (e) { if (e.target.tagName === "A") nav.classList.remove("open"); });
  }

  /* ---------- UK / Pakistan switch ---------- */
  function regionSwitch() {
    const box = $("regionSwitch");
    box.addEventListener("click", function (e) {
      const btn = e.target.closest("button[data-region]");
      if (!btn) return;
      Store.setRegion(btn.dataset.region);
      toast("Showing prices for " + Store.region().name + " (" + Store.region().currency + ")", "fa-earth-europe");
    });
  }

  /* ---------- Everything that depends on the country and the admin settings ---------- */
  function renderRegion() {
    const s = Store.state.settings, r = Store.region(), code = Store.state.region;
    const box = $("regionSwitch");
    box.dataset.region = code;
    box.querySelectorAll("button").forEach(function (b) { b.classList.toggle("on", b.dataset.region === code); });

    $("announce").textContent = s["announce" + code] || "";
    $("storyDelivery").textContent = "Worldwide";
    document.querySelectorAll("[data-wa]").forEach(function (a) { a.href = Store.whatsapp(); });

    /* How to pay */
    const bank = Store.bank();
    const cards = {
      paypal: ["fa-brands fa-paypal", "PayPal", "Pay safely with your PayPal account or card. You get the link after you place the order.", s.paypal ? '<a class="link" href="' + esc(s.paypal) + '" target="_blank" rel="noopener">Open PayPal <i class="fa-solid fa-arrow-right"></i></a>' : ""],
      bank: ["fa-solid fa-building-columns", "Bank transfer", "Send the amount to our account and put your order number as the reference.", bank ? "<pre>" + esc(bank) + "</pre>" : ""],
      ebay: ["fa-brands fa-ebay", "eBay", "Prefer eBay? Buy the same watches from our eBay shop with eBay buyer protection.", s.ebay ? '<a class="link" href="' + esc(s.ebay) + '" target="_blank" rel="noopener">Visit our eBay shop <i class="fa-solid fa-arrow-right"></i></a>' : ""],
      cod: ["fa-solid fa-hand-holding-dollar", "Cash on delivery", "Pay the rider in cash when the watch reaches your door.", ""],
      whatsapp: ["fa-brands fa-whatsapp", "Order on WhatsApp", "Send us a message, ask anything, and we arrange payment and delivery with you.", '<a class="link" href="' + esc(Store.whatsapp()) + '" target="_blank" rel="noopener">Start a chat <i class="fa-solid fa-arrow-right"></i></a>'],
    };
    $("payLead").textContent = "Ways to pay in " + r.name + ". All prices are shown in " + r.currency + ".";
    $("payGrid").innerHTML = r.payments.map(function (key, i) {
      const c = cards[key];
      return '<div class="pay-card" style="--d:' + i * 0.08 + 's"><i class="' + c[0] + '"></i><h3>' + c[1] + "</h3><p>" + c[2] + "</p>" + c[3] + "</div>";
    }).join("");

    /* Contact cards and footer icons — a card only shows when the admin has filled it in */
    const phone = Store.phone();
    const contact = [
      ["whatsapp", "fa-brands fa-whatsapp", "WhatsApp", "Chat & order", Store.whatsapp()],
      phone ? ["phone", "fa-solid fa-phone", "Call us", phone, "tel:" + phone.replace(/[^\d+]/g, "")] : null,
      s.email ? ["email", "fa-regular fa-envelope", "Email", s.email, "mailto:" + s.email] : null,
      s.ebay ? ["ebay", "fa-brands fa-ebay", "eBay", "Our eBay shop", s.ebay] : null,
      s.tiktok ? ["tiktok", "fa-brands fa-tiktok", "TikTok", "Watch our videos", s.tiktok] : null,
      s.facebook ? ["facebook", "fa-brands fa-facebook-f", "Facebook", "Like our page", s.facebook] : null,
      s.instagram ? ["instagram", "fa-brands fa-instagram", "Instagram", "See new arrivals", s.instagram] : null,
    ].filter(Boolean);
    $("contactCards").innerHTML = contact.map(function (c, i) {
      const outside = c[4].indexOf("http") === 0 ? ' target="_blank" rel="noopener"' : "";
      return '<a class="social-card ' + c[0] + ' reveal" style="--d:' + i * 0.08 + 's" href="' + esc(c[4]) + '"' + outside + '><i class="' + c[1] + '"></i><strong>' + c[2] + "</strong><small>" + esc(c[3]) + "</small></a>";
    }).join("");
    $("socialRow").innerHTML = contact.map(function (c) {
      const outside = c[4].indexOf("http") === 0 ? ' target="_blank" rel="noopener"' : "";
      return '<a href="' + esc(c[4]) + '"' + outside + ' aria-label="' + c[2] + '"><i class="' + c[1] + '"></i></a>';
    }).join("");
    /* Round social buttons in a column above the WhatsApp button, in this order.
       All are always shown. One whose link is still empty on the admin Settings tab
       keeps its colour but cannot be clicked ("coming soon") until the link is filled in. */
    const social = [
      ["tiktok", "fa-brands fa-tiktok", "TikTok", s.tiktok],
      ["facebook", "fa-brands fa-facebook-f", "Facebook", s.facebook],
      ["instagram", "fa-brands fa-instagram", "Instagram", s.instagram],
      ["ebay", "fa-brands fa-ebay", "eBay", s.ebay],
      ["call", "fa-solid fa-phone", "Call us", phone ? "tel:" + phone.replace(/[^\d+]/g, "") : ""],
      ["email", "fa-regular fa-envelope", "Email", s.email ? "mailto:" + s.email : ""],
    ];
    $("floatLinks").hidden = false;
    $("floatLinks").innerHTML = social.map(function (d, i) {
      // --i counts from the bottom, so the buttons pop up one after another starting next to WhatsApp
      const inner = '<b class="fl-face"><i class="' + d[1] + '"></i></b><span>' + d[2] + "</span>";
      const order = ' style="--i:' + (social.length - 1 - i) + '"';
      if (!d[3]) return '<span class="fl-item ' + d[0] + ' soon"' + order + ' aria-disabled="true" title="' + d[2] + ' — coming soon">' + inner + "</span>";
      const outside = d[3].indexOf("http") === 0 ? ' target="_blank" rel="noopener"' : "";
      return '<a class="fl-item ' + d[0] + '"' + order + ' href="' + esc(d[3]) + '"' + outside + ' aria-label="' + d[2] + '">' + inner + "</a>";
    }).join("");

    $("footContact").innerHTML = "Order or ask a question on WhatsApp — we reply quickly." +
      (phone ? "<br>Phone: " + esc(phone) : "") + (s.email ? "<br>Email: " + esc(s.email) : "");
    watchReveals($("contactCards"));

    /* Delivery, support and payment boxes above the footer */
    const payNames = { paypal: "PayPal", bank: "bank transfer", ebay: "eBay", cod: "cash on delivery", whatsapp: "WhatsApp" };
    const fee = Store.delivery();
    const perks = [
      ["fa-solid fa-truck-fast", "Delivery to your door", "Worldwide" + (fee ? " · " + Store.money(fee) : "")],
      ["fa-brands fa-whatsapp", "Real people, quick replies", "Ask anything and order on WhatsApp"],
      ["fa-solid fa-wallet", "Pay your way", r.payments.map(function (key) { return payNames[key]; }).join(", ").replace(/^./, function (c) { return c.toUpperCase(); })],
      ["fa-solid fa-camera", "Real photos", "Every watch is photographed by us"],
    ];
    $("perks").innerHTML = perks.map(function (k, i) {
      return '<div class="perk reveal" style="--d:' + i * 0.08 + 's"><i class="' + k[0] + '"></i><strong>' + k[1] + "</strong><span>" + esc(k[2]) + "</span></div>";
    }).join("");
    watchReveals($("perks"));
    renderStats();
  }

  /* ---------- Start (runs before the watches have loaded) ---------- */
  function start() {
    menu();
    heroMouse();
    heroDust();
    collectionRow();
    regionSwitch();
    $("year").textContent = new Date().getFullYear();
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    watchReveals();
  }

  /* ---------- Runs when the watches and settings have arrived ---------- */
  function ready() {
    renderRegion();
    Store.on(function (what) { if (what === "region") renderRegion(); });
    everySecond();
    setInterval(everySecond, 1000);
    setTimeout(hideLoader, 500);
  }

  return { start: start, ready: ready, watchReveals: watchReveals, updateRow: updateRow, hideLoader: hideLoader };
})();

Home.start();
