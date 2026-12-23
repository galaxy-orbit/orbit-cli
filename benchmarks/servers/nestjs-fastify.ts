import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter } from '@nestjs/platform-fastify';
import { Controller, Get, Post, Query, Param, Body, Module, StreamableFile } from '@nestjs/common';
import { DatabaseSync } from 'node:sqlite';

const db = new DatabaseSync(':memory:');
db.exec('CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT, email TEXT, age INTEGER)');
for (let i = 1; i <= 100; i++) {
  db.prepare('INSERT INTO users (id, name, email, age) VALUES (?, ?, ?, ?)').run(i, `User ${i}`, `user${i}@example.com`, 20 + (i % 50));
}
const getUserStmt = db.prepare('SELECT * FROM users WHERE id = ?');
const listUsersStmt = db.prepare('SELECT id, name, email, age FROM users LIMIT 50');
const insertUserStmt = db.prepare('INSERT INTO users (name, email, age) VALUES (?, ?, ?)');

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

// NestJS stream helper: StreamableFile streams a Node Readable on both the Express
// and Fastify adapters (same 8 x 8KB chunks as every other server).
import { Readable } from 'node:stream';

function createLargeStream() {
  return new StreamableFile(
    Readable.from(Array.from({ length: STREAM_CHUNKS }, () => STREAM_BUFFER)),
    { type: 'text/plain; charset=utf-8', length: STREAM_CHUNKS * STREAM_CHUNK.length }
  );
}

function makeJsonPayload() {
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

@Controller()
class BenchController {
  @Get()
  hello() {
    return { message: 'Hello World!' };
  }

  @Get('health')
  health() {
    return { status: 'ok' };
  }

  @Get('json')
  json() {
    return makeJsonPayload();
  }

  @Get('users/:id')
  getUser(@Param('id') id) {
    return { id, name: 'User ' + id };
  }

  @Get('search')
  search(@Query('q') q, @Query('page') page, @Query('limit') limit) {
    return { q, page: parseInt(page || '1'), limit: parseInt(limit || '10') };
  }

  @Post('users')
  createUser(@Body() body) {
    return { id: Date.now(), ...body };
  }

  @Get('db/users')
  listUsersFromDb() {
    return listUsersStmt.all();
  }

  @Get('db/users/:id')
  getUserFromDb(@Param('id') id) {
    return getUserStmt.get(Number(id));
  }

  @Post('db/users')
  insertUserToDb(@Body() body) {
    const info = insertUserStmt.run(body.name, body.email, body.age);
    return { id: Number(info.lastInsertRowid), name: body.name, email: body.email, age: body.age };
  }

  @Get('large')
  large() {
    return makeLargeJsonPayload();
  }

  @Post('large-body')
  largeBody(@Body() body) {
    return summarizeLargeBody(body);
  }

  @Get('stream')
  stream() {
    return createLargeStream();
  }
}

@Module({ controllers: [BenchController] })
class AppModule {}

const app = await NestFactory.create(AppModule, new FastifyAdapter({ logger: false }));
const port = Number(process.env.PORT || 3007);
await app.listen(port);
console.log(`NestJS (Fastify) server running on port ${port}`);