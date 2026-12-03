const express = require('express');
const { DatabaseSync } = require('node:sqlite');

const db = new DatabaseSync(process.env.DB_PATH || 'spendlog.db');
db.exec(`CREATE TABLE IF NOT EXISTS expenses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date TEXT NOT NULL,          -- YYYY-MM-DD
  description TEXT NOT NULL,
  category TEXT NOT NULL,
  amount REAL NOT NULL
)`);

const app = express();
app.use(express.json());
app.use(express.static('public'));

const RANGE = `WHERE (? IS NULL OR date >= ?) AND (? IS NULL OR date <= ?)`;
const range = (q) => {
  const s = q.start || null, e = q.end || null;
  return [s, s, e, e];
};

// true only for real calendar dates like 2026-02-28 (rejects 2026-02-31)
const isRealDate = (s) =>
  typeof s === 'string' &&
  /^\d{4}-\d{2}-\d{2}$/.test(s) &&
  new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s;

app.get('/api/expenses', (req, res) => {
  res.json(db.prepare(`SELECT * FROM expenses ${RANGE} ORDER BY date DESC, id DESC`).all(...range(req.query)));
});

app.post('/api/expenses', (req, res) => {
  const { date, description, category, amount } = req.body;
  const amt = Number(amount);
  if (!isRealDate(date)) return res.status(400).json({ error: 'Please enter a valid date.' });
  if (typeof description !== 'string' || !description.trim()) return res.status(400).json({ error: 'Description is required.' });
  if (description.trim().length > 100) return res.status(400).json({ error: 'Description is too long (max 100 characters).' });
  if (typeof category !== 'string' || !category.trim()) return res.status(400).json({ error: 'Category is required.' });
  if (!Number.isFinite(amt) || amt <= 0) return res.status(400).json({ error: 'Amount must be greater than 0.' });

  db.prepare('INSERT INTO expenses (date, description, category, amount) VALUES (?,?,?,?)')
    .run(date, description.trim(), category.trim(), amt);
  res.status(201).json({ ok: true });
});

app.delete('/api/expenses/:id', (req, res) => {
  db.prepare('DELETE FROM expenses WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

app.get('/api/reports', (req, res) => {
  const p = range(req.query);
  const q = (key, order) =>
    db.prepare(`SELECT ${key} AS label, SUM(amount) AS total FROM expenses ${RANGE} GROUP BY label ORDER BY ${order}`).all(...p);
  res.json({
    category: q('category', 'total DESC'),
    daily: q('date', 'label'),
    monthly: q('substr(date,1,7)', 'label'),
  });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`SpendLog running on http://localhost:${PORT}`));