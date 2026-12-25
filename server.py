"""
INTIME — small shop server (only uses Python itself, nothing to install).

Run it:      python server.py
Then open:   http://localhost:5500          (the shop)
             http://localhost:5500/html/admin.html   (the admin panel)

What it does:
  * shows the website files (html, css, js, assets folders)
  * saves customer orders into a database file  data/intime.db
  * lets the admin log in and manage orders, watches, prices and contact details
"""

import hashlib
import hmac
import json
import mimetypes
import os
import re
import secrets
import sqlite3
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs, unquote

ROOT = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.environ.get("INTIME_DB", os.path.join(ROOT, "data", "intime.db"))
SEED_PATH = os.path.join(ROOT, "data", "seed.json")
HOST = os.environ.get("HOST", "127.0.0.1")
PORT = int(os.environ.get("PORT", "5500"))

# Only these folders are shown to visitors. The data folder and this file are never sent.
PUBLIC_FOLDERS = ("html", "css", "js", "assets")
SESSION_HOURS = 12
MAX_BODY = 200_000  # bytes

# Pictures for the big banner on the home page (uploaded in the admin panel)
BANNER_DIR = os.path.join(ROOT, "assets", "banners")
MAX_BANNER_BYTES = 3_000_000
MAX_BANNERS = 8
BANNER_NAME = re.compile(r"^banner-[0-9a-f]{16}\.(jpg|png|webp)$")

STATUSES = ["New", "Awaiting payment", "Paid", "Shipped", "Delivered", "Cancelled"]
PAYMENTS = {
    "UK": ["paypal", "bank", "ebay", "whatsapp"],
    "PK": ["cod", "bank", "whatsapp"],
}
CURRENCY = {"UK": "GBP", "PK": "PKR"}

db_lock = threading.Lock()


# ------------------------------------------------------------------ database
def connect():
    con = sqlite3.connect(DB_PATH, timeout=10)
    con.row_factory = sqlite3.Row
    return con


def init_db():
    os.makedirs(os.path.dirname(DB_PATH), exist_ok=True)
    with connect() as con:
        con.executescript(
            """
            CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS products (id TEXT PRIMARY KEY, sort INTEGER NOT NULL, data TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS orders (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                ref TEXT UNIQUE NOT NULL,
                created INTEGER NOT NULL,
                region TEXT NOT NULL,
                currency TEXT NOT NULL,
                status TEXT NOT NULL,
                payment TEXT NOT NULL,
                subtotal REAL NOT NULL,
                delivery REAL NOT NULL,
                total REAL NOT NULL,
                customer TEXT NOT NULL,
                items TEXT NOT NULL,
                note TEXT NOT NULL DEFAULT '',
                admin_note TEXT NOT NULL DEFAULT ''
            );
            CREATE TABLE IF NOT EXISTS admin (id INTEGER PRIMARY KEY CHECK (id = 1), salt TEXT NOT NULL, hash TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, expires INTEGER NOT NULL);
            """
        )
        with open(SEED_PATH, encoding="utf-8") as f:
            seed = json.load(f)
        # Settings: add any that are missing (keeps what the admin already saved)
        for key, value in seed["settings"].items():
            con.execute("INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)", (key, json.dumps(value)))
        # Products: only filled in when the shop is empty
        if con.execute("SELECT COUNT(*) FROM products").fetchone()[0] == 0:
            for i, p in enumerate(seed["products"]):
                con.execute("INSERT INTO products (id, sort, data) VALUES (?, ?, ?)", (p["id"], i, json.dumps(p)))


def get_settings(con):
    return {row["key"]: json.loads(row["value"]) for row in con.execute("SELECT key, value FROM settings")}


def get_products(con):
    return [json.loads(row["data"]) for row in con.execute("SELECT data FROM products ORDER BY sort")]


def order_row(row):
    d = dict(row)
    d["customer"] = json.loads(d["customer"])
    d["items"] = json.loads(d["items"])
    return d


