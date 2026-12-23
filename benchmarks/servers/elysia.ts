import { Elysia } from 'elysia';
import { Database } from 'bun:sqlite';

const db = new Database(':memory:');
db.exec('CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT, email TEXT, age INTEGER)');
for (let i = 1; i <= 100; i++) {
  db.prepare('INSERT INTO users (id, name, email, age) VALUES (?, ?, ?, ?)').run(i, `User ${i}`, `user${i}@example.com`, 20 + (i % 50));
}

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

const app = new Elysia()
  .get('/', () => ({ message: 'Hello World!' }))
  .get('/health', () => ({ status: 'ok' }))
  .get('/json', () => ({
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
  }))
  .get('/users/:id', ({ params }) => ({ id: params.id, name: 'User ' + params.id }))
  .get('/search', ({ query }) => ({
    q: query.q,
    page: parseInt(query.page as string || '1'),
    limit: parseInt(query.limit as string || '10'),
  }))
  .post('/users', ({ body }) => ({ id: Date.now(), ...(body as object) }))
  .get('/db/users', () => listUsersStmt.all())
  .post('/db/users', ({ body }) => {
    const { name, email, age } = body as any;
    const info = insertUserStmt.run(name, email, age);
    return { id: Number(info.lastInsertRowid), name, email, age };
  })
  .get('/db/users/:id', ({ params }) => getUserStmt.get(Number(params.id)))
  .get('/large', () => makeLargeJsonPayload())
  .post('/large-body', ({ body }) => summarizeLargeBody(body))
  .get('/stream', () => new Response(createLargeStream(), {
    status: 200,
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  }))
  .listen(Number(process.env.PORT || 3002));

console.log(`Elysia server running on port ${process.env.PORT || 3002}`);
