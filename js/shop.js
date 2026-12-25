/* ============================================================
   SHOP — collections, filters, watch cards, the photo gallery
   pop-up, the cart and the checkout.
   ============================================================ */
const Shop = (function () {
  const esc = Store.esc, money = Store.money;
  const $ = function (id) { return document.getElementById(id); };

  const PAY_NAMES = {
    paypal: ["fa-brands fa-paypal", "PayPal"],
    bank: ["fa-solid fa-building-columns", "Bank transfer"],
    ebay: ["fa-brands fa-ebay", "Buy on eBay"],
    cod: ["fa-solid fa-hand-holding-dollar", "Cash on delivery"],
    whatsapp: ["fa-brands fa-whatsapp", "Arrange on WhatsApp"],
  };

  /* What the visitor has chosen in the filters */
  const filter = { q: "", brand: "All", type: "All", strap: "All", max: Infinity, sort: "featured", sale: false };

  /* ============================================================
     Hero banner, collections row and brand tiles
     ============================================================ */
  function inBrand(list, brand) { return list.filter(function (p) { return p.brand === brand; }); }
  function brandsOf(list) { return Array.from(new Set(list.map(function (p) { return p.brand; }))).sort(function (a, b) { return inBrand(list, b).length - inBrand(list, a).length; }); }
  function fromPrice(list) {
    const prices = list.map(Store.price).filter(function (n) { return n > 0; });
    return prices.length ? "from " + money(Math.min.apply(null, prices)) : "ask for price";
  }
  function count(n) { return n + (n === 1 ? " watch" : " watches"); }
  function capital(text) { return text.charAt(0).toUpperCase() + text.slice(1); }

  /* ============================================================
     The big banner at the top.
     - Pictures uploaded in the admin panel are shown full width, at their own shape.
     - With none uploaded, the shop makes its own slides from the watch photos:
       a big word, a short line, a SHOP NOW button, and the whole watch on the right.
       The backdrop colour is taken from the edge of the photo, so the photo melts into it.
     ============================================================ */
  let slideNow = 0, slideTimer = null;

  function uploadedSlides(names) {
    return names.map(function (name, i) {
      return '<div class="slide up' + (i ? "" : " on") + '" role="group" aria-roledescription="slide" aria-label="' + (i + 1) + " of " + names.length + '"' + (i ? " inert" : "") + ">" +
        '<a class="up-link" href="#shop" aria-label="See our watches"><img src="../assets/banners/' + encodeURIComponent(name) + '" alt=""' + (i ? ' loading="lazy"' : "") + "></a></div>";
    });
  }

  function madeSlides() {
    const list = Store.visible(), used = [];
    function pick(from) {
      const p = from.find(function (x) { return used.indexOf(x.id) === -1; }) || from[0];
      if (p) used.push(p.id);
      return p;
    }
    const go = ' <i class="fa-solid fa-arrow-right"></i>';
    const slides = [{ big: "Time", small: "Your time, <b>your story</b>", button: '<a href="#shop" class="sv-btn">Shop now' + go + "</a>", watch: pick(list) }];
    brandsOf(list).forEach(function (brand) {
      const mine = inBrand(list, brand);
      slides.push({ big: brand, small: "The <b>automatic</b> collection", button: '<button type="button" class="sv-btn" data-key="brand" data-value="' + esc(brand) + '">Shop ' + esc(brand) + go + "</button>", watch: pick(mine) });
    });
    const sale = list.filter(function (p) { return Store.oldPrice(p) && p.stock > 0; });
    if (sale.length) {
      const most = Math.max.apply(null, sale.map(function (p) { return Math.round((1 - Store.price(p) / Store.oldPrice(p)) * 100); }));
      slides.push({ big: "Sale", small: "Up to <b>" + most + "% off</b>", button: '<button type="button" class="sv-btn" data-sale>Shop the sale' + go + "</button>", watch: pick(sale) });
    }
    const ready = slides.filter(function (sl) { return sl.watch; });
    return ready.map(function (sl, i) {
      const p = sl.watch, old = Store.oldPrice(p);
      // Each letter of the big word is its own piece, so the letters can drop in one by one
      const letters = sl.big.split("").map(function (ch, n) { return '<span style="--l:' + n + '">' + esc(ch) + "</span>"; }).join("");
      return '<div class="slide made' + (i ? "" : " on") + '" role="group" aria-roledescription="slide" aria-label="' + (i + 1) + " of " + ready.length + '"' + (i ? " inert" : "") + ">" +
        // Gold light beams and a spotlight on the black stage
        '<span class="sv-beams"></span><span class="sv-spot"></span>' +
        '<div class="container sv-grid"><div class="sv-text">' +
          '<p class="sv-big" aria-label="' + esc(sl.big) + '">' + letters + '</p><p class="sv-small">' + sl.small + "</p>" + sl.button + "</div>" +
          '<button type="button" class="sv-photo" data-open="' + p.id + '" aria-label="See all photos of ' + esc(Store.fullName(p)) + '">' +
            // Glow and a turning ring of clock ticks behind the watch
            '<span class="sv-halo"></span><span class="sv-ring"></span>' +
            '<span class="sv-stage"><img src="' + Store.photo(p, 1) + '" alt="' + esc(Store.fullName(p)) + '"' + (i ? ' loading="lazy"' : "") + '><span class="sv-shine"></span></span>' +
            // Small floating card with the name and price
            '<span class="sv-chip"><small>' + esc(p.brand) + "</small><b>" + esc(p.name) + "</b><em>" + priceText(p) + (old ? " <del>" + money(old) + "</del>" : "") + "</em></span>" +
          "</button></div></div>";
    });
  }

  function renderSlides() {
    const uploaded = Store.state.settings.banners || [];
    const slides = uploaded.length ? uploadedSlides(uploaded) : madeSlides();
    $("hero").classList.toggle("uploaded", uploaded.length > 0);
    $("slides").innerHTML = slides.join("");
    $("slideDots").innerHTML = slides.map(function (sl, i) {
      return '<button type="button" class="slide-dot' + (i ? "" : " on") + '" data-slide="' + i + '" aria-label="Go to slide ' + (i + 1) + '"><i></i></button>';
    }).join("");
    $("slidePrev").parentElement.hidden = slides.length < 2;
    $("slideDots").hidden = slides.length < 2;
    slideNow = 0;
    restartSlideTimer();
  }

  /* Round "shop by" circles under the banner: sale first, then brands, watch types and straps */
  function renderCircles() {
    const list = Store.visible(), used = [];
    function values(key) { return Array.from(new Set(list.map(function (p) { return p[key]; }))).sort(); }
    const sale = list.filter(function (p) { return Store.oldPrice(p); });
    let html = "";
    if (sale.length) {
      const most = Math.max.apply(null, sale.map(function (p) { return Math.round((1 - Store.price(p) / Store.oldPrice(p)) * 100); }));
      html += '<button type="button" class="circle sale" data-sale style="--i:0"><span class="c-round"><small>Sale</small><b>' + most + "%</b><small>off</small></span><span class=\"c-name\">On sale</span></button>";
    }
    const groups = brandsOf(list).map(function (v) { return ["brand", v, v]; })
      .concat(values("type").map(function (v) { return ["type", v, v]; }))
      .concat(values("strap").map(function (v) { return ["strap", v, v + " strap"]; }));
    html += groups.map(function (g, i) {
      const matches = list.filter(function (p) { return p[g[0]] === g[1]; });
      const p = matches.find(function (x) { return used.indexOf(x.id) === -1; }) || matches[0];
      used.push(p.id);
      return '<button type="button" class="circle" data-key="' + g[0] + '" data-value="' + esc(g[1]) + '" style="--i:' + (i + 1) + '">' +
        '<span class="c-round"><img src="' + Store.photo(p, 1, true) + '" alt="" loading="lazy"></span><span class="c-name">' + esc(g[2]) + "</span></button>";
    }).join("");
    $("circles").innerHTML = html;
  }

  function goToSlide(n) {
    const slides = $("slides").children, dots = $("slideDots").children;
    if (!slides.length) return;
    slideNow = (n + slides.length) % slides.length;
    for (let i = 0; i < slides.length; i++) {
      slides[i].classList.toggle("on", i === slideNow);
      slides[i].inert = i !== slideNow;
      dots[i].classList.toggle("on", i === slideNow);
    }
    restartSlideTimer();
  }
  /* The banner moves on by itself every 6 seconds, but waits while the mouse is on it */
  function restartSlideTimer() {
    clearInterval(slideTimer);
    slideTimer = setInterval(function () {
      if (document.hidden || openPanel || $("hero").matches(":hover")) return;
      goToSlide(slideNow + 1);
    }, 6000);
  }
  function slideEvents() {
    const hero = $("hero");
    let startX = null;
    // The watch leans towards the mouse
    hero.addEventListener("mousemove", function (e) {
      const box = hero.getBoundingClientRect();
      hero.style.setProperty("--ry", (((e.clientX - box.left) / box.width) - 0.5) * 16);
      hero.style.setProperty("--rx", (((e.clientY - box.top) / box.height) - 0.5) * -12);
    });
    hero.addEventListener("mouseleave", function () { hero.style.setProperty("--ry", 0); hero.style.setProperty("--rx", 0); });
    $("slidePrev").addEventListener("click", function () { goToSlide(slideNow - 1); });
    $("slideNext").addEventListener("click", function () { goToSlide(slideNow + 1); });
    $("slideDots").addEventListener("click", function (e) {
      const dot = e.target.closest("[data-slide]");
      if (dot) goToSlide(Number(dot.dataset.slide));
    });
    hero.addEventListener("keydown", function (e) {
      if (e.key === "ArrowLeft") goToSlide(slideNow - 1);
      if (e.key === "ArrowRight") goToSlide(slideNow + 1);
    });
    // Swipe left or right on a phone
    hero.addEventListener("touchstart", function (e) { startX = e.touches[0].clientX; }, { passive: true });
    hero.addEventListener("touchend", function (e) {
      if (startX === null) return;
      const moved = e.changedTouches[0].clientX - startX;
      startX = null;
      if (Math.abs(moved) > 50) goToSlide(slideNow + (moved < 0 ? 1 : -1));
    }, { passive: true });
  }

  /* A row of cards you slide sideways: brands first, then watch types and straps */
  function renderCollections() {
    const list = Store.visible(), used = [];
    function values(key) { return Array.from(new Set(list.map(function (p) { return p[key]; }))).sort(); }
    const wanted = brandsOf(list).map(function (v) { return ["brand", v, "Brand"]; })
      .concat(values("type").map(function (v) { return ["type", v, "Watch type"]; }))
      .concat(values("strap").map(function (v) { return ["strap", v, "Strap"]; }));
    $("catGrid").innerHTML = wanted.map(function (w, i) {
      const matches = list.filter(function (p) { return p[w[0]] === w[1]; });
      const pick = matches.find(function (p) { return used.indexOf(p.id) === -1; }) || matches[0];
      used.push(pick.id);
      return '<button type="button" class="cat-card reveal" data-key="' + w[0] + '" data-value="' + esc(w[1]) + '" style="--d:' + Math.min(i, 4) * 0.1 + 's">' +
        '<img src="' + Store.photo(pick, 1, true) + '" alt="" loading="lazy">' +
        '<span class="cat-num">' + String(i + 1).padStart(2, "0") + "</span>" +
        '<div class="cat-label"><div><small>' + w[2] + " · " + count(matches.length) + "</small><h3>" + esc(w[1]) + (w[0] === "strap" ? " strap" : "") + "</h3></div>" +
        '<span class="cat-go"><i class="fa-solid fa-arrow-right"></i></span></div></button>';
    }).join("");
    $("catGrid").scrollLeft = 0;
    Home.watchReveals($("catGrid"));
    Home.updateRow();
  }

  /* Two big tiles side by side, one for each brand */
  function renderPromo() {
    const list = Store.visible();
    const brands = brandsOf(list).slice(0, 2);
    $("promoGrid").hidden = !brands.length;
    $("promoGrid").innerHTML = brands.map(function (brand, i) {
      const mine = inBrand(list, brand);
      const p = mine[mine.length - 1];
      return '<button type="button" class="promo-tile reveal" data-key="brand" data-value="' + esc(brand) + '" style="--d:' + i * 0.12 + 's">' +
        '<img src="' + Store.photo(p, Math.min(2, p.images)) + '" alt="" loading="lazy">' +
        '<span class="promo-text"><small>The collection · ' + count(mine.length) + "</small><strong>" + esc(brand) + "</strong>" +
        "<b>" + capital(fromPrice(mine)) + "</b>" +
        '<u>Shop ' + esc(brand) + ' <i class="fa-solid fa-arrow-right"></i></u></span></button>';
    }).join("");
    Home.watchReveals($("promoGrid"));
  }

  /* One watch, shown big */
  function renderSpotlight() {
    const list = Store.visible();
    const p = list.find(function (x) { return Store.oldPrice(x) && x.stock > 0; }) || list[0];
    $("spotlight").hidden = !p;
    if (!p) return;
    const old = Store.oldPrice(p);
    $("spot").innerHTML =
      '<button type="button" class="spot-art reveal" data-open="' + p.id + '" aria-label="See all photos of ' + esc(Store.fullName(p)) + '">' +
        '<span class="spot-tag">In the spotlight</span><img src="' + Store.photo(p, 1) + '" alt="' + esc(Store.fullName(p)) + '" loading="lazy"></button>' +
      '<div class="spot-text reveal" style="--d:.15s"><p class="eyebrow">' + esc(p.brand) + " · " + esc(p.type) + "</p>" +
        "<h2>" + esc(p.name) + "</h2><p class=\"lead\">" + esc(p.desc) + "</p>" +
        '<div class="spot-specs">' + (p.specs || []).slice(0, 4).map(function (s) { return "<div><span>" + esc(s[0]) + "</span><b>" + esc(s[1]) + "</b></div>"; }).join("") + "</div>" +
        '<p class="spot-price">' + priceText(p) + (old ? "<del>" + money(old) + "</del>" : "") + "</p>" +
        '<div class="hero-buttons"><button type="button" class="btn btn-gold" data-open="' + p.id + '">See all ' + p.images + ' photos <i class="fa-solid fa-arrow-right"></i></button>' +
        '<button type="button" class="btn btn-line" data-add="' + p.id + '"' + (canBuy(p) ? "" : " disabled") + ">Add to cart</button></div></div>";
    Home.watchReveals($("spot"));
  }

  /* ============================================================
     Filters
     ============================================================ */
  function priceText(p) { return Store.price(p) > 0 ? money(Store.price(p)) : "Ask for price"; }
  function canBuy(p) { return p.stock > 0 && Store.price(p) > 0; }

  function chips(boxId, key) {
    const values = ["All"].concat(Array.from(new Set(Store.visible().map(function (p) { return p[key]; }))).sort());
    if (values.indexOf(filter[key]) === -1) filter[key] = "All";
    $(boxId).innerHTML = values.map(function (v) {
      return '<button type="button" class="chip' + (filter[key] === v ? " on" : "") + '" data-key="' + key + '" data-value="' + esc(v) + '">' + esc(v) + "</button>";
    }).join("");
  }

  function setupPriceRange(reset) {
    const prices = Store.visible().map(Store.price).filter(function (n) { return n > 0; });
    const range = $("priceRange");
    const low = prices.length ? Math.min.apply(null, prices) : 0, high = prices.length ? Math.max.apply(null, prices) : 0;
    range.min = low; range.max = high;
    range.step = Math.max(1, Math.round((high - low) / 40)) || 1;
    if (reset || filter.max === Infinity) { range.value = high; filter.max = Infinity; }
    $("priceOut").textContent = money(filter.max === Infinity ? high : filter.max);
  }

  /* Tabs above the shop: All Watches, On Sale, and one for each brand */
  function renderTabs() {
    const list = Store.visible(), brands = brandsOf(list);
    if (filter.brand !== "All" && brands.indexOf(filter.brand) === -1) filter.brand = "All";
    const onSale = list.filter(function (p) { return Store.oldPrice(p); }).length;
    const tabs = [["all", "All Watches", list.length]];
    if (onSale) tabs.push(["sale", "On Sale", onSale]);
    brands.forEach(function (b) { tabs.push(["brand:" + b, b, inBrand(list, b).length]); });
    const active = filter.sale ? "sale" : filter.brand !== "All" ? "brand:" + filter.brand : "all";
    $("shopTabs").innerHTML = tabs.map(function (t) {
      const on = t[0] === active;
      return '<button type="button" role="tab" aria-selected="' + on + '" class="tab' + (on ? " on" : "") + '" data-tab="' + esc(t[0]) + '">' + esc(t[1]) + "<sup>" + t[2] + "</sup></button>";
    }).join("");
  }

  function renderFilters(resetPrice) {
    chips("typeChips", "type");
    chips("strapChips", "strap");
    setupPriceRange(resetPrice);
  }

  function filtered() {
    const q = filter.q.trim().toLowerCase();
    const list = Store.visible().filter(function (p) {
      if (filter.brand !== "All" && p.brand !== filter.brand) return false;
      if (filter.type !== "All" && p.type !== filter.type) return false;
      if (filter.strap !== "All" && p.strap !== filter.strap) return false;
      if (filter.sale && !Store.oldPrice(p)) return false;
      if (filter.max !== Infinity && Store.price(p) > filter.max) return false;
      if (q) {
        const text = [p.brand, p.name, p.type, p.strap, p.desc].concat((p.specs || []).map(function (s) { return s[1]; })).join(" ").toLowerCase();
        if (!q.split(/\s+/).every(function (word) { return text.indexOf(word) !== -1; })) return false;
      }
      return true;
    });
    if (filter.sort === "low") list.sort(function (a, b) { return Store.price(a) - Store.price(b); });
    if (filter.sort === "high") list.sort(function (a, b) { return Store.price(b) - Store.price(a); });
    if (filter.sort === "name") list.sort(function (a, b) { return Store.fullName(a).localeCompare(Store.fullName(b)); });
    return list;
  }

  function isFiltered() {
    return filter.q || filter.brand !== "All" || filter.type !== "All" || filter.strap !== "All" || filter.sale || filter.max !== Infinity;
  }

  function clearFilters() {
    filter.q = ""; filter.brand = filter.type = filter.strap = "All"; filter.max = Infinity; filter.sale = false;
    $("searchInput").value = "";
    renderFilters(true);
    renderGrid();
  }

  /* ============================================================
     Watch cards
     ============================================================ */
  function renderGrid() {
    renderTabs();
    const before = cardPlaces();
    drawGrid();
    shuffleCards(before);
  }

  /* Where each watch card is on the screen right now */
  function cardPlaces() {
    const places = {};
    document.querySelectorAll("#productGrid .product[data-id]").forEach(function (card) { places[card.dataset.id] = card.getBoundingClientRect(); });
    return places;
  }

  /* After the filter or sort changes, watches that stay glide from their old
     place to the new one, and new watches fade and grow in, instead of the grid jumping. */
  function shuffleCards(before) {
    if (!Object.keys(before).length || window.matchMedia("(prefers-reduced-motion: reduce)").matches || !document.body.animate) return;
    const easing = "cubic-bezier(.2, .8, .2, 1)";
    let fresh = 0;
    document.querySelectorAll("#productGrid .product[data-id]").forEach(function (card) {
      const old = before[card.dataset.id];
      card.classList.add("shuffled");                  // no "rise" entrance animation, this one is used instead
      if (old) {
        const now = card.getBoundingClientRect();
        const dx = old.left - now.left, dy = old.top - now.top;
        if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
        card.animate([{ translate: dx + "px " + dy + "px" }, { translate: "0 0" }], { duration: 600, easing: easing });
      } else {
        card.animate([{ opacity: 0, scale: 0.9 }, { opacity: 1, scale: 1 }], { duration: 450, delay: 120 + Math.min(fresh++, 8) * 40, easing: easing, fill: "backwards" });
      }
    });
  }

  function drawGrid() {
    const list = filtered(), wishes = Store.wishlist();
    $("resultCount").textContent = list.length + (list.length === 1 ? " watch" : " watches") + (filter.sale ? " on sale" : "") + " · prices in " + Store.region().currency;
    $("clearFilters").hidden = !isFiltered();
    if (!list.length) {
      $("productGrid").innerHTML = '<div class="empty"><i class="fa-regular fa-clock"></i>No watch matches these filters.<br>Try clearing the filters or message us on WhatsApp.</div>';
      return;
    }
    $("productGrid").innerHTML = list.map(function (p, i) {
      const name = esc(Store.fullName(p)), old = Store.oldPrice(p), on = wishes.indexOf(p.id) !== -1;
      const badge = p.stock < 1 ? '<span class="badge out">Sold out</span>'
        : old ? '<span class="badge">-' + Math.round((1 - Store.price(p) / old) * 100) + "%</span>"
        : p.badge ? '<span class="badge">' + esc(p.badge) + "</span>" : "";
      const orderText = "Hello Intime, I want to order: " + Store.fullName(p) + " (" + priceText(p) + ")";
      return (
        '<article class="product" data-id="' + p.id + '" style="--d:' + Math.min(i, 8) * 0.06 + 's">' + badge +
          '<button class="heart' + (on ? " on" : "") + '" type="button" data-wish="' + p.id + '" aria-label="Save ' + name + '"><i class="fa-' + (on ? "solid" : "regular") + ' fa-heart"></i></button>' +
          '<button class="product-img" type="button" data-open="' + p.id + '" aria-label="See all ' + p.images + " photos of " + name + '">' +
            '<img src="' + Store.photo(p, 1, true) + '" alt="' + name + '" loading="lazy">' +
            (p.images > 1 ? '<img src="' + Store.photo(p, 2, true) + '" alt="" loading="lazy">' : "") +
            '<span class="photo-count"><i class="fa-regular fa-images"></i>' + p.images + "</span>" +
            '<span class="quick">View ' + p.images + " photos</span>" +
          "</button>" +
          '<div class="product-info"><small>' + esc(p.brand) + " · " + esc(p.type) + "</small>" +
            '<h3 data-open="' + p.id + '">' + esc(p.name) + "</h3>" +
            '<p class="price">' + priceText(p) + (old ? "<del>" + money(old) + "</del>" : "") + "</p>" +
            '<div class="product-actions">' +
              '<button class="add-btn" type="button" data-add="' + p.id + '"' + (canBuy(p) ? "" : " disabled") + ">" + (p.stock < 1 ? "Sold out" : "Add to cart") + "</button>" +
              '<a class="wa-btn" href="' + esc(Store.whatsapp(orderText)) + '" target="_blank" rel="noopener" aria-label="Order ' + name + ' on WhatsApp"><i class="fa-brands fa-whatsapp"></i></a>' +
            "</div></div></article>"
      );
    }).join("");
    addTilt();
  }

  /* Cards lean slightly towards the mouse */
  function addTilt() {
    if (window.matchMedia("(hover: none)").matches) return;
    document.querySelectorAll(".product").forEach(function (card) {
      card.addEventListener("mousemove", function (e) {
        const box = card.getBoundingClientRect();
        const x = (e.clientX - box.left) / box.width - 0.5, y = (e.clientY - box.top) / box.height - 0.5;
        card.style.transform = "rotateY(" + x * 7 + "deg) rotateX(" + -y * 7 + "deg) translateY(-6px)";
      });
      card.addEventListener("mouseleave", function () { card.style.transform = ""; });
    });
  }

  /* ============================================================
     Pop-ups: only one is open at a time
     ============================================================ */
  let openPanel = null, lastFocus = null;

  function show(panel) {
    if (openPanel && openPanel !== panel) openPanel.classList.remove("show");
    else if (!openPanel) lastFocus = document.activeElement;
    openPanel = panel;
    panel.classList.add("show");
    $("overlay").classList.add("show");
    document.body.classList.add("lock");
    const first = panel.querySelector("[data-close]");
    if (first) first.focus({ preventScroll: true });
  }
  function closeAll() {
    if (!openPanel) return;
    openPanel.classList.remove("show");
    openPanel = null;
    closeLightbox();
    $("overlay").classList.remove("show");
    document.body.classList.remove("lock");
    if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
  }

  /* ============================================================
     Watch pop-up with the photo gallery
     ============================================================ */
  const view = { product: null, index: 1 };

  function openProduct(id) {
    const p = Store.byId(id);
    if (!p) return;
    view.product = p; view.index = 1;
    const old = Store.oldPrice(p), name = esc(Store.fullName(p));
    const stock = p.stock < 1 ? ["none", "Sold out — message us to ask when it is back"] : p.stock <= 2 ? ["low", "Only " + p.stock + " left"] : ["", "In stock"];
    let thumbs = "";
    for (let n = 1; n <= p.images; n++) {
      thumbs += '<button type="button" class="thumb' + (n === 1 ? " on" : "") + '" data-photo="' + n + '" aria-label="Photo ' + n + '"><img src="' + Store.photo(p, n, true) + '" alt=""></button>';
    }
    const orderText = "Hello Intime, I want to order: " + Store.fullName(p) + " (" + priceText(p) + ")";
    const ebay = Store.state.region === "UK" ? (p.ebayUrl || Store.state.settings.ebay) : "";
    $("productModalBody").innerHTML =
      '<div class="pm pm-anim"><div class="gallery">' +
        '<div class="thumbs">' + thumbs + "</div>" +
        '<div class="stage" id="stage" style="background-image:url(' + Store.photo(p, 1, true) + ')">' +
          '<img id="stageImg" src="' + Store.photo(p, 1) + '" alt="' + name + '">' +
          (p.images > 1 ? '<button type="button" class="g-arrow prev" data-step="-1" aria-label="Previous photo"><i class="fa-solid fa-chevron-left"></i></button><button type="button" class="g-arrow next" data-step="1" aria-label="Next photo"><i class="fa-solid fa-chevron-right"></i></button>' : "") +
          '<span class="g-count" id="stageCount">1 / ' + p.images + "</span>" +
          '<button type="button" class="g-full" id="stageFull" aria-label="Open photo full screen"><i class="fa-solid fa-expand"></i></button>' +
        "</div></div>" +
      '<div class="pm-info">' +
        '<p class="pm-brand" style="--d:.15s">' + esc(p.brand) + " · " + esc(p.type) + " · " + esc(p.strap) + " strap</p>" +
        '<h2 style="--d:.25s">' + esc(p.name) + "</h2>" +
        '<p class="pm-price" style="--d:.35s">' + priceText(p) + (old ? "<del>" + money(old) + "</del><em>SAVE " + Math.round((1 - Store.price(p) / old) * 100) + "%</em>" : "") + "</p>" +
        '<p class="pm-stock ' + stock[0] + '" style="--d:.4s">' + stock[1] + "</p>" +
        '<p class="pm-desc" style="--d:.5s">' + esc(p.desc) + "</p>" +
        '<div class="specs">' + (p.specs || []).map(function (s, i) { return '<div style="--d:' + (0.6 + i * 0.12).toFixed(2) + 's"><span>' + esc(s[0]) + "</span><b>" + esc(s[1]) + "</b></div>"; }).join("") + "</div>" +
        '<div class="pm-actions">' +
          '<button type="button" class="btn btn-gold" data-add="' + p.id + '"' + (canBuy(p) ? "" : " disabled") + '><i class="fa-solid fa-bag-shopping"></i> Add to cart</button>' +
          '<a class="btn btn-wa" href="' + esc(Store.whatsapp(orderText)) + '" target="_blank" rel="noopener"><i class="fa-brands fa-whatsapp"></i> WhatsApp</a>' +
          (ebay ? '<a class="btn btn-line wide" href="' + esc(ebay) + '" target="_blank" rel="noopener"><i class="fa-brands fa-ebay"></i> Buy on eBay</a>' : "") +
        "</div></div></div>";
    $("productModal").scrollTop = 0;
    show($("productModal"));
    // Get the next photos ready so they open instantly
    for (let n = 2; n <= p.images; n++) { new Image().src = Store.photo(p, n); }
  }

  function showPhoto(n) {
    const p = view.product;
    if (!p) return;
    view.index = ((n - 1 + p.images) % p.images) + 1;
    const stage = $("stage"), old = $("stageImg");
    stage.classList.remove("zoom");
    stage.style.backgroundImage = "url(" + Store.photo(p, view.index, true) + ")"; // small photo shows while the big one loads
    const img = old.cloneNode();
    img.src = Store.photo(p, view.index);
    old.replaceWith(img); // a fresh element plays the fade-in again
    $("stageCount").textContent = view.index + " / " + p.images;
    document.querySelectorAll("#productModalBody .thumb").forEach(function (t) {
      const on = Number(t.dataset.photo) === view.index;
      t.classList.toggle("on", on);
      if (on) t.scrollIntoView({ block: "nearest", inline: "nearest" });
    });
    if ($("lightbox").classList.contains("show")) $("lightboxImg").src = Store.photo(p, view.index);
  }

  function openLightbox() {
    $("lightboxImg").src = Store.photo(view.product, view.index);
    $("lightboxImg").alt = Store.fullName(view.product);
    const many = view.product.images > 1;
    $("lightboxPrev").hidden = $("lightboxNext").hidden = !many;
    $("lightbox").classList.add("show");
  }
  function closeLightbox() { $("lightbox").classList.remove("show"); }

  function galleryEvents() {
    const body = $("productModalBody");
    body.addEventListener("click", function (e) {
      const thumb = e.target.closest(".thumb");
      if (thumb) return showPhoto(Number(thumb.dataset.photo));
      const arrow = e.target.closest("[data-step]");
      if (arrow) return showPhoto(view.index + Number(arrow.dataset.step));
      if (e.target.closest("#stageFull")) return openLightbox();
      const stage = e.target.closest("#stage");
      if (stage) {
        // Phones open the photo full screen; computers zoom in where you click
        if (window.matchMedia("(hover: none)").matches) return openLightbox();
        stage.classList.toggle("zoom");
        moveZoom(e);
      }
    });
    function moveZoom(e) {
      const stage = $("stage");
      if (!stage || !stage.classList.contains("zoom")) return;
      const box = stage.getBoundingClientRect();
      stage.style.setProperty("--zx", ((e.clientX - box.left) / box.width) * 100 + "%");
      stage.style.setProperty("--zy", ((e.clientY - box.top) / box.height) * 100 + "%");
    }
    body.addEventListener("mousemove", moveZoom);

    // Swipe left / right on phones (in the pop-up and in the full-screen photo)
    [body, $("lightbox")].forEach(function (area) {
      let startX = null, startY = 0;
      area.addEventListener("touchstart", function (e) {
        const onPhoto = e.target.closest("#stage") || area.id === "lightbox";
        startX = onPhoto ? e.touches[0].clientX : null; startY = e.touches[0].clientY;
      }, { passive: true });
      area.addEventListener("touchend", function (e) {
        if (startX === null) return;
        const dx = e.changedTouches[0].clientX - startX, dy = e.changedTouches[0].clientY - startY;
        if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.5) showPhoto(view.index + (dx < 0 ? 1 : -1));
        startX = null;
      }, { passive: true });
    });

    $("lightboxClose").addEventListener("click", closeLightbox);
    $("lightboxPrev").addEventListener("click", function () { showPhoto(view.index - 1); });
    $("lightboxNext").addEventListener("click", function () { showPhoto(view.index + 1); });
    $("lightbox").addEventListener("click", function (e) { if (e.target === $("lightbox")) closeLightbox(); });
  }

  /* ============================================================
     Cart
     ============================================================ */
  function renderCart() {
    const lines = Store.cartLines(), count = Store.cartCount();
    document.querySelectorAll("[data-cart-count]").forEach(function (el) {
      if (el.textContent !== String(count)) { el.classList.add("bump"); setTimeout(function () { el.classList.remove("bump"); }, 300); }
      el.textContent = count;
    });
    if (!lines.length) {
      $("cartBody").innerHTML = '<div class="cart-empty"><i class="fa-solid fa-bag-shopping"></i>Your cart is empty.<br>Pick a watch you love.</div>';
      $("cartFoot").innerHTML = '<button type="button" class="btn btn-line" data-close>Keep shopping</button>';
      return;
    }
    $("cartBody").innerHTML = lines.map(function (l) {
      const p = l.product;
      return '<div class="cart-item"><img src="' + Store.photo(p, 1, true) + '" alt="">' +
        "<div><h4>" + esc(Store.fullName(p)) + "</h4><small>" + money(l.price) + " each</small><br>" +
          '<span class="qty"><button type="button" data-qty="' + p.id + '" data-change="-1" aria-label="One less">−</button><span>' + l.qty + '</span><button type="button" data-qty="' + p.id + '" data-change="1" aria-label="One more"' + (l.qty >= p.stock ? " disabled" : "") + ">+</button></span></div>" +
        '<button type="button" class="rm" data-remove="' + p.id + '" aria-label="Remove ' + esc(Store.fullName(p)) + '"><i class="fa-regular fa-trash-can"></i></button>' +
        '<span class="cart-line">' + money(l.total) + "</span></div>";
    }).join("");
    const delivery = Store.delivery();
    $("cartFoot").innerHTML =
      '<div class="sum"><span>Subtotal</span><span>' + money(Store.cartSubtotal()) + "</span></div>" +
      '<div class="sum"><span>Delivery (' + Store.region().name + ")</span><span>" + (delivery ? money(delivery) : "Free") + "</span></div>" +
      '<div class="sum total"><span>Total</span><span>' + money(Store.cartSubtotal() + delivery) + "</span></div>" +
      '<button type="button" class="btn btn-gold" id="goCheckout">Checkout <i class="fa-solid fa-arrow-right"></i></button>';
  }

  function add(id, button) {
    if (button && (button.classList.contains("busy") || button.classList.contains("added"))) return;   // still showing the last click
    const p = Store.byId(id);
    if (!Store.addToCart(id)) { toast(p && p.stock > 0 ? "That is all we have in stock" : "Sorry, this watch is sold out", "fa-circle-info"); return; }
    toast(Store.fullName(p) + " added to cart", "fa-bag-shopping");
    if (button) { buttonDone(button); flyToCart(button); }
  }

  /* The button shows a small spinner, then a gold tick with "Added", then goes back to normal */
  function buttonDone(button) {
    const before = button.innerHTML;
    button.style.minWidth = button.offsetWidth + "px";          // keep the same width while the text changes
    button.classList.add("busy");
    button.innerHTML = '<span class="btn-spin" aria-hidden="true"></span><span class="sr-only">Adding</span>';
    setTimeout(function () {
      button.classList.remove("busy"); button.classList.add("added");
      button.innerHTML = '<svg class="btn-tick" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg> Added';
    }, 420);
    setTimeout(function () {
      button.classList.remove("added"); button.innerHTML = before; button.style.minWidth = "";
    }, 1900);
  }

  /* A small copy of the watch picture flies into the cart icon */
  function flyToCart(button) {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || !document.body.animate) return;
    const holder = button.closest(".product, .modal, .spotlight, .spot");
    const img = holder && (holder.querySelector(".stage img") || holder.querySelector("img"));
    // The cart button that can be seen right now (header on computers, bottom bar on phones)
    const target = Array.from(document.querySelectorAll("[data-open-cart]")).find(function (el) { return el.offsetParent !== null && el.getBoundingClientRect().width > 0; });
    if (!img || !target) return;
    const from = img.getBoundingClientRect(), to = target.getBoundingClientRect();
    if (!from.width) return;
    const size = Math.min(from.width, from.height, 160);
    const flyer = document.createElement("img");
    flyer.src = img.currentSrc || img.src; flyer.alt = ""; flyer.className = "cart-flyer";
    flyer.style.width = flyer.style.height = size + "px";
    flyer.style.left = from.left + from.width / 2 - size / 2 + "px";
    flyer.style.top = from.top + from.height / 2 - size / 2 + "px";
    document.body.appendChild(flyer);
    const dx = to.left + to.width / 2 - (from.left + from.width / 2);
    const dy = to.top + to.height / 2 - (from.top + from.height / 2);
    // Goes up a little first, then curves down into the cart, getting smaller and turning slightly
    const lift = Math.min(120, Math.abs(dy) * 0.35 + 40);
    flyer.animate([
      { transform: "translate(0, 0) scale(1) rotate(0deg)", opacity: 1 },
      { transform: "translate(" + dx * 0.45 + "px, " + (Math.min(0, dy) * 0.45 - lift) + "px) scale(.6) rotate(-8deg)", opacity: 1, offset: 0.45 },
      { transform: "translate(" + dx + "px, " + dy + "px) scale(.12) rotate(12deg)", opacity: 0.4 }
    ], { duration: 850, easing: "cubic-bezier(.45, 0, .25, 1)" }).onfinish = function () {
      flyer.remove();
      target.classList.remove("cart-land"); void target.offsetWidth; target.classList.add("cart-land");
      setTimeout(function () { target.classList.remove("cart-land"); }, 600);
    };
  }

  /* ============================================================
     Checkout
     ============================================================ */
  function orderMessage(order) {
    return "Hello Intime, I placed an order" + (order.ref ? " " + order.ref : "") + ":\n" +
      order.items.map(function (i) { return "• " + i.qty + " × " + i.name + " — " + money(i.price * i.qty); }).join("\n") +
      "\nTotal: " + money(order.total) + "\nName: " + order.name;
  }

  function openCheckout() {
    const lines = Store.cartLines();
    if (!lines.length) return;
    const r = Store.region(), uk = Store.state.region === "UK", delivery = Store.delivery();
    const saved = (function () { try { return JSON.parse(sessionStorage.getItem("intime-details")) || {}; } catch (e) { return {}; } })();
    const val = function (k) { return esc(saved[k] || ""); };
    $("checkoutBody").innerHTML =
      '<div class="co"><form class="co-form" id="checkoutForm" novalidate>' +
        '<p class="eyebrow">Checkout · ' + r.name + "</p><h2>Your details</h2>" +
        '<div class="f-row"><label class="f"><span>Full name</span><input name="name" autocomplete="name" required maxlength="80" value="' + val("name") + '"></label>' +
        '<label class="f"><span>Phone / WhatsApp</span><input name="phone" type="tel" autocomplete="tel" required maxlength="30" placeholder="' + (uk ? "07xxx xxxxxx" : "03xx xxxxxxx") + '" value="' + val("phone") + '"></label></div>' +
        '<label class="f"><span>Email (optional)</span><input name="email" type="email" autocomplete="email" maxlength="120" value="' + val("email") + '"></label>' +
        '<label class="f"><span>Delivery address</span><input name="address" autocomplete="street-address" required maxlength="300" value="' + val("address") + '"></label>' +
        '<div class="f-row"><label class="f"><span>City</span><input name="city" autocomplete="address-level2" required maxlength="60" value="' + val("city") + '"></label>' +
        '<label class="f"><span>Postcode' + (uk ? "" : " (optional)") + '</span><input name="postcode" autocomplete="postal-code" maxlength="12"' + (uk ? " required" : "") + ' value="' + val("postcode") + '"></label></div>' +
        '<div class="f"><span>How do you want to pay?</span><div class="pay-opts">' +
          r.payments.map(function (key, i) {
            return '<div class="pay-opt"><input type="radio" name="payment" id="pay-' + key + '" value="' + key + '"' + (i === 0 ? " checked" : "") + '><label for="pay-' + key + '"><i class="' + PAY_NAMES[key][0] + '"></i>' + PAY_NAMES[key][1] + "</label></div>";
          }).join("") + "</div></div>" +
        '<label class="f"><span>Note for us (optional)</span><textarea name="note" maxlength="500" rows="2"></textarea></label>' +
        '<p class="co-error" id="checkoutError" role="alert"></p>' +
        '<button type="submit" class="btn btn-gold" style="justify-content:center;cursor:pointer" id="placeBtn">Place order · ' + money(Store.cartSubtotal() + delivery) + "</button>" +
        '<p class="co-note"><i class="fa-solid fa-lock"></i> No card details are taken on this site. You pay by the method you choose, after we confirm your order.</p>' +
      "</form>" +
      '<aside class="co-side"><h3>Order summary</h3>' +
        lines.map(function (l) { return '<div class="co-item"><span>' + l.qty + " × " + esc(Store.fullName(l.product)) + "</span><span>" + money(l.total) + "</span></div>"; }).join("") +
        '<div class="sum" style="margin-top:10px"><span>Subtotal</span><span>' + money(Store.cartSubtotal()) + "</span></div>" +
        '<div class="sum"><span>Delivery</span><span>' + (delivery ? money(delivery) : "Free") + "</span></div>" +
        '<div class="sum total"><span>Total</span><span>' + money(Store.cartSubtotal() + delivery) + "</span></div>" +
      "</aside></div>";
    $("checkoutModal").scrollTop = 0;
    show($("checkoutModal"));
    $("checkoutForm").addEventListener("submit", submitOrder);
  }

  async function submitOrder(e) {
    e.preventDefault();
    const form = e.target, error = $("checkoutError"), btn = $("placeBtn");
    const get = function (name) { return form.elements[name].value.trim(); };
    const customer = { name: get("name"), phone: get("phone"), email: get("email"), address: get("address"), city: get("city"), postcode: get("postcode") };
    const uk = Store.state.region === "UK";
    let problem = "";
    if (customer.name.length < 2) problem = "Please enter your name.";
    else if (customer.phone.replace(/\D/g, "").length < 9) problem = "Please enter a phone number we can reach you on.";
    else if (customer.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customer.email)) problem = "That email address does not look right.";
    else if (customer.address.length < 5 || !customer.city) problem = "Please enter your delivery address and city.";
    else if (uk && !customer.postcode) problem = "Please enter your postcode.";
    error.textContent = problem;
    if (problem) return;
    try { sessionStorage.setItem("intime-details", JSON.stringify(customer)); } catch (err) {}

    const lines = Store.cartLines();
    const order = {
      region: Store.state.region, payment: form.elements.payment.value, customer: customer, note: get("note"),
      items: lines.map(function (l) { return { id: l.product.id, qty: l.qty }; }),
    };
    // What we show afterwards if there is no server to answer
    let result = {
      ref: "", payment: order.payment, total: Store.cartSubtotal() + Store.delivery(),
      items: lines.map(function (l) { return { name: Store.fullName(l.product), price: l.price, qty: l.qty }; }),
    };
    btn.disabled = true; btn.textContent = "Sending your order…";
    if (Store.state.live) {
      try { result = await Store.placeOrder(order); }
      catch (err) { error.textContent = err.message; btn.disabled = false; btn.textContent = "Try again"; return; }
    }
    result.name = customer.name;
    Store.clearCart();
    showDone(result);
  }

  function showDone(order) {
    const s = Store.state.settings, saved = Boolean(order.ref), wa = Store.whatsapp(orderMessage(order));
    let how = "", extra = "";
    if (order.payment === "paypal") {
      how = "Pay " + money(order.total) + " with PayPal" + (saved ? " and write " + order.ref + " in the note." : ".") + (s.paypal ? "" : " We will send you the PayPal link on WhatsApp.");
      if (s.paypal) extra = '<a class="btn btn-gold" href="' + esc(s.paypal) + '" target="_blank" rel="noopener"><i class="fa-brands fa-paypal"></i> Pay with PayPal</a>';
    } else if (order.payment === "bank") {
      const bank = Store.bank();
      how = "Send " + money(order.total) + " by bank transfer" + (saved ? " with " + order.ref + " as the reference." : ".") + (bank ? "" : " We will send you the account details on WhatsApp.");
      if (bank) how += "</p><pre>" + esc(bank) + "</pre><p>";
    } else if (order.payment === "ebay") {
      how = "We will send you the eBay listing so you can pay there with eBay buyer protection.";
      if (s.ebay) extra = '<a class="btn btn-gold" href="' + esc(s.ebay) + '" target="_blank" rel="noopener"><i class="fa-brands fa-ebay"></i> Open our eBay shop</a>';
    } else if (order.payment === "cod") {
      how = "You pay " + money(order.total) + " in cash when the watch arrives. We will call you to confirm before we send it.";
    } else {
      how = "Send us the WhatsApp message below and we will arrange payment and delivery with you.";
    }
    $("checkoutBody").innerHTML =
      '<div class="done"><div class="tick"><i class="fa-solid fa-check"></i></div>' +
        "<h2>" + (saved ? "Thank you, " + esc(order.name.split(" ")[0]) + "!" : "Almost done") + "</h2>" +
        (saved ? '<p>Your order number is</p><div class="ref">' + esc(order.ref) + "</div>"
               : "<p>Tap the green button to send your order to us on WhatsApp — that is how we receive it.</p>") +
        "<p>" + how + "</p>" +
        '<div class="done-actions">' + extra +
          '<a class="btn ' + (saved && extra ? "btn-wa" : "btn-gold") + '" href="' + esc(wa) + '" target="_blank" rel="noopener"><i class="fa-brands fa-whatsapp"></i> ' + (saved ? "Message us about this order" : "Send order on WhatsApp") + "</a>" +
          '<button type="button" class="btn btn-line" data-close>Keep shopping</button></div></div>';
    $("checkoutModal").scrollTop = 0;
  }

  /* ============================================================
     Clicks, typing and keys
     ============================================================ */
  function goToShop() { $("shop").scrollIntoView({ behavior: "smooth" }); }
  function showSale() { clearFilters(); filter.sale = true; renderGrid(); goToShop(); }

  function events() {
    document.addEventListener("click", function (e) {
      const t = e.target;
      const open = t.closest("[data-open]");
      if (open) { e.preventDefault(); return openProduct(open.dataset.open); }
      const addBtn = t.closest("[data-add]");
      if (addBtn) return add(addBtn.dataset.add, addBtn);
      const wish = t.closest("[data-wish]");
      if (wish) {
        const on = Store.toggleWish(wish.dataset.wish);
        wish.classList.toggle("on", on);
        wish.innerHTML = '<i class="fa-' + (on ? "solid" : "regular") + ' fa-heart"></i>';
        toast(on ? "Saved to your wishlist" : "Removed from wishlist", "fa-heart");
        return;
      }
      if (t.closest("[data-open-cart]")) { e.preventDefault(); return show($("cartDrawer")); }
      if (t.closest("[data-close]") || t === $("overlay")) return closeAll();
      const qty = t.closest("[data-qty]");
      if (qty) { const line = Store.state.cart.find(function (l) { return l.id === qty.dataset.qty; }); return Store.setQty(qty.dataset.qty, line.qty + Number(qty.dataset.change)); }
      const rm = t.closest("[data-remove]");
      if (rm) return Store.removeFromCart(rm.dataset.remove);
      if (t.closest("#goCheckout")) return openCheckout();
      const chip = t.closest(".chip");
      if (chip) { filter[chip.dataset.key] = chip.dataset.value; renderFilters(); return renderGrid(); }
      const tab = t.closest("[data-tab]");
      if (tab) {
        const v = tab.dataset.tab;
        filter.sale = v === "sale";
        filter.brand = v.indexOf("brand:") === 0 ? v.slice(6) : "All";
        return renderGrid();
      }
      // Banner buttons, collection cards and brand tiles all show one group of watches in the shop
      const pick = t.closest("[data-key][data-value]");
      if (pick) { clearFilters(); filter[pick.dataset.key] = pick.dataset.value; renderFilters(); renderGrid(); return goToShop(); }
      if (t.closest("[data-sale]")) return showSale();
    });

    $("searchInput").addEventListener("input", function (e) { filter.q = e.target.value; renderGrid(); });
    $("sortSelect").addEventListener("change", function (e) { filter.sort = e.target.value; renderGrid(); });
    $("priceRange").addEventListener("input", function (e) {
      const v = Number(e.target.value);
      filter.max = v >= Number(e.target.max) ? Infinity : v;
      $("priceOut").textContent = money(v);
      renderGrid();
    });
    $("clearFilters").addEventListener("click", clearFilters);
    $("filterToggle").addEventListener("click", function () { $("filters").classList.toggle("open"); });
    $("saleBtn").addEventListener("click", showSale);
    slideEvents();

    document.addEventListener("keydown", function (e) {
      const light = $("lightbox").classList.contains("show");
      if (e.key === "Escape") return light ? closeLightbox() : closeAll();
      if (openPanel === $("productModal") && view.product && view.product.images > 1) {
        if (e.key === "ArrowRight") showPhoto(view.index + 1);
        if (e.key === "ArrowLeft") showPhoto(view.index - 1);
      }
    });
    galleryEvents();
  }

  /* ============================================================
     Start
     ============================================================ */
  function renderAll(resetPrice) {
    renderSlides();
    renderCircles();
    renderCollections();
    renderPromo();
    renderFilters(resetPrice);
    renderGrid();
    renderSpotlight();
    renderCart();
  }

  /* Watch pictures tilt a little toward the mouse (only with a mouse, and not for reduced motion) */
  function tiltEvents() {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || !window.matchMedia("(hover: hover)").matches) return;
    const grid = $("productGrid");
    function setTilt(card, tx, ty) {
      card.style.setProperty("--tx", tx.toFixed(2) + "deg");
      card.style.setProperty("--ty", ty.toFixed(2) + "deg");
    }
    grid.addEventListener("mousemove", function (e) {
      const card = e.target.closest(".product");
      if (!card) return;
      const r = card.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5;
      const y = (e.clientY - r.top) / r.height - 0.5;
      setTilt(card, x * 14, -y * 14);
    });
    grid.addEventListener("mouseout", function (e) {
      const card = e.target.closest(".product");
      if (card && !card.contains(e.relatedTarget)) setTilt(card, 0, 0);
    });
  }

  function init() {
    events();
    tiltEvents();
    renderAll(true);
    Store.on(function (what) {
      if (what === "region") { filter.max = Infinity; renderAll(true); }
      if (what === "cart") renderCart();
    });
  }

  return { init: init };
})();

/* Load the watches, then switch everything on */
Store.load().then(function () {
  Home.ready();
  Shop.init();
}).catch(function (err) {
  console.error(err);
  Home.hideLoader();
  document.getElementById("productGrid").innerHTML = '<div class="empty"><i class="fa-solid fa-triangle-exclamation"></i>The watches could not be loaded. Please start the shop with <b>python server.py</b> and refresh.</div>';
});
