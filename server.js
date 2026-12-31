const express = require("express");
const cors = require("cors");
const path = require("path");
const crypto = require("crypto");
const sqlite3 = require("sqlite3").verbose();

const app = express();
const PORT = process.env.PORT || 4000;

app.use(cors());
app.use(express.json({ limit: "5mb" }));
app.use(express.static(path.join(__dirname, "public")));

const db = new sqlite3.Database(path.join(__dirname, "gunaso.db"));

function hashPassword(password, salt) {
  return crypto.createHash("sha256").update(`${salt}:${password}`).digest("hex");
}

db.serialize(() => {
  db.run(`CREATE TABLE IF NOT EXISTS admins (
    username TEXT PRIMARY KEY, salt TEXT NOT NULL, hash TEXT NOT NULL, created_at TEXT NOT NULL
  )`);
  db.run(`CREATE TABLE IF NOT EXISTS staff (
    id INTEGER PRIMARY KEY, name TEXT NOT NULL, role TEXT NOT NULL
  )`);
  db.run(`CREATE TABLE IF NOT EXISTS complaints (
    id TEXT PRIMARY KEY, center TEXT NOT NULL, fuse_area TEXT NOT NULL,
    date TEXT NOT NULL, received_time TEXT NOT NULL, completed_date TEXT, completed_time TEXT,
    name TEXT NOT NULL, scno TEXT, phone TEXT NOT NULL, address TEXT NOT NULL,
    feeder TEXT, dtr TEXT, type TEXT NOT NULL, priority TEXT NOT NULL,
    worker_name TEXT NOT NULL, worker_post TEXT NOT NULL, description TEXT NOT NULL,
    status TEXT NOT NULL, updates_json TEXT NOT NULL DEFAULT "[]", created_at TEXT NOT NULL
  )`);
  db.get("SELECT COUNT(*) AS cnt FROM admins", (err, row) => {
    if (!err && row && row.cnt === 0) {
      const salt = "nea_palpa_salt";
      const hash = hashPassword("admin123", salt);
      db.run("INSERT INTO admins (username, salt, hash, created_at) VALUES (?, ?, ?, ?)",
        ["admin", salt, hash, new Date().toLocaleDateString()]);
    }
  });
});

const runAsync = (sql, p=[]) => new Promise((res, rej) => db.run(sql, p, function(e){ e ? rej(e) : res(this); }));
const allAsync = (sql, p=[]) => new Promise((res, rej) => db.all(sql, p, (e, r) => e ? rej(e) : res(r)));
const getAsync = (sql, p=[]) => new Promise((res, rej) => db.get(sql, p, (e, r) => e ? rej(e) : res(r)));

