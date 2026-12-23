import Fastify from 'fastify';
import { Readable } from 'node:stream';
import { DatabaseSync } from 'node:sqlite';

const db = new DatabaseSync(':memory:');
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

const app = Fastify({ logger: false });

app.get('/', async () => ({ message: 'Hello World!' }));

app.get('/health', async () => ({ status: 'ok' }));

app.get('/json', async () => ({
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

app.get('/users/:id', async (request) => {
  const { id } = request.params;
  return { id, name: 'User ' + id };
});

app.get('/search', async (request) => {
  const { q, page, limit } = request.query;
  return {
    q,
    page: parseInt(page || '1'),
    limit: parseInt(limit || '10'),
  };
});

app.post('/users', async (request) => {
  return { id: Date.now(), ...request.body };
});

app.get('/db/users', async () => listUsersStmt.all());

app.post('/db/users', async (request, reply) => {
  const { name, email, age } = request.body;
  const info = insertUserStmt.run(name, email, age);
  reply.send({ id: Number(info.lastInsertRowid), name, email, age });
});

app.get('/db/users/:id', (request, reply) => {
  reply.send(getUserStmt.get(Number(request.params.id)));
});

app.get('/large', async () => makeLargeJsonPayload());

app.post('/large-body', async (request) => summarizeLargeBody(request.body));

app.get('/stream', (request, reply) => {
  reply.header('Content-Type', 'text/plain; charset=utf-8');
  return reply.send(Readable.from(Array.from({ length: STREAM_CHUNKS }, () => STREAM_BUFFER)));
});

const port = Number(process.env.PORT || 3004);
await app.listen({ port });
console.log(`Fastify server running on port ${port}`);