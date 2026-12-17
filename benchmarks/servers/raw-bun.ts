import { Database } from 'bun:sqlite';

// Raw Bun.serve baseline: single fetch handler, manual routing, no framework.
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

function json(data: unknown, status = 200): Response {
  return Response.json(data, { status });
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

const port = Number(process.env.PORT || 3101);

const server = Bun.serve({
  port,
  async fetch(request: Request): Promise<Response> {
    const method = request.method;
    const url = new URL(request.url);
    const pathname = url.pathname;

    if (method === 'GET') {
      if (pathname === '/') return json({ message: 'Hello World!' });
      if (pathname === '/health') return json({ status: 'ok' });
      if (pathname === '/json') return json(jsonPayload());

      if (pathname === '/search') {
        const q = url.searchParams.get('q');
        return json({
          q,
          page: parseInt(url.searchParams.get('page') || '1'),
          limit: parseInt(url.searchParams.get('limit') || '10'),
        });
      }

      if (pathname === '/db/users') {
        return json(listUsersStmt.all());
      }

      if (pathname.startsWith('/db/users/')) {
        const id = pathname.slice('/db/users/'.length);
        return json(getUserStmt.get(Number(id)));
      }

      if (pathname.startsWith('/users/')) {
        const id = pathname.slice('/users/'.length);
        return json({ id, name: 'User ' + id });
      }
    } else if (method === 'POST') {
      if (pathname === '/users') {
        const body = (await request.json()) as Record<string, unknown>;
        return json({ id: Date.now(), ...body });
      }

      if (pathname === '/db/users') {
        const { name, email, age } = (await request.json()) as any;
        const info = insertUserStmt.run(name, email, age);
        return json({ id: Number(info.lastInsertRowid), name, email, age });
      }
    }

    return json({ statusCode: 404, message: 'Not Found' }, 404);
  },
});

console.log(`Raw Bun.serve (fetch) server running on port ${server.port}`);
