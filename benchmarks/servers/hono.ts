import { Hono } from 'hono';
import { Database } from 'bun:sqlite';

const db = new Database(':memory:');
db.exec('CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT, email TEXT, age INTEGER)');
for (let i = 1; i <= 100; i++) {
  db.prepare('INSERT INTO users (id, name, email, age) VALUES (?, ?, ?, ?)').run(i, `User ${i}`, `user${i}@example.com`, 20 + (i % 50));
}

const app = new Hono();

app.get('/', (c) => c.json({ message: 'Hello World!' }));

app.get('/health', (c) => c.json({ status: 'ok' }));

app.get('/json', (c) => c.json({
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
}));

app.get('/users/:id', (c) => {
  const id = c.req.param('id');
  return c.json({ id, name: 'User ' + id });
});

app.get('/search', (c) => {
  const q = c.req.query('q');
  const page = c.req.query('page');
  const limit = c.req.query('limit');
  return c.json({
    q,
    page: parseInt(page || '1'),
    limit: parseInt(limit || '10'),
  });
});

app.post('/users', async (c) => {
  const body = await c.req.json();
  return c.json({ id: Date.now(), ...body });
});

const getUserStmt = db.prepare('SELECT * FROM users WHERE id = ?');
const listUsersStmt = db.prepare('SELECT id, name, email, age FROM users LIMIT 50');
const insertUserStmt = db.prepare('INSERT INTO users (name, email, age) VALUES (?, ?, ?)');

// --- advanced scenario payloads (kept byte-identical in every target server) ---
const STREAM_CHUNK = '0123456789abcdef'.repeat(512);
const STREAM_CHUNKS = 8;
// Pre-encode once at module level; every streaming response reuses the same 8KB chunk
// (the Node servers write a pre-built string/buffer too — same amount of work per request).
const STREAM_BYTES = new TextEncoder().encode(STREAM_CHUNK);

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

function summarizeLargeBody(body: any) {
  let total = 0;
  for (const item of body.items) total += item.value;
  return { count: body.items.length, total, ok: true };
}

function createLargeStream(): ReadableStream<Uint8Array> {
  let index = 0;
  return new ReadableStream({
    pull(controller) {
      if (index >= STREAM_CHUNKS) {
        controller.close();
        return;
      }
      controller.enqueue(STREAM_BYTES);
      index++;
    },
  });
}

app.get('/db/users', (c) => c.json(listUsersStmt.all()));
app.post('/db/users', async (c) => {
  const { name, email, age } = await c.req.json();
  const info = insertUserStmt.run(name, email, age);
  return c.json({ id: Number(info.lastInsertRowid), name, email, age });
});
app.get('/db/users/:id', (c) => c.json(getUserStmt.get(Number(c.req.param('id')))));

app.get('/large', (c) => c.json(makeLargeJsonPayload()));
app.post('/large-body', async (c) => {
  const body = await c.req.json();
  return c.json(summarizeLargeBody(body));
});
app.get('/stream', () => new Response(createLargeStream(), {
  status: 200,
  headers: { 'Content-Type': 'text/plain; charset=utf-8' },
}));

const port = Number(process.env.PORT || 3003);
export default {
  port,
  fetch: app.fetch,
};

console.log(`Hono server running on port ${port}`);