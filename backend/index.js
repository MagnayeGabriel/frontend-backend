require("dotenv").config();
const express = require("express");
const cors = require("cors");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const multer = require("multer");
const path = require("path");
const fs = require("fs");

const db = require("./db");
const auth = require("./auth");

const app = express();
app.use(cors());
app.use(express.json());

const UPLOAD_DIR = path.join(__dirname, "uploads");
if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR);

app.use("/uploads", express.static(UPLOAD_DIR));

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOAD_DIR),
  filename: (req, file, cb) => {
    const unique = Date.now() + "-" + Math.round(Math.random() * 1e9);
    cb(null, unique + "-" + file.originalname);
  }
});
const upload = multer({ storage });

// Register
app.post("/api/register", async (req, res) => {
  try {
    const { name, email, password } = req.body;

    const [exist] = await db.query("SELECT id FROM users WHERE email = ?", [email]);
    if (exist.length) return res.status(400).json({ message: "Email exists" });

    const hashed = await bcrypt.hash(password, 10);
    await db.query("INSERT INTO users (name, email, password) VALUES (?, ?, ?)", [
      name, email, hashed
    ]);

    res.json({ message: "Registration success" });
  } catch (err) {
    res.status(500).json({ message: "Server error" });
  }
});

// Login
app.post("/api/login", async (req, res) => {
  try {
    const { email, password } = req.body;
    const [rows] = await db.query("SELECT id, password FROM users WHERE email=?", [email]);
    if (!rows.length) return res.status(400).json({ message: "Invalid credentials" });

    const user = rows[0];
    const valid = await bcrypt.compare(password, user.password);
    if (!valid) return res.status(400).json({ message: "Invalid credentials" });

    const token = jwt.sign({ id: user.id }, process.env.JWT_SECRET, { expiresIn: "7d" });
    res.json({ token });
  } catch {
    res.status(500).json({ message: "Server error" });
  }
});

// Get profile
app.get("/api/me", auth, async (req, res) => {
  const [rows] = await db.query(
    "SELECT id, name, email, profile_image FROM users WHERE id=?",
    [req.user.id]
  );
  res.json(rows[0]);
});

// Update profile
app.put("/api/me", auth, upload.single("profile"), async (req, res) => {
  const updates = [];
  const params = [];

  if (req.body.name) { updates.push("name=?"); params.push(req.body.name); }
  if (req.body.email) { updates.push("email=?"); params.push(req.body.email); }
  if (req.body.password) {
    updates.push("password=?");
    params.push(await bcrypt.hash(req.body.password, 10));
  }
  if (req.file) {
    updates.push("profile_image=?");
    params.push("/uploads/" + req.file.filename);
  }

  params.push(req.user.id);
  await db.query(`UPDATE users SET ${updates.join(", ")} WHERE id=?`, params);
  res.json({ message: "Profile updated" });
});

// Items CRUD
app.post("/api/items", auth, upload.single("image"), async (req, res) => {
  const image = req.file ? "/uploads/" + req.file.filename : null;
  await db.query("INSERT INTO items (name, image) VALUES (?, ?)", [req.body.name, image]);
  res.json({ message: "Item created" });
});

app.get("/api/items", auth, async (_, res) => {
  const [rows] = await db.query("SELECT * FROM items ORDER BY id DESC");
  res.json(rows);
});

app.put("/api/items/:id", auth, upload.single("image"), async (req, res) => {
  if (req.file) {
    await db.query(
      "UPDATE items SET name=?, image=? WHERE id=?",
      [req.body.name, "/uploads/" + req.file.filename, req.params.id]
    );
  } else {
    await db.query("UPDATE items SET name=? WHERE id=?", [req.body.name, req.params.id]);
  }
  res.json({ message: "Item updated" });
});

app.delete("/api/items/:id", auth, async (req, res) => {
  await db.query("DELETE FROM items WHERE id=?", [req.params.id]);
  res.json({ message: "Item deleted" });
});

app.listen(process.env.PORT || 5000, () =>
  console.log("Backend running on port", process.env.PORT || 5000)
);
