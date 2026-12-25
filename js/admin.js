/* ============================================================
   ADMIN PANEL — log in, see and manage orders, change watches
   and prices (UK and Pakistan are separate), and change the
   contact / payment details shown on the website.
   ============================================================ */
(function () {
  const $ = function (id) { return document.getElementById(id); };
  const STATUS_CLASS = { "New": "s-new", "Awaiting payment": "s-awaiting", "Paid": "s-paid", "Shipped": "s-shipped", "Delivered": "s-delivered", "Cancelled": "s-cancelled" };
  const PAY = { paypal: "PayPal", bank: "Bank transfer", ebay: "eBay", cod: "Cash on delivery", whatsapp: "WhatsApp" };
  const SYMBOL = { GBP: "£", PKR: "Rs " };

  const data = { orders: [], statuses: [], products: [], settings: {} };
  const view = { status: "All", q: "", region: "", knownIds: null, fresh: [] };
  let timer = null;

  function esc(text) {
    return String(text == null ? "" : text).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function money(amount, currency) { return SYMBOL[currency] + Number(amount || 0).toLocaleString("en-GB", { maximumFractionDigits: 2 }); }
  function when(seconds) {
    return new Date(seconds * 1000).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  }
  function statusTag(s) { return '<span class="status ' + STATUS_CLASS[s] + '">' + esc(s) + "</span>"; }

  function toast(message, icon) {
    const el = document.createElement("div");
    el.className = "toast";
    el.innerHTML = '<i class="fa-solid ' + (icon || "fa-check") + '"></i><span></span>';
    el.querySelector("span").textContent = message;
    $("toasts").appendChild(el);
    setTimeout(function () { el.classList.add("out"); }, 2400);
    setTimeout(function () { el.remove(); }, 2900);
  }

  /* ---------- Talking to the server ---------- */
  async function api(path, method, body) {
    const options = { method: method || "GET", headers: { "X-Intime": "admin" }, credentials: "same-origin" };
    if (body) { options.headers["Content-Type"] = "application/json"; options.body = JSON.stringify(body); }
    let res;
    try { res = await fetch(path, options); }
    catch (e) { throw new Error("Cannot reach the server. Is it running? (python server.py)"); }
    const json = await res.json().catch(function () { return {}; });
    if (res.status === 401 && path !== "/api/admin/login") { showGate(false); throw new Error("Please log in again."); }
    if (!res.ok) throw new Error(json.error || "Something went wrong.");
    return json;
  }

  /* ============================================================
     Log in / first-time set up
     ============================================================ */
  let setupMode = false;

  function showGate(setup) {
    setupMode = setup;
    clearInterval(timer);
    $("admin").hidden = true;
    $("gate").hidden = false;
    $("gateTitle").textContent = setup ? "Create admin password" : "Log in";
    $("gateSub").textContent = setup ? "This is the first time the admin panel is opened. Choose a password — you will use it every time you log in." : "";
    $("gateLabel").textContent = setup ? "New password (at least 8 characters)" : "Password";
    $("gatePassword").autocomplete = setup ? "new-password" : "current-password";
    $("gateConfirmWrap").hidden = !setup;
    $("gateBtn").innerHTML = (setup ? "Create password" : "Log in") + ' <i class="fa-solid fa-arrow-right"></i>';
    $("gatePassword").value = $("gateConfirm").value = "";
    $("gatePassword").focus();
  }

  $("gateForm").addEventListener("submit", async function (e) {
    e.preventDefault();
    const password = $("gatePassword").value;
    $("gateError").textContent = "";
    if (setupMode && password.length < 8) { $("gateError").textContent = "Use at least 8 characters."; return; }
    if (setupMode && password !== $("gateConfirm").value) { $("gateError").textContent = "The two passwords do not match."; return; }
    try {
      await api(setupMode ? "/api/admin/setup" : "/api/admin/login", "POST", { password: password });
      await enter();
    } catch (err) { $("gateError").textContent = err.message; }
  });

  $("logoutBtn").addEventListener("click", async function () {
    try { await api("/api/admin/logout", "POST"); } catch (e) {}
    showGate(false);
  });

  async function enter() {
    $("gate").hidden = true;
    $("admin").hidden = false;
    await loadAll();
    clearInterval(timer);
    timer = setInterval(function () { loadOrders(true).catch(function () {}); }, 20000);
  }

  /* ============================================================
     Loading
     ============================================================ */
  async function loadStore() {
    const store = await api("/api/store");
    data.products = store.products;
    data.settings = store.settings;
  }

  async function loadOrders(quiet) {
    const res = await api("/api/admin/orders");
    data.orders = res.orders;
    data.statuses = res.statuses;
    const ids = res.orders.map(function (o) { return o.id; });
    if (view.knownIds) {
      view.fresh = ids.filter(function (id) { return view.knownIds.indexOf(id) === -1; });
      if (view.fresh.length && quiet) toast(view.fresh.length === 1 ? "New order received" : view.fresh.length + " new orders received", "fa-bell");
    }
    view.knownIds = ids;
    if (quiet) await loadStore();   // stock changes when orders come in
    renderDashboard();
    renderOrders();
    if (quiet) renderProducts();
  }

  async function loadAll() {
    await loadStore();
    await loadOrders(false);
    renderProducts();
    fillSettings();
    renderBanners();
  }

  /* ============================================================
     Dashboard
     ============================================================ */
  function renderDashboard() {
    const orders = data.orders;
    const live = orders.filter(function (o) { return o.status !== "Cancelled"; });
    const sum = function (currency) { return live.filter(function (o) { return o.currency === currency; }).reduce(function (n, o) { return n + o.total; }, 0); };
    const count = function (s) { return orders.filter(function (o) { return o.status === s; }).length; };
    const fresh = count("New"), waiting = count("Awaiting payment"), toShip = count("Paid");

    $("newPill").hidden = !(fresh + waiting);
    $("newPill").textContent = fresh + waiting;

    const cards = [
      ["fa-bell", "Need your attention", fresh + waiting, fresh + " new · " + waiting + " waiting for payment", fresh + waiting > 0],
      ["fa-box", "Paid — ready to send", toShip, "Mark as Shipped when sent"],
      ["fa-receipt", "All orders", orders.length, count("Delivered") + " delivered · " + count("Cancelled") + " cancelled"],
      ["fa-sterling-sign", "UK sales", money(sum("GBP"), "GBP"), live.filter(function (o) { return o.region === "UK"; }).length + " orders"],
      ["fa-rupee-sign", "Pakistan sales", money(sum("PKR"), "PKR"), live.filter(function (o) { return o.region === "PK"; }).length + " orders"],
    ];
    $("statCards").innerHTML = cards.map(function (c, i) {
      return '<div class="card' + (c[4] ? " alert" : "") + '" style="--d:' + i * 0.06 + 's"><i class="fa-solid ' + c[0] + '"></i><span>' + c[1] + "</span><strong>" + c[2] + "</strong><small>" + c[3] + "</small></div>";
    }).join("");

    /* Orders per day, last 7 days */
    const days = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - i);
      const start = d.getTime() / 1000;
      days.push({ label: d.toLocaleDateString("en-GB", { weekday: "short" }), n: orders.filter(function (o) { return o.created >= start && o.created < start + 86400; }).length });
    }
    const top = Math.max.apply(null, days.map(function (d) { return d.n; })) || 1;
    $("bars").innerHTML = days.map(function (d, i) {
      return '<div class="bar"><div class="bar-col"><b>' + (d.n || "") + '</b><i style="height:' + (d.n / top) * 100 + "%;animation-delay:" + i * 0.07 + 's"></i></div>' + d.label + "</div>";
    }).join("");

    const low = data.products.filter(function (p) { return p.stock <= 1; });
    $("lowStock").innerHTML = low.length ? low.map(function (p) {
      return '<div class="low-item"><img src="../assets/watches/' + p.id + '-1-thumb.jpg" alt=""><span>' + esc(p.brand + " " + p.name) + '</span><span class="tag ' + (p.stock ? "" : "bad") + '">' + (p.stock ? p.stock + " left" : "Sold out") + "</span></div>";
    }).join("") : '<p class="muted">All watches have 2 or more in stock.</p>';

    $("latestTable").innerHTML = orderRows(orders.slice(0, 5));
  }

  /* ============================================================
     Orders
     ============================================================ */
  function orderRows(list) {
    const head = "<thead><tr><th>Order</th><th>Customer</th><th class=\"hide-s\">Watches</th><th class=\"hide-s\">Payment</th><th class=\"num\">Total</th><th>Status</th></tr></thead>";
    if (!list.length) return head + '<tbody><tr><td class="none" colspan="6">No orders here yet. When a customer places an order on the website, it appears here.</td></tr></tbody>';
    return head + "<tbody>" + list.map(function (o) {
      const items = o.items.map(function (i) { return i.qty + " × " + i.name; }).join(", ");
      return '<tr data-order="' + o.id + '"' + (view.fresh.indexOf(o.id) !== -1 ? ' class="fresh"' : "") + ">" +
        '<td><span class="ref">' + esc(o.ref) + '</span> <span class="flag">' + o.region + "</span><small>" + when(o.created) + "</small></td>" +
        "<td>" + esc(o.customer.name) + "<small>" + esc(o.customer.city) + "</small></td>" +
        '<td class="hide-s">' + esc(items) + "</td>" +
        '<td class="hide-s">' + PAY[o.payment] + "</td>" +
        '<td class="num">' + money(o.total, o.currency) + "</td>" +
        "<td>" + statusTag(o.status) + "</td></tr>";
    }).join("") + "</tbody>";
  }

  function renderOrders() {
    const q = view.q.trim().toLowerCase();
    const inRegion = data.orders.filter(function (o) { return !view.region || o.region === view.region; });
    $("statusChips").innerHTML = ["All"].concat(data.statuses).map(function (s) {
      const n = s === "All" ? inRegion.length : inRegion.filter(function (o) { return o.status === s; }).length;
      return '<button type="button" class="chip' + (view.status === s ? " on" : "") + '" data-status="' + esc(s) + '">' + esc(s) + "<b>" + n + "</b></button>";
    }).join("");
    const list = inRegion.filter(function (o) {
      if (view.status !== "All" && o.status !== view.status) return false;
      if (!q) return true;
      const text = [o.ref, o.customer.name, o.customer.phone, o.customer.email, o.customer.city, o.customer.postcode].concat(o.items.map(function (i) { return i.name; })).join(" ").toLowerCase();
      return text.indexOf(q) !== -1;
    });
    $("orderTable").innerHTML = orderRows(list);
  }

  function openOrder(id) {
    const o = data.orders.find(function (x) { return x.id === id; });
    if (!o) return;
    const c = o.customer, digits = c.phone.replace(/\D/g, "");
    // Phone number in international form for the WhatsApp link
    const intl = digits.indexOf("0") === 0 ? (o.region === "UK" ? "44" : "92") + digits.slice(1) : digits;
    const hello = "Hello " + c.name.split(" ")[0] + ", this is Intime about your order " + o.ref + ".";
    $("sheetTitle").textContent = "Order " + o.ref;
    $("sheetBody").innerHTML =
      "<div>" + statusTag(o.status) + ' <span class="flag">' + (o.region === "UK" ? "United Kingdom" : "Pakistan") + '</span> <span class="muted">· ' + when(o.created) + "</span></div>" +
      "<h4>Change status</h4>" +
      '<div class="steps">' + data.statuses.map(function (s) { return '<button type="button" data-set-status="' + esc(s) + '"' + (s === o.status ? ' class="on"' : "") + ">" + esc(s) + "</button>"; }).join("") + "</div>" +
      "<h4>Customer</h4>" +
      '<dl class="kv"><dt>Name</dt><dd>' + esc(c.name) + "</dd>" +
        '<dt>Phone</dt><dd><a href="tel:' + esc(c.phone.replace(/[^\d+]/g, "")) + '">' + esc(c.phone) + "</a></dd>" +
        (c.email ? '<dt>Email</dt><dd><a href="mailto:' + esc(c.email) + '">' + esc(c.email) + "</a></dd>" : "") +
        "<dt>Address</dt><dd>" + esc(c.address) + "<br>" + esc(c.city) + (c.postcode ? ", " + esc(c.postcode) : "") + "</dd>" +
        "<dt>Payment</dt><dd>" + PAY[o.payment] + "</dd></dl>" +
      (o.note ? "<h4>Customer's note</h4><div class=\"note-box\">" + esc(o.note) + "</div>" : "") +
      "<h4>Watches</h4><div>" +
        o.items.map(function (i) { return '<div class="o-item"><span>' + i.qty + " × " + esc(i.name) + "</span><span>" + money(i.price * i.qty, o.currency) + "</span></div>"; }).join("") +
        '<div class="o-item"><span>Delivery</span><span>' + (o.delivery ? money(o.delivery, o.currency) : "Free") + "</span></div></div>" +
      '<div class="o-total"><span>Total</span><span>' + money(o.total, o.currency) + "</span></div>" +
      '<label class="f"><span>Your private note (customers never see this)</span><textarea id="adminNote" rows="3" maxlength="1000">' + esc(o.admin_note) + "</textarea></label>" +
      '<div class="sheet-actions">' +
        '<button type="button" class="btn btn-gold" id="saveNote">Save note</button>' +
        '<a class="btn btn-wa" href="https://wa.me/' + esc(intl) + "?text=" + encodeURIComponent(hello) + '" target="_blank" rel="noopener"><i class="fa-brands fa-whatsapp"></i> WhatsApp</a>' +
        '<button type="button" class="btn btn-danger" id="deleteOrder"><i class="fa-regular fa-trash-can"></i> Delete order</button>' +
      "</div>";
    $("sheetBody").dataset.order = id;
    openSheet();
  }

  async function updateOrder(id, changes, message) {
    try {
      const res = await api("/api/admin/orders/" + id, "PUT", changes);
      data.orders = data.orders.map(function (o) { return o.id === id ? res.order : o; });
      await loadStore();
      renderDashboard(); renderOrders(); renderProducts();
      openOrder(id);
      toast(message);
    } catch (err) { toast(err.message, "fa-triangle-exclamation"); }
  }

  /* ============================================================
     Watches
     ============================================================ */
  function renderProducts() {
    $("productCards").innerHTML = data.products.map(function (p, i) {
      return '<button type="button" class="p-card" data-product="' + p.id + '" style="--d:' + i * 0.04 + 's">' +
        '<img src="../assets/watches/' + p.id + '-1-thumb.jpg" alt="">' +
        "<div><small>" + esc(p.brand) + " · " + esc(p.type) + "</small><h4>" + esc(p.name) + "</h4>" +
        "<p>" + (p.priceGBP ? money(p.priceGBP, "GBP") : "no £ price") + " &nbsp;·&nbsp; " + (p.pricePKR ? money(p.pricePKR, "PKR") : "no Rs price") + "</p>" +
        '<div class="tags"><span class="tag ' + (p.stock ? "" : "bad") + '">' + (p.stock ? p.stock + " in stock" : "Sold out") + "</span>" +
          '<span class="tag ' + (p.showUK ? "ok" : "") + '">' + (p.showUK ? "Shown in UK" : "Hidden in UK") + "</span>" +
          '<span class="tag ' + (p.showPK ? "ok" : "") + '">' + (p.showPK ? "Shown in PK" : "Hidden in PK") + "</span>" +
          '<span class="tag">' + p.images + " photos</span></div></div></button>";
    }).join("");
  }

  function openProduct(id) {
    const p = data.products.find(function (x) { return x.id === id; });
    if (!p) return;
    const v = function (k) { return esc(p[k] == null ? "" : p[k]); };
    $("sheetTitle").textContent = "Edit watch";
    $("sheetBody").innerHTML =
      '<form id="productForm" class="form-grid" novalidate>' +
        '<label class="f full"><span>Name</span><input name="name" required maxlength="80" value="' + v("name") + '"></label>' +
        '<label class="f"><span>Brand name</span><input name="brand" maxlength="40" value="' + v("brand") + '"></label>' +
        '<label class="f"><span>Watch type</span><input name="type" maxlength="40" value="' + v("type") + '" list="typeList"><datalist id="typeList"><option>Classic<option>Sport<option>Dress</datalist></label>' +
        '<label class="f"><span>Strap</span><input name="strap" maxlength="40" value="' + v("strap") + '"></label>' +
        '<label class="f"><span>In stock</span><input name="stock" type="number" min="0" step="1" value="' + v("stock") + '"></label>' +
        '<h4 class="full">London / UK price (£)</h4>' +
        '<label class="f"><span>Price £</span><input name="priceGBP" type="number" min="0" step="0.01" value="' + v("priceGBP") + '"></label>' +
        '<label class="f"><span>Old price £ (0 = no sale)</span><input name="oldGBP" type="number" min="0" step="0.01" value="' + v("oldGBP") + '"></label>' +
        '<label class="switch full"><input type="checkbox" name="showUK"' + (p.showUK ? " checked" : "") + "> Show this watch to UK visitors</label>" +
        '<h4 class="full">Pakistan price (Rs)</h4>' +
        '<label class="f"><span>Price Rs</span><input name="pricePKR" type="number" min="0" step="1" value="' + v("pricePKR") + '"></label>' +
        '<label class="f"><span>Old price Rs (0 = no sale)</span><input name="oldPKR" type="number" min="0" step="1" value="' + v("oldPKR") + '"></label>' +
        '<label class="switch full"><input type="checkbox" name="showPK"' + (p.showPK ? " checked" : "") + "> Show this watch to Pakistan visitors</label>" +
        '<h4 class="full">Watch details</h4>' +
        '<label class="f full"><span>Description</span><textarea name="desc" rows="4" maxlength="800">' + v("desc") + "</textarea></label>" +
        '<label class="f full"><span>Details — one per line, like  Movement: Automatic</span><textarea name="specs" rows="5">' + esc((p.specs || []).map(function (s) { return s[0] + ": " + s[1]; }).join("\n")) + "</textarea></label>" +
        '<label class="f"><span>Small label (New, Hot…)</span><input name="badge" maxlength="12" value="' + v("badge") + '"></label>' +
        '<label class="f"><span>eBay link for this watch</span><input name="ebayUrl" type="url" placeholder="https://www.ebay.co.uk/itm/…" value="' + v("ebayUrl") + '"></label>' +
        '<p class="co-error full" id="productError" role="alert"></p>' +
        '<div class="full form-foot"><button type="submit" class="btn btn-gold">Save watch</button></div>' +
      "</form>";
    $("sheetBody").dataset.product = id;
    openSheet();
  }

  async function saveProduct(form) {
    const get = function (n) { return form.elements[n].value.trim(); };
    const body = {
      name: get("name"), brand: get("brand"), type: get("type"), strap: get("strap"), stock: get("stock"),
      priceGBP: get("priceGBP"), oldGBP: get("oldGBP"), pricePKR: get("pricePKR"), oldPKR: get("oldPKR"),
      showUK: form.elements.showUK.checked, showPK: form.elements.showPK.checked,
      desc: get("desc"), badge: get("badge"), ebayUrl: get("ebayUrl"),
      specs: get("specs").split("\n").map(function (line) {
        const at = line.indexOf(":");
        return at > 0 ? [line.slice(0, at).trim(), line.slice(at + 1).trim()] : null;
      }).filter(Boolean),
    };
    if (body.ebayUrl && body.ebayUrl.indexOf("https://") !== 0) { $("productError").textContent = "The eBay link must start with https://"; return; }
    try {
      const res = await api("/api/admin/products/" + $("sheetBody").dataset.product, "PUT", body);
      data.products = data.products.map(function (p) { return p.id === res.product.id ? res.product : p; });
      renderProducts(); renderDashboard();
      closeSheet();
      toast("Watch saved — the website shows it now");
    } catch (err) { $("productError").textContent = err.message; }
  }

  /* ============================================================
     Settings
     ============================================================ */
  function fillSettings() {
    const form = $("settingsForm");
    Object.keys(data.settings).forEach(function (key) {
      if (form.elements[key]) form.elements[key].value = key === "saleEnd" ? String(data.settings[key]).slice(0, 16) : data.settings[key];
    });
  }

  $("settingsForm").addEventListener("submit", async function (e) {
    e.preventDefault();
    const body = {};
    Array.from(e.target.elements).forEach(function (el) { if (el.name) body[el.name] = el.value.trim(); });
    const badLink = ["paypal", "ebay", "tiktok", "facebook", "instagram"].find(function (k) { return body[k] && body[k].indexOf("https://") !== 0; });
    if (badLink) { toast("The " + badLink + " link must start with https://", "fa-triangle-exclamation"); return; }
    try {
      const res = await api("/api/admin/settings", "PUT", body);
      data.settings = res.settings;
      fillSettings();
      toast("Settings saved — the website shows them now");
    } catch (err) { toast(err.message, "fa-triangle-exclamation"); }
  });

  /* ============================================================
     Main banner pictures
     ============================================================ */
  const MAX_BANNERS = 8;
  function bannerList() { return (data.settings.banners || []).slice(); }

  function renderBanners() {
    const list = bannerList();
    $("bannerCount").textContent = "(" + list.length + " of " + MAX_BANNERS + ")";
    $("bannerAdd").disabled = list.length >= MAX_BANNERS;
    $("bannerGrid").innerHTML = list.length ? list.map(function (name, i) {
      return '<figure class="b-item"><img src="/assets/banners/' + esc(name) + '" alt="Banner picture ' + (i + 1) + '">' +
        "<figcaption><span>Picture " + (i + 1) + "</span>" +
        '<button type="button" class="b-tool" data-banner-move="-1" data-i="' + i + '"' + (i ? "" : " disabled") + ' aria-label="Show earlier"><i class="fa-solid fa-arrow-left"></i></button>' +
        '<button type="button" class="b-tool" data-banner-move="1" data-i="' + i + '"' + (i < list.length - 1 ? "" : " disabled") + ' aria-label="Show later"><i class="fa-solid fa-arrow-right"></i></button>' +
        '<button type="button" class="b-tool del" data-banner-remove="' + i + '" aria-label="Remove picture ' + (i + 1) + '"><i class="fa-regular fa-trash-can"></i></button>' +
        "</figcaption></figure>";
    }).join("") : '<p class="b-empty"><i class="fa-regular fa-image"></i> No banner pictures yet. Click <b>Add pictures</b> to choose some.</p>';
  }

  async function saveBanners(list, message) {
    try {
      const res = await api("/api/admin/settings", "PUT", { banners: list });
      data.settings = res.settings;
      renderBanners();
      toast(message);
    } catch (err) { toast(err.message, "fa-triangle-exclamation"); }
  }

  /* Big phone photos are made smaller (up to 2000 pixels) before they are sent */
  function shrink(file) {
    return new Promise(function (resolve, reject) {
      const url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        const scale = Math.min(1, 2000 / Math.max(img.naturalWidth, img.naturalHeight));
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.naturalWidth * scale);
        canvas.height = Math.round(img.naturalHeight * scale);
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        URL.revokeObjectURL(url);
        canvas.toBlob(function (blob) { blob ? resolve(blob) : reject(new Error("Could not read " + file.name + ".")); }, "image/jpeg", 0.86);
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error(file.name + " is not a picture that can be used.")); };
      img.src = url;
    });
  }

  async function uploadBanner(blob) {
    let res;
    try {
      res = await fetch("/api/admin/banners", { method: "POST", headers: { "X-Intime": "admin", "Content-Type": "image/jpeg" }, credentials: "same-origin", body: blob });
    } catch (e) { throw new Error("Cannot reach the server. Is it running? (python server.py)"); }
    const json = await res.json().catch(function () { return {}; });
    if (res.status === 401) { showGate(false); throw new Error("Please log in again."); }
    if (!res.ok) throw new Error(json.error || "The picture could not be uploaded.");
    return json;
  }

  $("bannerAdd").addEventListener("click", function () { $("bannerFile").click(); });
  $("bannerFile").addEventListener("change", async function (e) {
    const room = MAX_BANNERS - bannerList().length;
    const files = Array.from(e.target.files || []).slice(0, room);
    e.target.value = "";
    if (!files.length) return;
    $("bannerAdd").disabled = true;
    let added = 0;
    for (let i = 0; i < files.length; i++) {
      $("bannerStatus").textContent = "Uploading picture " + (i + 1) + " of " + files.length + "…";
      try {
        const res = await uploadBanner(await shrink(files[i]));
        data.settings = res.settings;
        added++;
        renderBanners();
      } catch (err) { toast(err.message, "fa-triangle-exclamation"); }
    }
    $("bannerStatus").textContent = "";
    renderBanners();
    if (added) toast(added === 1 ? "Picture added to the banner" : added + " pictures added to the banner");
  });

  $("bannerGrid").addEventListener("click", function (e) {
    const move = e.target.closest("[data-banner-move]");
    if (move) {
      const list = bannerList(), i = Number(move.dataset.i), j = i + Number(move.dataset.bannerMove);
      if (j < 0 || j >= list.length) return;
      const swap = list[i]; list[i] = list[j]; list[j] = swap;
      return saveBanners(list, "Order changed");
    }
    const remove = e.target.closest("[data-banner-remove]");
    if (remove) {
      const list = bannerList(), i = Number(remove.dataset.bannerRemove);
      if (!confirm("Remove picture " + (i + 1) + " from the banner?")) return;
      list.splice(i, 1);
      return saveBanners(list, "Picture removed");
    }
  });

  $("passwordForm").addEventListener("submit", async function (e) {
    e.preventDefault();
    const form = e.target;
    try {
      await api("/api/admin/password", "POST", { old: form.elements.old.value, new: form.elements.new.value });
      form.reset();
      toast("Password changed");
    } catch (err) { toast(err.message, "fa-triangle-exclamation"); }
  });

  /* ============================================================
     Download the order list as a spreadsheet file
     ============================================================ */
  $("exportBtn").addEventListener("click", function () {
    const cell = function (v) {
      let s = String(v == null ? "" : v);
      if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;   // stops spreadsheet programs running it as a formula
      return '"' + s.replace(/"/g, '""') + '"';
    };
    const rows = [["Order", "Date", "Country", "Status", "Payment", "Name", "Phone", "Email", "Address", "City", "Postcode", "Watches", "Currency", "Total", "Customer note", "Admin note"]];
    data.orders.forEach(function (o) {
      const c = o.customer;
      rows.push([o.ref, new Date(o.created * 1000).toISOString().slice(0, 16).replace("T", " "), o.region, o.status, PAY[o.payment], c.name, c.phone, c.email, c.address, c.city, c.postcode,
        o.items.map(function (i) { return i.qty + " x " + i.name; }).join("; "), o.currency, o.total, o.note, o.admin_note]);
    });
    const blob = new Blob(["﻿" + rows.map(function (r) { return r.map(cell).join(","); }).join("\r\n")], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "intime-orders-" + new Date().toISOString().slice(0, 10) + ".csv";
    a.click();
    URL.revokeObjectURL(a.href);
  });

  /* ============================================================
     Side sheet, tabs, clicks
     ============================================================ */
  function openSheet() { $("sheet").classList.add("show"); $("overlay").classList.add("show"); $("sheetBody").scrollTop = 0; }
  function closeSheet() { $("sheet").classList.remove("show"); $("overlay").classList.remove("show"); }
  $("sheetClose").addEventListener("click", closeSheet);
  $("overlay").addEventListener("click", closeSheet);
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") closeSheet(); });

  function goTab(name) {
    document.querySelectorAll(".tab").forEach(function (t) { t.classList.toggle("on", t.id === "tab-" + name); });
    document.querySelectorAll("#sideNav button").forEach(function (b) { b.classList.toggle("on", b.dataset.tab === name); });
    window.scrollTo(0, 0);
  }

  document.addEventListener("click", function (e) {
    const t = e.target;
    const tab = t.closest("[data-tab]");
    if (tab) return goTab(tab.dataset.tab);
    const go = t.closest("[data-go]");
    if (go) return goTab(go.dataset.go);
    const row = t.closest("[data-order]");
    if (row && row.tagName === "TR") return openOrder(Number(row.dataset.order));
    const chip = t.closest("[data-status]");
    if (chip) { view.status = chip.dataset.status; return renderOrders(); }
    const card = t.closest("[data-product]");
    if (card && card.classList.contains("p-card")) return openProduct(card.dataset.product);

    const orderId = Number($("sheetBody").dataset.order);
    const step = t.closest("[data-set-status]");
    if (step) return updateOrder(orderId, { status: step.dataset.setStatus }, "Status changed to " + step.dataset.setStatus);
    if (t.closest("#saveNote")) return updateOrder(orderId, { adminNote: $("adminNote").value }, "Note saved");
    if (t.closest("#deleteOrder")) {
      const o = data.orders.find(function (x) { return x.id === orderId; });
      if (!confirm("Delete order " + o.ref + " for ever? This cannot be undone.\n\nTip: to keep a record, choose the status Cancelled instead.")) return;
      api("/api/admin/orders/" + orderId, "DELETE").then(function () {
        closeSheet(); toast("Order deleted");
        return loadOrders(false);
      }).catch(function (err) { toast(err.message, "fa-triangle-exclamation"); });
    }
  });

  document.addEventListener("submit", function (e) {
    if (e.target.id === "productForm") { e.preventDefault(); saveProduct(e.target); }
  });
  $("orderSearch").addEventListener("input", function (e) { view.q = e.target.value; renderOrders(); });
  $("orderRegion").addEventListener("change", function (e) { view.region = e.target.value; renderOrders(); });

  /* ---------- Light / dark theme ---------- */
  const root = document.documentElement;
  function themeIcon() { $("themeBtn").querySelector("i").className = root.getAttribute("data-theme") === "dark" ? "fa-solid fa-sun" : "fa-solid fa-moon"; }
  $("themeBtn").addEventListener("click", function () {
    const next = root.getAttribute("data-theme") === "dark" ? "light" : "dark";
    root.setAttribute("data-theme", next);
    try { localStorage.setItem("intime-theme", next); } catch (e) {}
    themeIcon();
  });
  themeIcon();

  /* ---------- Start ---------- */
  api("/api/admin/state").then(function (state) {
    if (state.loggedIn) return enter();
    showGate(state.setup);
  }).catch(function (err) {
    showGate(false);
    $("gateError").textContent = err.message;
  });
})();
