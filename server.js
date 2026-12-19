// Local Farmer Market Information System - backend (Node.js + Express)
// Data is stored in data.json. Short field names: markets {n,a,d,h}, farmers {id,n,a,b,m},
// items {id,p,u,c,n,f}  (p=produce, u=unit, c=price, n=quantity, f=farmer name).
const express = require("express");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const PORT = process.env.PORT || 3000;
// Sellers must enter this access code when they create a seller account.
const SELLER_CODE = process.env.SELLER_CODE || process.env.SELLER_PASSWORD || "farmer123";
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
db.users ||= [];
db.nextOrder ||= 1001;

const text = (v, max = 80) => String(v ?? "").replace(/[<>]/g, "").trim().slice(0, max);
const fail = (res, code, msg) => res.status(code).json({ error: msg });

// ---------- accounts and sessions ----------
const sessions = new Map();          // token -> { uid, exp }  (kept in memory)
const fails = new Map();             // email -> failed login counter
const hashPw = (pw, salt) => crypto.scryptSync(pw, salt, 64).toString("hex");
const publicUser = u => ({ id: u.id, role: u.role, name: u.name, email: u.email });
const tokenOf = req => ((req.get("authorization") || "").match(/^Bearer (\w+)$/) || [])[1];
function startSession(u) {
  const t = crypto.randomBytes(24).toString("hex");
  sessions.set(t, { uid: u.id, exp: Date.now() + 7 * 864e5 });
  return t;
}
function currentUser(req) {
  const s = sessions.get(tokenOf(req));
  return s && s.exp > Date.now() ? db.users.find(u => u.id === s.uid) || null : null;
}
const need = role => (req, res, next) => {
  const u = currentUser(req);
  if (!u) return fail(res, 401, "Please log in");
  if (u.role !== role) return fail(res, 403, `This needs a ${role} account`);
  req.user = u; next();
};
const seller = need("seller"), buyer = need("buyer");

const app = express();
app.use(express.json({ limit: "50kb" }));
app.use(express.static(path.join(__dirname, "public")));

// ---------- public data ----------
app.get("/api/data", (req, res) => res.json({ markets: db.markets, farmers: db.farmers, items: db.items }));

// ---------- sign up, log in, log out ----------
app.post("/api/signup", (req, res) => {
  const role = req.body.role, name = text(req.body.name, 40), email = text(req.body.email, 80).toLowerCase();
  const pw = String(req.body.password || "");
  if (!["buyer", "seller"].includes(role)) return fail(res, 400, "Choose buyer or seller");
  if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail(res, 400, "Enter your name and a valid email");
  if (pw.length < 6 || pw.length > 100) return fail(res, 400, "Password must be 6 to 100 characters");
  if (role === "seller" && req.body.code !== SELLER_CODE) return fail(res, 403, "Wrong seller access code");
  if (db.users.some(u => u.email === email)) return fail(res, 409, "An account with this email already exists");
  const salt = crypto.randomBytes(16).toString("hex");
  const user = { id: db.nextId++, role, name, email, salt, hash: hashPw(pw, salt) };
  db.users.push(user); save();
  res.status(201).json({ token: startSession(user), user: publicUser(user) });
});
app.post("/api/login", (req, res) => {
  const email = text(req.body.email, 80).toLowerCase(), f = fails.get(email) || { n: 0, until: 0 };
  if (f.until > Date.now()) return fail(res, 429, "Too many attempts. Try again in a minute");
  const u = db.users.find(x => x.email === email);
  const ok = u && crypto.timingSafeEqual(Buffer.from(hashPw(String(req.body.password || ""), u.salt), "hex"), Buffer.from(u.hash, "hex"));
  if (!ok) { f.n++; if (f.n >= 5) { f.n = 0; f.until = Date.now() + 60000; } fails.set(email, f); return fail(res, 401, "Wrong email or password"); }
  fails.delete(email);
  if (req.body.role && req.body.role !== u.role) return fail(res, 403, `This is a ${u.role} account. Choose "${u.role}" to log in`);
  res.json({ token: startSession(u), user: publicUser(u) });
});
app.get("/api/me", (req, res) => { const u = currentUser(req); u ? res.json(publicUser(u)) : fail(res, 401, "Not logged in"); });
app.post("/api/logout", (req, res) => { sessions.delete(tokenOf(req)); res.json({ ok: true }); });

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
app.post("/api/orders", buyer, (req, res) => {   // buyers must be logged in
  const name = text(req.body.name, 40) || req.user.name, phone = text(req.body.phone, 20);
  const lines = Array.isArray(req.body.lines) ? req.body.lines.slice(0, 50) : [];
  if (!/^[0-9+() -]{5,20}$/.test(phone) || !lines.length) return fail(res, 400, "Enter a valid phone number and at least one item");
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
  const order = { id: db.nextOrder++, uid: req.user.id, name, phone, status: "Placed", time: new Date().toISOString(),
    lines: [...want].map(([id, q]) => { const it = db.items.find(x => x.id === id); it.n -= q; return { p: it.p, f: it.f, u: it.u, c: it.c, q }; }) };
  order.total = order.lines.reduce((t, l) => t + l.q * l.c, 0);
  db.orders.push(order); save();
  res.status(201).json({ id: order.id });
});
app.get("/api/orders", seller, (req, res) => res.json(db.orders.slice().reverse()));
app.get("/api/orders/mine", buyer, (req, res) => res.json(db.orders.filter(o => o.uid === req.user.id).reverse()));
app.put("/api/orders/:id/status", seller, (req, res) => {
  const o = db.orders.find(x => x.id === +req.params.id), s = req.body.status;
  const next = { Placed: ["Confirmed", "Cancelled"], Confirmed: ["Ready", "Cancelled"], Ready: ["Collected", "Cancelled"] };
  if (!o) return fail(res, 404, "Order not found");
  if (!(next[o.status] || []).includes(s)) return fail(res, 400, `Cannot change ${o.status} to ${s}`);
  changeStatus(o, s); res.json(o);
});
app.put("/api/orders/:id/cancel", buyer, (req, res) => {   // a buyer cancels their own order while it is still Placed
  const o = db.orders.find(x => x.id === +req.params.id);
  if (!o || o.uid !== req.user.id) return fail(res, 404, "Order not found");
  if (o.status !== "Placed") return fail(res, 400, "Only new orders can be cancelled");
  changeStatus(o, "Cancelled"); res.json(o);
});

app.listen(PORT, () => console.log(`Farmer market running at http://localhost:${PORT}`));