# ------------------------------------------------------------------ passwords and sessions
def hash_password(password, salt):
    return hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), bytes.fromhex(salt), 240_000).hex()


def token_hash(token):
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


# Very small "slow down" guard: remembers recent tries per visitor address
_hits = {}
_hits_lock = threading.Lock()


def too_many(kind, ip, limit, seconds):
    now = time.time()
    with _hits_lock:
        times = [t for t in _hits.get((kind, ip), []) if now - t < seconds]
        if len(times) >= limit:
            _hits[(kind, ip)] = times
            return True
        times.append(now)
        _hits[(kind, ip)] = times
        return False


def clear_hits(kind, ip):
    with _hits_lock:
        _hits.pop((kind, ip), None)


# ------------------------------------------------------------------ small helpers
def clean(value, limit):
    """Text from a visitor: must be text, trimmed, with a maximum length."""
    if not isinstance(value, str):
        return ""
    return re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", "", value).strip()[:limit]


def number(value, low=0, high=100_000_000):
    try:
        n = float(value)
    except (TypeError, ValueError):
        return 0
    if n != n or n < low or n > high:
        return 0
    return int(n) if n == int(n) else round(n, 2)


def safe_url(value):
    value = clean(value, 300)
    return value if re.match(r"^https://[^\s\"'<>]+$", value) else ""


def image_kind(head):
    """Look at the first bytes of a file: only real JPG, PNG or WebP pictures are accepted."""
    if head[:3] == b"\xff\xd8\xff":
        return "jpg"
    if head[:8] == b"\x89PNG\r\n\x1a\n":
        return "png"
    if head[:4] == b"RIFF" and head[8:12] == b"WEBP":
        return "webp"
    return ""