app.post("/api/auth/login", async (req, res) => {
  try {
    const { username, password } = req.body || {};
    const acc = await getAsync("SELECT * FROM admins WHERE username = ?", [String(username || "").trim()]);
    if (!acc) return res.status(401).json({ error: "Admin ID मिलेन।" });
    if (hashPassword(String(password || ""), acc.salt) !== acc.hash) return res.status(401).json({ error: "Password मिलेन।" });
    res.json({ ok: true, username: acc.username });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get("/api/admins", async (req, res) => {
  try { res.json(await allAsync("SELECT username, created_at AS createdAt FROM admins ORDER BY username")); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

app.post("/api/admins", async (req, res) => {
  try {
    const { username, password } = req.body || {};
    const u = String(username || "").trim(), p = String(password || "");
    if (!u || p.length < 6) return res.status(400).json({ error: "Admin ID र कम्तीमा ६ अक्षरको Password चाहिन्छ।" });
    const salt = crypto.randomUUID(), hash = hashPassword(p, salt), createdAt = new Date().toLocaleDateString();
    await runAsync(`INSERT INTO admins (username, salt, hash, created_at) VALUES (?, ?, ?, ?)
      ON CONFLICT(username) DO UPDATE SET salt = excluded.salt, hash = excluded.hash`, [u, salt, hash, createdAt]);
    res.status(201).json({ username: u, createdAt });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.delete("/api/admins/:username", async (req, res) => {
  try {
    const c = await getAsync("SELECT COUNT(*) AS cnt FROM admins");
    if (c.cnt <= 1) return res.status(400).json({ error: "कम्तीमा एउटा Admin खाता बाँकी रहनुपर्छ।" });
    await runAsync("DELETE FROM admins WHERE username = ?", [req.params.username]);
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get("/api/staff", async (req, res) => {
  try { res.json(await allAsync("SELECT id, name, role FROM staff ORDER BY id DESC")); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

app.post("/api/staff", async (req, res) => {
  try {
    const id = Date.now(), { name, role } = req.body || {};
    if (!name || !role) return res.status(400).json({ error: "नाम र पद अनिवार्य छ।" });
    await runAsync("INSERT INTO staff (id, name, role) VALUES (?, ?, ?)", [id, name.trim(), role.trim()]);
    res.status(201).json({ id, name: name.trim(), role: role.trim() });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.delete("/api/staff/:id", async (req, res) => {
  try { await runAsync("DELETE FROM staff WHERE id = ?", [Number(req.params.id)]); res.json({ ok: true }); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

app.get("/api/complaints", async (req, res) => {
  try {
    const rows = await allAsync("SELECT * FROM complaints ORDER BY created_at DESC");
    res.json(rows.map(r => ({
      id: r.id, center: r.center, fuseArea: r.fuse_area, date: r.date, receivedTime: r.received_time,
      completedDate: r.completed_date || "", completedTime: r.completed_time || "", name: r.name,
      scno: r.scno || "", phone: r.phone, address: r.address, feeder: r.feeder || "", dtr: r.dtr || "",
      type: r.type, priority: r.priority, workerName: r.worker_name, workerPost: r.worker_post,
      description: r.description, status: r.status, updates: JSON.parse(r.updates_json || "[]")
    })));
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post("/api/complaints", async (req, res) => {
  try {
    const c = req.body || {};
    await runAsync(`INSERT INTO complaints (
      id, center, fuse_area, date, received_time, completed_date, completed_time,
      name, scno, phone, address, feeder, dtr, type, priority,
      worker_name, worker_post, description, status, updates_json, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [
      c.id, c.center, c.fuseArea, c.date, c.receivedTime, c.completedDate || "", c.completedTime || "",
      c.name, c.scno || "", c.phone, c.address, c.feeder || "", c.dtr || "", c.type, c.priority,
      c.workerName, c.workerPost, c.description, c.status || "नयाँ", JSON.stringify(c.updates || []), new Date().toISOString()
    ]);
    res.status(201).json(c);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.put("/api/complaints/:id", async (req, res) => {
  try {
    const c = req.body || {};
    await runAsync(`UPDATE complaints SET name=?, phone=?, address=?, type=?, description=?, status=?, worker_name=?, worker_post=?, completed_date=?, completed_time=?, updates_json=? WHERE id=?`, [
      c.name, c.phone, c.address, c.type, c.description,
      c.status, c.workerName, c.workerPost, c.completedDate || "", c.completedTime || "", JSON.stringify(c.updates || []), req.params.id
    ]);
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});


app.get("/api/export.csv", async (req, res) => {
  try {
    const rows = await allAsync("SELECT * FROM complaints ORDER BY created_at DESC");
    const headers = [
      "Gunaso No", "Center", "Fuse Area", "Received Date", "Received Time",
      "Completed Date", "Completed Time", "Consumer Name", "SC No", "Phone",
      "Address", "Feeder", "DTR", "Type", "Priority", "Worker Name", "Worker Post",
      "Status", "Description", "Latest Work Detail", "All Work Updates"
    ];
    const escCsv = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const lines = [headers.map(escCsv).join(",")];
    for (const r of rows) {
      let ups = [];
      try { ups = JSON.parse(r.updates_json || "[]"); } catch { ups = []; }
      const latest = ups.length ? (ups[ups.length - 1].note || "") : "";
      const history = ups.length
        ? ups.map((u, i) => `${i + 1}. [${u.date || ""}] ${u.status || ""}: ${u.note || ""}`).join(" | ")
        : (r.description || "");
      const line = [
        r.id, r.center, r.fuse_area, r.date, r.received_time,
        r.completed_date || "", r.completed_time || "", r.name, r.scno || "", r.phone,
        r.address, r.feeder || "", r.dtr || "", r.type, r.priority,
        r.worker_name, r.worker_post, r.status, r.description, latest, history
      ];
      lines.push(line.map(escCsv).join(","));
    }
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="Palpa_NEA_Gunaso_Report.csv"');
    res.send("\uFEFF" + lines.join("\n"));
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.listen(PORT, "0.0.0.0", () => console.log(`NEA Gunaso PWA Server running at http://0.0.0.0:${PORT}`));
