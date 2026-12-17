import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';

// Raw node:http baseline: single request handler, manual routing, no framework.
// Same schema, seed data, prepared statements and payloads as every other server.

const db = new DatabaseSync(':memory:');
db.exec('CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT, email TEXT, age INTEGER)');
const seedStmt = db.prepare('INSERT INTO users (id, name, email, age) VALUES (?, ?, ?, ?)');
for (let i = 1; i <= 100; i++) {
  seedStmt.run(i, `User ${i}`, `user${i}@example.com`, 20 + (i % 50));
}

const getUserStmt = db.prepare('SELECT * FROM users WHERE id = ?');
const listUsersStmt = db.prepare('SELECT id, name, email, age FROM users LIMIT 50');
const insertUserStmt = db.prepare('INSERT INTO users (name, email, age) VALUES (?, ?, ?)');

function json(res, status, data) {
  // node:sqlite .get() returns undefined when no row matches (bun:sqlite returns null).
  // Serialise both as JSON null so missing rows behave identically across servers.
  const body = JSON.stringify(data ?? null);
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.setEncoding('utf8');
    req.on('data', (chunk) => {
      raw += chunk;
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch (error) {
        reject(error);
      }
    });
    req.on('error', reject);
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

const port = Number(process.env.PORT || 3103);

const server = http.createServer(async (req, res) => {
  try {
    const method = req.method;
    const url = new URL(req.url || '/', 'http://localhost');
    const pathname = url.pathname;

    if (method === 'GET') {
      if (pathname === '/') return json(res, 200, { message: 'Hello World!' });
      if (pathname === '/health') return json(res, 200, { status: 'ok' });
      if (pathname === '/json') return json(res, 200, jsonPayload());

      if (pathname === '/search') {
        const q = url.searchParams.get('q');
        return json(res, 200, {
          q,
          page: parseInt(url.searchParams.get('page') || '1'),
          limit: parseInt(url.searchParams.get('limit') || '10'),
        });
      }

      if (pathname === '/db/users') {
        return json(res, 200, listUsersStmt.all());
      }

      if (pathname.startsWith('/db/users/')) {
        const id = pathname.slice('/db/users/'.length);
        return json(res, 200, getUserStmt.get(Number(id)));
      }

      if (pathname.startsWith('/users/')) {
        const id = pathname.slice('/users/'.length);
        return json(res, 200, { id, name: 'User ' + id });
      }
    } else if (method === 'POST') {
      if (pathname === '/users') {
        const body = await readJson(req);
        return json(res, 200, { id: Date.now(), ...body });
      }

      if (pathname === '/db/users') {
        const { name, email, age } = await readJson(req);
        const info = insertUserStmt.run(name, email, age);
        return json(res, 200, { id: Number(info.lastInsertRowid), name, email, age });
      }
    }

    return json(res, 404, { statusCode: 404, message: 'Not Found' });
  } catch (error) {
    console.error('Request error:', error);
    if (!res.headersSent) {
      json(res, 500, { statusCode: 500, message: 'Internal Server Error' });
    } else {
      res.end();
    }
  }
});

server.listen(port, () => {
  console.log(`Raw node:http server running on port ${port}`);
});
