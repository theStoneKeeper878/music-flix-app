const fs = require("fs");
const path = require("path");
const express = require("express");
const cors = require("cors");
const mysql = require("mysql2");
require("dotenv").config();

const app = express();

// -----------------------------
// MIDDLEWARE
// -----------------------------
app.use(
  cors({
    origin: process.env.CORS_ORIGIN || "*",
  })
);

app.use(express.json());

// -----------------------------
// SSL HANDLING FOR AIVEN MYSQL
// -----------------------------

let sslOptions = undefined;

// If running on Render → use DB_CA (base64)
if (process.env.DB_CA) {
  try {
    sslOptions = { ca: Buffer.from(process.env.DB_CA, "base64") };
    console.log("Loaded CA from DB_CA environment variable.");
  } catch (err) {
    console.error("❌ Failed to parse DB_CA:", err);
  }
} else {
  // Local development → read backend/ca.pem if exists
  const caPath = path.join(__dirname, "ca.pem");
  if (fs.existsSync(caPath)) {
    try {
      sslOptions = { ca: fs.readFileSync(caPath) };
      console.log("Loaded local ca.pem file.");
    } catch (err) {
      console.error("❌ Failed to read ca.pem:", err);
    }
  } else {
    console.warn("⚠ No SSL CA found (DB_CA or ca.pem missing).");
  }
}

// -----------------------------
// MYSQL CONNECTION (POOL)
// -----------------------------
const pool = mysql.createPool({
  host: process.env.DB_HOST,
  user: process.env.DB_USER,
  port: Number(process.env.DB_PORT || 3306),
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  ssl: sslOptions,
});

// Promise wrapper
const db = pool.promise();

// Test connection on startup
db.getConnection()
  .then((conn) => {
    console.log("✅ Connected to Aiven MySQL successfully!");
    conn.release();
  })
  .catch((err) => {
    console.error("❌ Database connection FAILED:", err);
  });

// -----------------------------
// ROUTES
// -----------------------------

// Test endpoint
app.get("/", (req, res) => {
  res.json({ message: "Backend is running! 🚀" });
});

// Fetch songs
app.get("/api/songs", async (req, res) => {
  try {
    const [rows] = await db.query(
      "SELECT * FROM songs ORDER BY created_at DESC"
    );
    res.json(rows);
  } catch (err) {
    console.error("❌ Error fetching songs:", err);
    res.status(500).json({ error: err.message });
  }
});

// Add new song
app.post("/api/songs", async (req, res) => {
  const {
    title,
    artist,
    album = null,
    genre = null,
    duration = null,
    image_url = null,
    release_year = null,
  } = req.body;

  if (!title || !artist) {
    return res.status(400).json({ error: "Missing required fields: title or artist." });
  }

  try {
    const [result] = await db.query(
      `INSERT INTO songs (title, artist, album, genre, duration, image_url, release_year)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [title, artist, album, genre, duration, image_url, release_year]
    );

    res.status(201).json({
      id: result.insertId,
      title,
      artist,
      album,
      genre,
      duration,
      image_url,
      release_year,
    });
  } catch (err) {
    console.error("❌ Error inserting song:", err);
    res.status(500).json({ error: err.message });
  }
});

// Delete a song
app.delete("/api/songs/:id", async (req, res) => {
  try {
    const [result] = await db.query("DELETE FROM songs WHERE id = ?", [
      req.params.id,
    ]);

    res.json({ success: result.affectedRows > 0 });
  } catch (err) {
    console.error("❌ Error deleting song:", err);
    res.status(500).json({ error: err.message });
  }
});

// -----------------------------
// START SERVER
// -----------------------------
const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`🚀 Server running on port ${PORT}`));
