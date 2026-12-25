# Intime Watches — website

## How to open it

1. Open a terminal in this folder.
2. Run: `python server.py`
3. Shop: http://localhost:5500
4. Admin panel: http://localhost:5500/html/admin.html

The first time you open the admin panel it asks you to **create a password**.
Nothing needs to be installed — only Python.

## Folders

| Folder | What is inside |
| --- | --- |
| `html/` | The pages: `index.html` (shop), `admin.html`, `login.html`, `signup.html` |
| `css/` | The styles: `base`, `components`, `home`, `shop`, `auth`, `admin` |
| `js/` | The scripts: `store` (data, cart, country), `home` (animations), `shop` (filters, gallery, checkout), `admin`, `auth` |
| `assets/watches/` | Watch photos made small for the website (`name-1.jpg`, `name-2.jpg` …) |
| `assets/originals/` | The original WhatsApp photos (not used by the website) |
| `assets/logo/` | The Intime logo files |
| `data/` | `seed.json` = starting watches. `intime.db` = the database with orders (made by the server) |
| `server.py` | The small server: saves orders and runs the admin panel |

## Changing things (no code needed)

Everything below is changed in the **admin panel**:

- **Watches tab** — name, brand, watch type, details, stock, eBay link,
  the **UK price (£)** and the **Pakistan price (Rs)** separately, and whether
  a watch is shown in the UK, in Pakistan, or both.
- **Settings tab** — WhatsApp number, phone numbers, email, PayPal link,
  eBay shop link, bank account details (UK and Pakistan), TikTok, Instagram,
  delivery charge, top bar text, sale end date, admin password.
- **Orders tab** — every order from the website. Change the status
  (New → Paid → Shipped → Delivered), add a private note, message the
  customer on WhatsApp, or download the list as a spreadsheet file.

## UK and Pakistan

The **UK / PK** switch in the header changes prices, currency, delivery text
and payment methods. The first time, the site guesses the country from the
visitor's device clock (Pakistan time = PK, otherwise UK). The visitor can
always switch by hand.

## Good to know

- Prices in `data/seed.json` are **sample prices** — set the real ones in the admin panel.
- The site takes **no card payments**. Customers pay by PayPal, bank transfer, eBay,
  cash on delivery (Pakistan) or arrange it on WhatsApp.
- The customer **Log in / Sign up** pages are still design only.
- To add a new watch: put its photos in `assets/watches/` named
  `my-watch-1.jpg`, `my-watch-1-thumb.jpg`, … and add it to `data/seed.json`
  (then delete `data/intime.db` so it is read again — this also deletes orders).
- Keep a copy of `data/intime.db` — it holds all orders.
- Before putting the site on the internet it must be on **https** hosting that can run Python.
