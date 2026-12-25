/* ============================================================
   STORE — the shared "brain" of the shop.
   It loads the watches and contact details, remembers the
   country (UK or Pakistan) and keeps the cart.

   Watches, prices, WhatsApp number, bank details and so on are
   changed in the ADMIN PANEL — not in this file.
   ============================================================ */
const Store = (function () {
  const REGIONS = {
    UK: { name: "United Kingdom", city: "London", zone: "Europe/London", currency: "GBP", symbol: "£", locale: "en-GB", priceKey: "priceGBP", oldKey: "oldGBP", showKey: "showUK", payments: ["paypal", "bank", "ebay", "whatsapp"] },
    PK: { name: "Pakistan", city: "Karachi", zone: "Asia/Karachi", currency: "PKR", symbol: "Rs ", locale: "en-PK", priceKey: "pricePKR", oldKey: "oldPKR", showKey: "showPK", payments: ["cod", "bank", "whatsapp"] },
  };

  const state = { settings: {}, products: [], live: false, region: "UK", cart: [] };
  const listeners = [];

  function read(key, fallback) {
    try { const v = JSON.parse(localStorage.getItem(key)); return v === null ? fallback : v; } catch (e) { return fallback; }
  }
  function write(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {}
  }

  /* Text that comes from the database is always made safe before it is put on the page */
  function esc(text) {
    return String(text == null ? "" : text).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function region() { return REGIONS[state.region]; }

  function money(amount, regionCode) {
    const r = REGIONS[regionCode || state.region];
    return r.symbol + Number(amount || 0).toLocaleString("en-GB", { maximumFractionDigits: 2 });
  }

  /* Guess the country the first time: device clock set to Pakistan = PK, otherwise UK */
  function guessRegion(hint) {
    const saved = read("intime-region", null);
    if (saved === "UK" || saved === "PK") return saved;
    if (hint === "UK" || hint === "PK") return hint;
    try { if (Intl.DateTimeFormat().resolvedOptions().timeZone === "Asia/Karachi") return "PK"; } catch (e) {}
    return "UK";
  }

  function emit(what) { listeners.forEach(function (fn) { fn(what); }); }

  /* ---------- Loading ---------- */
  async function load() {
    let data;
    try {
      const res = await fetch("/api/store", { headers: { Accept: "application/json" } });
      if (!res.ok) throw new Error("no api");
      data = await res.json();
    } catch (e) {
      // No server (plain file hosting): show the starting data. Orders then go by WhatsApp.
      const res = await fetch("../data/seed.json");
      data = await res.json();
      data.live = false;
    }
    state.settings = data.settings || {};
    state.products = data.products || [];
    state.live = Boolean(data.live);
    state.region = guessRegion(data.regionHint);
    state.cart = read("intime-cart", []).filter(function (line) { return byId(line.id); });
    return state;
  }

  /* ---------- Watches ---------- */
  function byId(id) { return state.products.find(function (p) { return p.id === id; }); }
  function price(p) { return Number(p[region().priceKey]) || 0; }
  function oldPrice(p) { const o = Number(p[region().oldKey]) || 0; return o > price(p) ? o : 0; }
  function visible() { return state.products.filter(function (p) { return p[region().showKey]; }); }
  function photo(p, n, small) { return "../assets/watches/" + p.id + "-" + n + (small ? "-thumb" : "") + ".jpg"; }
  function fullName(p) { return p.brand + " " + p.name; }

  /* ---------- Country ---------- */
  function setRegion(code) {
    if (!REGIONS[code] || code === state.region) return;
    state.region = code;
    write("intime-region", code);
    emit("region");
    emit("cart");
  }

  /* ---------- Cart ---------- */
  function saveCart() { write("intime-cart", state.cart); emit("cart"); }
  function cartLines() {
    return state.cart.map(function (line) {
      const p = byId(line.id);
      return p && p[region().showKey] && price(p) > 0 ? { product: p, qty: line.qty, price: price(p), total: price(p) * line.qty } : null;
    }).filter(Boolean);
  }
  function cartCount() { return cartLines().reduce(function (n, l) { return n + l.qty; }, 0); }
  function cartSubtotal() { return cartLines().reduce(function (n, l) { return n + l.total; }, 0); }
  function delivery() { return Number(state.settings["delivery" + state.region]) || 0; }

  function addToCart(id) {
    const p = byId(id);
    if (!p || p.stock < 1) return false;
    const line = state.cart.find(function (l) { return l.id === id; });
    if (line) {
      if (line.qty >= p.stock) return false;
      line.qty += 1;
    } else {
      state.cart.push({ id: id, qty: 1 });
    }
    saveCart();
    return true;
  }
  function setQty(id, qty) {
    const p = byId(id);
    const line = state.cart.find(function (l) { return l.id === id; });
    if (!line || !p) return;
    line.qty = Math.max(1, Math.min(qty, p.stock || 1));
    saveCart();
  }
  function removeFromCart(id) {
    state.cart = state.cart.filter(function (l) { return l.id !== id; });
    saveCart();
  }
  function clearCart() { state.cart = []; saveCart(); }

  /* ---------- Wishlist (hearts) ---------- */
  function wishlist() { return read("intime-wishlist", []); }
  function toggleWish(id) {
    let list = wishlist();
    const on = list.indexOf(id) === -1;
    list = on ? list.concat(id) : list.filter(function (x) { return x !== id; });
    write("intime-wishlist", list);
    return on;
  }

  /* ---------- Links ---------- */
  function whatsapp(message) {
    return "https://wa.me/" + (state.settings.whatsapp || "") + "?text=" + encodeURIComponent(message || "Hello Intime, I want to know more about your watches.");
  }
  function phone() { return state.settings["phone" + state.region] || state.settings.phoneUK || state.settings.phonePK || ""; }
  function bank() { return state.settings["bank" + state.region] || ""; }

  /* ---------- Sending an order to the server ---------- */
  async function placeOrder(order) {
    const res = await fetch("/api/orders", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(order) });
    const data = await res.json().catch(function () { return {}; });
    if (!res.ok) throw new Error(data.error || "The order could not be sent. Please try again.");
    return data;
  }

  return {
    REGIONS: REGIONS, state: state, load: load, esc: esc, money: money, region: region,
    on: function (fn) { listeners.push(fn); },
    byId: byId, price: price, oldPrice: oldPrice, visible: visible, photo: photo, fullName: fullName,
    setRegion: setRegion,
    cartLines: cartLines, cartCount: cartCount, cartSubtotal: cartSubtotal, delivery: delivery,
    addToCart: addToCart, setQty: setQty, removeFromCart: removeFromCart, clearCart: clearCart,
    wishlist: wishlist, toggleWish: toggleWish,
    whatsapp: whatsapp, phone: phone, bank: bank, placeOrder: placeOrder,
  };
})();

/* Small message at the bottom of the screen */
function toast(message, icon) {
  const box = document.getElementById("toasts");
  if (!box) return;
  const el = document.createElement("div");
  el.className = "toast";
  el.innerHTML = '<i class="fa-solid ' + (icon || "fa-check") + '"></i><span></span>';
  el.querySelector("span").textContent = message;
  box.appendChild(el);
  setTimeout(function () { el.classList.add("out"); }, 2400);
  setTimeout(function () { el.remove(); }, 2900);
}
