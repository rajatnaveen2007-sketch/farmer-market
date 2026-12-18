// Local Farmer Market Information System - backend (Node.js + Express)
// Data is stored in data.json. Short field names: markets {n,a,d,h}, farmers {id,n,a,b,m},
// items {id,p,u,c,n,f}  (p=produce, u=unit, c=price, n=quantity, f=farmer name).
const express = require("express");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const PORT = process.env.PORT || 3000;
const PASSWORD = process.env.SELLER_PASSWORD || "farmer123";
const FILE = path.join(__dirname, "data.json");

function seed() {
  const farmers = [
    { id: 1, n: "Green Acre Farm", a: "4 Orchard Lane", b: "Leafy greens and root vegetables", m: "Riverside Market" },
    { id: 2, n: "Sunny Orchard", a: "27 Valley Road", b: "Seasonal fruit and fresh juice", m: "Town Square Market" },
    { id: 3, n: "Meadow Dairy", a: "9 Creek Street", b: "Milk, cheese and eggs", m: "Hillview Evening Market" }];
  const rows = [["Spinach", "bunch", 2, 30, 0], ["Carrots", "lb", 1.5, 50, 0], ["Apples", "lb", 2.25, 80, 1],
    ["Apple juice", "bottle", 5, 24, 1], ["Eggs", "dozen", 4.5, 40, 2], ["Cheese", "block", 7, 15, 2], ["Eggs", "dozen", 4, 20, 0]];
  return {
    nextId: 100, nextOrder: 1001,
    markets: [
      { n: "Riverside Market", a: "12 River Road", d: ["Saturday"], h: "7 am to 12 pm" },
      { n: "Town Square Market", a: "Main Street plaza", d: ["Wednesday", "Sunday"], h: "8 am to 1 pm" },
      { n: "Hillview Evening Market", a: "Hill Avenue", d: ["Friday"], h: "4 pm to 8 pm" }],
    farmers,
    items: rows.map((r, i) => ({ id: i + 1, p: r[0], u: r[1], c: r[2], n: r[3], f: farmers[r[4]].n })),
    orders: []
  };
}

let db;
try { db = JSON.parse(fs.readFileSync(FILE, "utf8")); } catch { db = seed(); save(); }
function save() {
  fs.writeFileSync(FILE + ".tmp", JSON.stringify(db, null, 2));
  fs.renameSync(FILE + ".tmp", FILE);
}

const text = (v, max = 80) => String(v ?? "").replace(/[<>]/g, "").trim().slice(0, max);
const fail = (res, code, msg) => res.status(code).json({ error: msg });