class ApiError(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status
        self.message = message


# ------------------------------------------------------------------ the request handler
class Handler(BaseHTTPRequestHandler):
    server_version = "Intime"
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt, *args):
        # Short log line, without visitor details
        print("%s %s" % (time.strftime("%H:%M:%S"), fmt % args))

    # ---- sending answers
    def send_json(self, data, status=200, cookie=None):
        body = json.dumps(data).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        if cookie:
            self.send_header("Set-Cookie", cookie)
        self.end_headers()
        self.wfile.write(body)

    def redirect(self, where):
        self.send_response(302)
        self.send_header("Location", where)
        self.send_header("Content-Length", "0")
        self.end_headers()

    def read_json(self):
        length = int(self.headers.get("Content-Length") or 0)
        if length <= 0 or length > MAX_BODY:
            raise ApiError(400, "Nothing was sent, or it was too big.")
        if "application/json" not in (self.headers.get("Content-Type") or ""):
            raise ApiError(400, "Wrong content type.")
        try:
            data = json.loads(self.rfile.read(length).decode("utf-8"))
        except (ValueError, UnicodeDecodeError):
            raise ApiError(400, "Could not read the data.")
        if not isinstance(data, dict):
            raise ApiError(400, "Could not read the data.")
        return data

    def client_ip(self):
        return self.client_address[0]

    # ---- admin login check
    def session_token(self):
        for part in (self.headers.get("Cookie") or "").split(";"):
            name, _, value = part.strip().partition("=")
            if name == "intime_admin":
                return value
        return ""

    def is_admin(self, con):
        token = self.session_token()
        if not token:
            return False
        row = con.execute("SELECT expires FROM sessions WHERE token = ?", (token_hash(token),)).fetchone()
        return bool(row and row["expires"] > time.time())

    def need_admin(self, con):
        if not self.is_admin(con):
            raise ApiError(401, "Please log in.")
        # Changes must come from our own admin page
        if self.command != "GET" and self.headers.get("X-Intime") != "admin":
            raise ApiError(403, "Not allowed.")

    def new_session_cookie(self, con):
        token = secrets.token_urlsafe(32)
        con.execute("DELETE FROM sessions WHERE expires < ?", (time.time(),))
        con.execute("INSERT INTO sessions (token, expires) VALUES (?, ?)", (token_hash(token), int(time.time() + SESSION_HOURS * 3600)))
        return "intime_admin=%s; Path=/; HttpOnly; SameSite=Strict; Max-Age=%d" % (token, SESSION_HOURS * 3600)

    # ---- routing
    def do_GET(self):
        self.route()

    def do_POST(self):
        self.route()

    def do_PUT(self):
        self.route()

    def do_DELETE(self):
        self.route()

    def route(self):
        url = urlparse(self.path)
        path = unquote(url.path)
        if not path.startswith("/api/"):
            if self.command != "GET":
                self.send_json({"error": "Not found."}, 404)
            else:
                self.serve_file(path)
            return
        try:
            with db_lock, connect() as con:
                answer = self.api(con, path, parse_qs(url.query))
            status, data, cookie = (answer + (None,))[:3] if isinstance(answer, tuple) else (200, answer, None)
            self.send_json(data, status, cookie)
        except ApiError as err:
            # Anything the visitor sent that was not read must not be mixed into the next request
            if self.command in ("POST", "PUT"):
                self.close_connection = True
            self.send_json({"error": err.message}, err.status)
        except Exception as err:  # never show the inside of the server to visitors
            print("ERROR:", repr(err))
            self.send_json({"error": "Something went wrong. Please try again."}, 500)

    # ---- website files
    def serve_file(self, path):
        if path in ("/", "/index.html"):
            return self.redirect("/html/index.html")
        if path == "/admin":
            return self.redirect("/html/admin.html")
        parts = [p for p in path.split("/") if p]
        if not parts or parts[0] not in PUBLIC_FOLDERS or any(p.startswith(".") for p in parts):
            return self.send_json({"error": "Not found."}, 404)
        full = os.path.realpath(os.path.join(ROOT, *parts))
        if not full.startswith(os.path.realpath(ROOT) + os.sep) or not os.path.isfile(full):
            return self.send_json({"error": "Not found."}, 404)
        kind = mimetypes.guess_type(full)[0] or "application/octet-stream"
        if kind.startswith("text/") or kind in ("application/javascript", "application/json"):
            kind += "; charset=utf-8"
        with open(full, "rb") as f:
            body = f.read()
        self.send_response(200)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Cache-Control", "public, max-age=86400" if parts[0] == "assets" else "no-cache")
        self.end_headers()
        self.wfile.write(body)

    # ---- the API
    def api(self, con, path, query):
        method = self.command

        # ---------- public: shop data
        if path == "/api/store" and method == "GET":
            country = (self.headers.get("CF-IPCountry") or "").upper()  # filled in by Cloudflare when the site is live
            return {
                "settings": get_settings(con),
                "products": get_products(con),
                "regionHint": "PK" if country == "PK" else ("UK" if country else ""),
                "live": True,
            }

        # ---------- public: place an order
        if path == "/api/orders" and method == "POST":
            if too_many("order", self.client_ip(), 8, 600):
                raise ApiError(429, "Too many orders in a short time. Please wait a few minutes or message us on WhatsApp.")
            return self.create_order(con, self.read_json())

        # ---------- admin: log in / first-time set up
        if path == "/api/admin/state" and method == "GET":
            has_admin = con.execute("SELECT 1 FROM admin").fetchone() is not None
            return {"setup": not has_admin, "loggedIn": self.is_admin(con)}

        if path == "/api/admin/setup" and method == "POST":
            if con.execute("SELECT 1 FROM admin").fetchone():
                raise ApiError(403, "The admin password is already set.")
            password = self.read_json().get("password")
            if not isinstance(password, str) or len(password) < 8 or len(password) > 200:
                raise ApiError(400, "Use at least 8 characters.")
            salt = secrets.token_hex(16)
            con.execute("INSERT INTO admin (id, salt, hash) VALUES (1, ?, ?)", (salt, hash_password(password, salt)))
            return 200, {"ok": True}, self.new_session_cookie(con)

        if path == "/api/admin/login" and method == "POST":
            ip = self.client_ip()
            if too_many("login", ip, 6, 300):
                raise ApiError(429, "Too many tries. Please wait 5 minutes.")
            password = self.read_json().get("password")
            row = con.execute("SELECT salt, hash FROM admin").fetchone()
            if not row or not isinstance(password, str) or not hmac.compare_digest(hash_password(password[:200], row["salt"]), row["hash"]):
                raise ApiError(401, "Wrong password.")
            clear_hits("login", ip)
            return 200, {"ok": True}, self.new_session_cookie(con)

        if path == "/api/admin/logout" and method == "POST":
            token = self.session_token()
            if token:
                con.execute("DELETE FROM sessions WHERE token = ?", (token_hash(token),))
            return 200, {"ok": True}, "intime_admin=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0"

        # ---------- everything below needs the admin to be logged in
        if not path.startswith("/api/admin/"):
            raise ApiError(404, "Not found.")
        self.need_admin(con)

        if path == "/api/admin/password" and method == "POST":
            data = self.read_json()
            row = con.execute("SELECT salt, hash FROM admin").fetchone()
            old, new = data.get("old"), data.get("new")
            if not isinstance(old, str) or not hmac.compare_digest(hash_password(old[:200], row["salt"]), row["hash"]):
                raise ApiError(400, "The current password is wrong.")
            if not isinstance(new, str) or len(new) < 8 or len(new) > 200:
                raise ApiError(400, "Use at least 8 characters for the new password.")
            salt = secrets.token_hex(16)
            con.execute("UPDATE admin SET salt = ?, hash = ? WHERE id = 1", (salt, hash_password(new, salt)))
            con.execute("DELETE FROM sessions WHERE token != ?", (token_hash(self.session_token()),))
            return {"ok": True}

        if path == "/api/admin/orders" and method == "GET":
            rows = con.execute("SELECT * FROM orders ORDER BY id DESC LIMIT 2000").fetchall()
            return {"orders": [order_row(r) for r in rows], "statuses": STATUSES}

        match = re.fullmatch(r"/api/admin/orders/(\d+)", path)
        if match:
            order_id = int(match.group(1))
            row = con.execute("SELECT * FROM orders WHERE id = ?", (order_id,)).fetchone()
            if not row:
                raise ApiError(404, "Order not found.")
            if method == "PUT":
                data = self.read_json()
                status = data.get("status", row["status"])
                if status not in STATUSES:
                    raise ApiError(400, "Unknown status.")
                admin_note = clean(data.get("adminNote", row["admin_note"]), 1000)
                # Cancelling puts the watches back in stock; un-cancelling takes them out again
                was, now = row["status"] == "Cancelled", status == "Cancelled"
                if was != now:
                    self.change_stock(con, json.loads(row["items"]), +1 if now else -1)
                con.execute("UPDATE orders SET status = ?, admin_note = ? WHERE id = ?", (status, admin_note, order_id))
                return {"order": order_row(con.execute("SELECT * FROM orders WHERE id = ?", (order_id,)).fetchone())}
            if method == "DELETE":
                con.execute("DELETE FROM orders WHERE id = ?", (order_id,))
                return {"ok": True}

        match = re.fullmatch(r"/api/admin/products/([a-z0-9-]{1,80})", path)
        if match and method == "PUT":
            row = con.execute("SELECT data FROM products WHERE id = ?", (match.group(1),)).fetchone()
            if not row:
                raise ApiError(404, "Watch not found.")
            product = json.loads(row["data"])
            data = self.read_json()
            name = clean(data.get("name"), 80)
            if not name:
                raise ApiError(400, "The watch needs a name.")
            specs = []
            for pair in (data.get("specs") or [])[:12]:
                if isinstance(pair, list) and len(pair) == 2:
                    label, value = clean(pair[0], 40), clean(pair[1], 120)
                    if label and value:
                        specs.append([label, value])
            product.update({
                "name": name,
                "brand": clean(data.get("brand"), 40) or product["brand"],
                "type": clean(data.get("type"), 40) or product["type"],
                "strap": clean(data.get("strap"), 40) or product["strap"],
                "priceGBP": number(data.get("priceGBP")),
                "oldGBP": number(data.get("oldGBP")),
                "pricePKR": number(data.get("pricePKR")),
                "oldPKR": number(data.get("oldPKR")),
                "stock": int(number(data.get("stock"), 0, 100000)),
                "badge": clean(data.get("badge"), 12),
                "desc": clean(data.get("desc"), 800),
                "specs": specs,
                "ebayUrl": safe_url(data.get("ebayUrl")),
                "showUK": bool(data.get("showUK")),
                "showPK": bool(data.get("showPK")),
            })
            con.execute("UPDATE products SET data = ? WHERE id = ?", (json.dumps(product), product["id"]))
            return {"product": product}

        if path == "/api/admin/banners" and method == "POST":
            banners = list(get_settings(con).get("banners") or [])
            if len(banners) >= MAX_BANNERS:
                raise ApiError(400, "You can have up to %d banner pictures. Remove one first." % MAX_BANNERS)
            length = int(self.headers.get("Content-Length") or 0)
            if length <= 0 or length > MAX_BANNER_BYTES:
                raise ApiError(400, "The picture is too big (up to 3 MB).")
            body = self.rfile.read(length)
            ext = image_kind(body[:12])
            if not ext:
                raise ApiError(400, "Please choose a JPG, PNG or WebP picture.")
            os.makedirs(BANNER_DIR, exist_ok=True)
            name = "banner-%s.%s" % (secrets.token_hex(8), ext)
            with open(os.path.join(BANNER_DIR, name), "wb") as f:
                f.write(body)
            banners.append(name)
            con.execute("INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)", ("banners", json.dumps(banners)))
            return {"settings": get_settings(con)}

        if path == "/api/admin/settings" and method == "PUT":
            data = self.read_json()
            current = get_settings(con)
            text_keys = {"phoneUK": 30, "phonePK": 30, "email": 120, "bankUK": 600, "bankPK": 600, "announceUK": 160, "announcePK": 160, "saleEnd": 30}
            for key, limit in text_keys.items():
                if key in data:
                    current[key] = clean(data[key], limit)
            for key in ("paypal", "ebay", "tiktok", "facebook", "instagram"):
                if key in data:
                    current[key] = safe_url(data[key])
            if isinstance(data.get("banners"), list):
                # New order of the banner pictures. A picture left out is removed, and its file deleted.
                old = list(current.get("banners") or [])
                keep = [n for n in data["banners"] if isinstance(n, str) and BANNER_NAME.match(n) and n in old]
                keep = list(dict.fromkeys(keep))[:MAX_BANNERS]
                for n in old:
                    if n not in keep and BANNER_NAME.match(n):
                        try:
                            os.remove(os.path.join(BANNER_DIR, n))
                        except OSError:
                            pass
                current["banners"] = keep
            if "whatsapp" in data:
                current["whatsapp"] = re.sub(r"\D", "", clean(data["whatsapp"], 20))
            for key in ("deliveryUK", "deliveryPK"):
                if key in data:
                    current[key] = number(data[key], 0, 1_000_000)
            for key, value in current.items():
                con.execute("INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)", (key, json.dumps(value)))
            return {"settings": current}

        raise ApiError(404, "Not found.")

    # ---- orders
    def change_stock(self, con, items, direction):
        for item in items:
            row = con.execute("SELECT data FROM products WHERE id = ?", (item["id"],)).fetchone()
            if row:
                product = json.loads(row["data"])
                product["stock"] = max(0, int(product.get("stock", 0)) + direction * int(item["qty"]))
                con.execute("UPDATE products SET data = ? WHERE id = ?", (json.dumps(product), product["id"]))

    def create_order(self, con, data):
        region = data.get("region")
        if region not in CURRENCY:
            raise ApiError(400, "Please choose UK or Pakistan.")
        payment = data.get("payment")
        if payment not in PAYMENTS[region]:
            raise ApiError(400, "Please choose a payment method.")

        c = data.get("customer") if isinstance(data.get("customer"), dict) else {}
        customer = {
            "name": clean(c.get("name"), 80),
            "phone": clean(c.get("phone"), 30),
            "email": clean(c.get("email"), 120),
            "address": clean(c.get("address"), 300),
            "city": clean(c.get("city"), 60),
            "postcode": clean(c.get("postcode"), 12),
        }
        if len(customer["name"]) < 2:
            raise ApiError(400, "Please enter your name.")
        if len(re.sub(r"\D", "", customer["phone"])) < 9:
            raise ApiError(400, "Please enter a phone number we can reach you on.")
        if customer["email"] and not re.match(r"^[^\s@]+@[^\s@]+\.[^\s@]+$", customer["email"]):
            raise ApiError(400, "That email address does not look right.")
        if len(customer["address"]) < 5 or not customer["city"]:
            raise ApiError(400, "Please enter your delivery address and city.")
        if region == "UK" and not customer["postcode"]:
            raise ApiError(400, "Please enter your postcode.")

        wanted = data.get("items")
        if not isinstance(wanted, list) or not wanted or len(wanted) > 20:
            raise ApiError(400, "Your cart is empty.")

        # Prices always come from the database, never from the visitor's browser
        price_key = "price" + CURRENCY[region]
        show_key = "show" + region
        products = {p["id"]: p for p in get_products(con)}
        items, subtotal = [], 0
        for w in wanted:
            if not isinstance(w, dict):
                raise ApiError(400, "Your cart could not be read.")
            p = products.get(w.get("id"))
            qty = int(number(w.get("qty"), 1, 20))
            if not p or not p.get(show_key) or qty < 1:
                raise ApiError(400, "A watch in your cart is no longer available. Please refresh the page.")
            if p.get(price_key, 0) <= 0:
                raise ApiError(400, "%s has no price yet — please message us on WhatsApp." % p["name"])
            if qty > int(p.get("stock", 0)):
                raise ApiError(409, "Sorry, only %d left of %s %s." % (int(p.get("stock", 0)), p["brand"], p["name"]))
            if any(i["id"] == p["id"] for i in items):
                raise ApiError(400, "Your cart could not be read.")
            items.append({"id": p["id"], "name": p["brand"] + " " + p["name"], "price": p[price_key], "qty": qty})
            subtotal += p[price_key] * qty

        settings = get_settings(con)
        delivery = number(settings.get("delivery" + region, 0))
        total = subtotal + delivery
        status = "New" if payment in ("cod", "whatsapp") else "Awaiting payment"

        for _ in range(10):
            ref = "IN-" + "".join(secrets.choice("ABCDEFGHJKLMNPQRSTUVWXYZ23456789") for _ in range(6))
            if not con.execute("SELECT 1 FROM orders WHERE ref = ?", (ref,)).fetchone():
                break
        con.execute(
            "INSERT INTO orders (ref, created, region, currency, status, payment, subtotal, delivery, total, customer, items, note) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
            (ref, int(time.time()), region, CURRENCY[region], status, payment, subtotal, delivery, total,
             json.dumps(customer), json.dumps(items), clean(data.get("note"), 500)),
        )
        self.change_stock(con, items, -1)
        return 201, {"ok": True, "ref": ref, "currency": CURRENCY[region], "subtotal": subtotal, "delivery": delivery, "total": total, "items": items, "payment": payment}


if __name__ == "__main__":
    init_db()
    server = ThreadingHTTPServer((HOST, PORT), Handler)
    print("Intime shop is running.")
    print("  Shop:   http://localhost:%d" % PORT)
    print("  Admin:  http://localhost:%d/html/admin.html" % PORT)
    print("Press Ctrl+C to stop.")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopped.")
