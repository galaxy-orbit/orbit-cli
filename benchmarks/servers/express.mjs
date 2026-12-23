import express from 'express';

import { DatabaseSync } from 'node:sqlite';

// --- advanced scenario payloads (kept byte-identical in every target server) ---
const STREAM_CHUNK = '0123456789abcdef'.repeat(512);
const STREAM_CHUNKS = 8;
// Build the 8KB chunk once; every streaming response writes it 8 times (same work
// as the Bun servers, which enqueue a pre-encoded Uint8Array).
const STREAM_BUFFER = Buffer.from(STREAM_CHUNK);

function makeLargeJsonPayload() {
  const items = [];
  for (let i = 0; i < 250; i++) {
    items.push({
      id: i + 1,
      name: 'Item ' + (i + 1),
      email: 'item' + (i + 1) + '@example.com',
      active: i % 2 === 0,
      score: (i * 37) % 100,
      tags: ['alpha', i % 3 === 0 ? 'even' : 'odd', 'group-' + (i % 10)],
      meta: { created: '2024-01-01T00:00:00.000Z', nested: { a: i, b: 'x'.repeat(16) } },
    });
  }
  return { summary: { count: 250, ok: true, version: '1.0' }, items };
}

function summarizeLargeBody(body) {
  let total = 0;
  for (const item of body.items) total += item.value;
  return { count: body.items.length, total, ok: true };
}


const db = new DatabaseSync(':memory:');
db.exec('CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT, email TEXT, age INTEGER)');
for (let i = 1; i <= 100; i++) {
  db.prepare('INSERT INTO users (id, name, email, age) VALUES (?, ?, ?, ?)').run(i, `User ${i}`, `user${i}@example.com`, 20 + (i % 50));
}

const getUserStmt = db.prepare('SELECT * FROM users WHERE id = ?');
const listUsersStmt = db.prepare('SELECT id, name, email, age FROM users LIMIT 50');
const insertUserStmt = db.prepare('INSERT INTO users (name, email, age) VALUES (?, ?, ?)');

const app = express();
app.use(express.json());

app.get('/', (req, res) => {
  res.json({ message: 'Hello World!' });
});

app.get('/health', (req, res) => {
  res.json({ status: 'ok' });
});

app.get('/json', (req, res) => {
  res.json({
    id: 1,
    name: 'John Doe',
    email: 'john@example.com',
    age: 30,
    address: {
      street: '123 Main St',
      city: 'New York',
      country: 'USA',
      zip: '10001',
    },
    tags: ['developer', 'typescript', 'bun'],
    createdAt: new Date().toISOString(),
    metadata: {
      lastLogin: new Date().toISOString(),
      loginCount: 42,
      preferences: {
        theme: 'dark',
        notifications: true,
      },
    },
  });
});

app.get('/users/:id', (req, res) => {
  const { id } = req.params;
  res.json({ id, name: 'User ' + id });
});

app.get('/search', (req, res) => {
  const { q, page, limit } = req.query;
  res.json({
    q,
    page: parseInt(page || '1'),
    limit: parseInt(limit || '10'),
  });
});

app.post('/users', (req, res) => {
  res.json({ id: Date.now(), ...req.body });
});

app.get('/db/users', (req, res) => {
  res.json(listUsersStmt.all());
});

app.post('/db/users', (req, res) => {
  const { name, email, age } = req.body;
  const info = insertUserStmt.run(name, email, age);
  res.json({ id: Number(info.lastInsertRowid), name, email, age });
});

app.get('/db/users/:id', (req, res) => {
  res.json(getUserStmt.get(Number(req.params.id)));
});

app.get('/large', (req, res) => {
  res.json(makeLargeJsonPayload());
});

app.post('/large-body', (req, res) => {
  res.json(summarizeLargeBody(req.body));
});

app.get('/stream', (req, res) => {
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  for (let i = 0; i < STREAM_CHUNKS; i++) res.write(STREAM_BUFFER);
  res.end();
});

const port = Number(process.env.PORT || 3005);
app.listen(port, () => {
  console.log(`Express server running on port ${port}`);
});