function isSeller(req) {
  const a = Buffer.from(String(req.get("x-seller-password") || "")), b = Buffer.from(PASSWORD);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
const seller = (req, res, next) => (isSeller(req) ? next() : fail(res, 401, "Wrong or missing seller password"));

const app = express();
app.use(express.json({ limit: "50kb" }));
app.use(express.static(path.join(__dirname, "public")));

// ---------- public data ----------
app.get("/api/data", (req, res) => res.json({ markets: db.markets, farmers: db.farmers, items: db.items }));
app.post("/api/seller/login", seller, (req, res) => res.json({ ok: true }));

// ---------- produce (seller) ----------
app.post("/api/items", seller, (req, res) => {
  const p = text(req.body.p, 40), u = text(req.body.u, 20), f = text(req.body.f);
  const c = Number(req.body.c), n = Number(req.body.n);
  if (!p || !u || !db.farmers.some(x => x.n === f) || !(c > 0 && c <= 100000) || !(n >= 0 && n <= 1e6))
    return fail(res, 400, "Check the produce details");
  const item = { id: db.nextId++, p, u, c: Math.round(c * 100) / 100, n, f };
  db.items.push(item); save(); res.status(201).json(item);
});
app.delete("/api/items/:id", seller, (req, res) => {
  const i = db.items.findIndex(x => x.id === +req.params.id);
  if (i < 0) return fail(res, 404, "Produce not found");
  db.items.splice(i, 1); save(); res.json({ ok: true });
});

// ---------- farmers (seller) ----------
function farmerFields(b, id) {
  const n = text(b.n, 60), a = text(b.a, 120), s = text(b.b, 100), m = text(b.m);
  if (!n || !a || !s || !db.markets.some(x => x.n === m)) return { error: "Fill in every farmer field" };
  if (db.farmers.some(x => x.n === n && x.id !== id)) return { error: "A farmer with this name already exists" };
  return { f: { n, a, b: s, m } };
}
app.post("/api/farmers", seller, (req, res) => {
  const r = farmerFields(req.body);
  if (r.error) return fail(res, 400, r.error);
  const farmer = { id: db.nextId++, ...r.f };
  db.farmers.push(farmer); save(); res.status(201).json(farmer);
});
app.put("/api/farmers/:id", seller, (req, res) => {
  const old = db.farmers.find(x => x.id === +req.params.id);
  if (!old) return fail(res, 404, "Farmer not found");
  const r = farmerFields(req.body, old.id);
  if (r.error) return fail(res, 400, r.error);
  if (old.n !== r.f.n) db.items.forEach(i => { if (i.f === old.n) i.f = r.f.n; });
  Object.assign(old, r.f); save(); res.json(old);
});
app.delete("/api/farmers/:id", seller, (req, res) => {
  const i = db.farmers.findIndex(x => x.id === +req.params.id);
  if (i < 0) return fail(res, 404, "Farmer not found");
  const name = db.farmers[i].n;
  db.items = db.items.filter(x => x.f !== name);
  db.farmers.splice(i, 1); save(); res.json({ ok: true });
});

// ---------- markets (seller) ----------
app.put("/api/markets/:i", seller, (req, res) => {
  const m = db.markets[+req.params.i], a = text(req.body.a, 120);
  if (!m || !a) return fail(res, 400, "Check the address");
  m.a = a; save(); res.json(m);
});

// ---------- orders ----------
function changeStatus(order, status) {
  if (status === "Cancelled" && order.status !== "Cancelled")
    order.lines.forEach(l => { const it = db.items.find(x => x.p === l.p && x.f === l.f); if (it) it.n += l.q; });
  order.status = status;
  save();
}
app.post("/api/orders", (req, res) => {          // buyers, no login
  const name = text(req.body.name, 40), phone = text(req.body.phone, 20);
  const lines = Array.isArray(req.body.lines) ? req.body.lines.slice(0, 50) : [];
  if (!name || !/^[0-9+() -]{5,20}$/.test(phone) || !lines.length) return fail(res, 400, "Enter your name, a valid phone number and at least one item");
  const want = new Map();
  for (const l of lines) {
    const q = Math.floor(Number(l.q));
    if (!db.items.some(x => x.id === +l.id) || !(q > 0)) return fail(res, 400, "Unknown product or quantity");
    want.set(+l.id, (want.get(+l.id) || 0) + q);
  }
  for (const [id, q] of want) {
    const it = db.items.find(x => x.id === id);
    if (it.n < q) return fail(res, 409, `Only ${it.n} ${it.u} of ${it.p} left`);
  }
  const order = { id: db.nextOrder++, code: crypto.randomBytes(4).toString("hex"), name, phone, status: "Placed", time: new Date().toISOString(),
    lines: [...want].map(([id, q]) => { const it = db.items.find(x => x.id === id); it.n -= q; return { p: it.p, f: it.f, u: it.u, c: it.c, q }; }) };
  order.total = order.lines.reduce((s, l) => s + l.q * l.c, 0);
  db.orders.push(order); save();
  res.status(201).json({ id: order.id, code: order.code });
});
app.get("/api/orders", seller, (req, res) => res.json(db.orders.slice().reverse()));
app.get("/api/orders/mine", (req, res) => {       // a buyer sees only orders whose secret code they hold
  const codes = String(req.query.codes || "").split(",").slice(0, 50);
  res.json(db.orders.filter(o => codes.includes(o.code)).reverse());
});
app.put("/api/orders/:id/status", seller, (req, res) => {
  const o = db.orders.find(x => x.id === +req.params.id), s = req.body.status;
  const next = { Placed: ["Confirmed", "Cancelled"], Confirmed: ["Ready", "Cancelled"], Ready: ["Collected", "Cancelled"] };
  if (!o) return fail(res, 404, "Order not found");
  if (!(next[o.status] || []).includes(s)) return fail(res, 400, `Cannot change ${o.status} to ${s}`);
  changeStatus(o, s); res.json(o);
});
app.put("/api/orders/:id/cancel", (req, res) => {  // buyer cancels own order while still Placed
  const o = db.orders.find(x => x.id === +req.params.id);
  if (!o || o.code !== req.body.code) return fail(res, 404, "Order not found");
  if (o.status !== "Placed") return fail(res, 400, "Only new orders can be cancelled");
  changeStatus(o, "Cancelled"); res.json(o);
});

app.listen(PORT, () => console.log(`Farmer market running at http://localhost:${PORT}`));
