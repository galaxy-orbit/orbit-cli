import { Database } from 'bun:sqlite';

// Raw Bun.serve baseline using Bun's native route table (routes: {...}).
// Same schema, seed data, prepared statements and payloads as every other server.

const db = new Database(':memory:');
db.exec('CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT, email TEXT, age INTEGER)');
const seedStmt = db.prepare('INSERT INTO users (id, name, email, age) VALUES (?, ?, ?, ?)');
for (let i = 1; i <= 100; i++) {
  seedStmt.run(i, `User ${i}`, `user${i}@example.com`, 20 + (i % 50));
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

function jsonPayload() {
  return {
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
  };
}

const port = Number(process.env.PORT || 3102);

const routes = {
  '/': () => Response.json({ message: 'Hello World!' }),

  '/health': () => Response.json({ status: 'ok' }),

  '/json': () => Response.json(jsonPayload()),

  '/search': (request: Request) => {
    const url = new URL(request.url);
    return Response.json({
      q: url.searchParams.get('q'),
      page: parseInt(url.searchParams.get('page') || '1'),
      limit: parseInt(url.searchParams.get('limit') || '10'),
    });
  },

  '/users': {
    POST: async (request: Request) => {
      const body = (await request.json()) as Record<string, unknown>;
      return Response.json({ id: Date.now(), ...body });
    },
  },

  '/users/:id': (request: any) => {
    const id = request.params.id;
    return Response.json({ id, name: 'User ' + id });
  },

  '/db/users': {
    GET: () => Response.json(listUsersStmt.all()),
    POST: async (request: Request) => {
      const { name, email, age } = (await request.json()) as any;
      const info = insertUserStmt.run(name, email, age);
      return Response.json({ id: Number(info.lastInsertRowid), name, email, age });
    },
  },

  '/db/users/:id': (request: any) => {
    const id = request.params.id;
    return Response.json(getUserStmt.get(Number(id)));
  },

  '/large': () => Response.json(makeLargeJsonPayload()),

  '/large-body': {
    POST: async (request: Request) => Response.json(summarizeLargeBody(await request.json())),
  },

  '/stream': () => new Response(createLargeStream(), {
    status: 200,
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  }),
};

const server = Bun.serve({
  port,
  routes,
  fetch() {
    return Response.json({ statusCode: 404, message: 'Not Found' }, { status: 404 });
  },
} as any);

console.log(`Raw Bun.serve (routes) server running on port ${server.port}`);
