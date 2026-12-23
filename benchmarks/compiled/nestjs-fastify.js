var __legacyDecorateClassTS = function(decorators, target, key, desc) {
  var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
  if (typeof Reflect === "object" && typeof Reflect.decorate === "function")
    r = Reflect.decorate(decorators, target, key, desc);
  else
    for (var i = decorators.length - 1;i >= 0; i--)
      if (d = decorators[i])
        r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
  return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __legacyDecorateParamTS = (index, decorator) => (target, key) => decorator(target, key, index);
var __legacyMetadataTS = (k, v) => {
  if (typeof Reflect === "object" && typeof Reflect.metadata === "function")
    return Reflect.metadata(k, v);
};

// servers/nestjs-fastify.ts
import"reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { FastifyAdapter } from "@nestjs/platform-fastify";
import { Controller, Get, Post, Query, Param, Body, Module, StreamableFile } from "@nestjs/common";
import { DatabaseSync } from "node:sqlite";
import { Readable } from "node:stream";
var db = new DatabaseSync(":memory:");
db.exec("CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT, email TEXT, age INTEGER)");
for (let i = 1;i <= 100; i++) {
  db.prepare("INSERT INTO users (id, name, email, age) VALUES (?, ?, ?, ?)").run(i, `User ${i}`, `user${i}@example.com`, 20 + i % 50);
}
var getUserStmt = db.prepare("SELECT * FROM users WHERE id = ?");
var listUsersStmt = db.prepare("SELECT id, name, email, age FROM users LIMIT 50");
var insertUserStmt = db.prepare("INSERT INTO users (name, email, age) VALUES (?, ?, ?)");
var STREAM_CHUNK = "0123456789abcdef".repeat(512);
var STREAM_CHUNKS = 8;
var STREAM_BUFFER = Buffer.from(STREAM_CHUNK);
function makeLargeJsonPayload() {
  const items = [];
  for (let i = 0;i < 250; i++) {
    items.push({
      id: i + 1,
      name: "Item " + (i + 1),
      email: "item" + (i + 1) + "@example.com",
      active: i % 2 === 0,
      score: i * 37 % 100,
      tags: ["alpha", i % 3 === 0 ? "even" : "odd", "group-" + i % 10],
      meta: { created: "2024-01-01T00:00:00.000Z", nested: { a: i, b: "x".repeat(16) } }
    });
  }
  return { summary: { count: 250, ok: true, version: "1.0" }, items };
}
function summarizeLargeBody(body) {
  let total = 0;
  for (const item of body.items)
    total += item.value;
  return { count: body.items.length, total, ok: true };
}
function createLargeStream() {
  return new StreamableFile(Readable.from(Array.from({ length: STREAM_CHUNKS }, () => STREAM_BUFFER)), { type: "text/plain; charset=utf-8", length: STREAM_CHUNKS * STREAM_CHUNK.length });
}
function makeJsonPayload() {
  return {
    id: 1,
    name: "John Doe",
    email: "john@example.com",
    age: 30,
    address: {
      street: "123 Main St",
      city: "New York",
      country: "USA",
      zip: "10001"
    },
    tags: ["developer", "typescript", "bun"],
    createdAt: new Date().toISOString(),
    metadata: {
      lastLogin: new Date().toISOString(),
      loginCount: 42,
      preferences: {
        theme: "dark",
        notifications: true
      }
    }
  };
}

class BenchController {
  hello() {
    return { message: "Hello World!" };
  }
  health() {
    return { status: "ok" };
  }
  json() {
    return makeJsonPayload();
  }
  getUser(id) {
    return { id, name: "User " + id };
  }
  search(q, page, limit) {
    return { q, page: parseInt(page || "1"), limit: parseInt(limit || "10") };
  }
  createUser(body) {
    return { id: Date.now(), ...body };
  }
  listUsersFromDb() {
    return listUsersStmt.all();
  }
  getUserFromDb(id) {
    return getUserStmt.get(Number(id));
  }
  insertUserToDb(body) {
    const info = insertUserStmt.run(body.name, body.email, body.age);
    return { id: Number(info.lastInsertRowid), name: body.name, email: body.email, age: body.age };
  }
  large() {
    return makeLargeJsonPayload();
  }
  largeBody(body) {
    return summarizeLargeBody(body);
  }
  stream() {
    return createLargeStream();
  }
}
__legacyDecorateClassTS([
  Get(),
  __legacyMetadataTS("design:type", Function),
  __legacyMetadataTS("design:paramtypes", []),
  __legacyMetadataTS("design:returntype", undefined)
], BenchController.prototype, "hello", null);
__legacyDecorateClassTS([
  Get("health"),
  __legacyMetadataTS("design:type", Function),
  __legacyMetadataTS("design:paramtypes", []),
  __legacyMetadataTS("design:returntype", undefined)
], BenchController.prototype, "health", null);
__legacyDecorateClassTS([
  Get("json"),
  __legacyMetadataTS("design:type", Function),
  __legacyMetadataTS("design:paramtypes", []),
  __legacyMetadataTS("design:returntype", undefined)
], BenchController.prototype, "json", null);
__legacyDecorateClassTS([
  Get("users/:id"),
  __legacyDecorateParamTS(0, Param("id")),
  __legacyMetadataTS("design:type", Function),
  __legacyMetadataTS("design:paramtypes", [
    Object
  ]),
  __legacyMetadataTS("design:returntype", undefined)
], BenchController.prototype, "getUser", null);
__legacyDecorateClassTS([
  Get("search"),
  __legacyDecorateParamTS(0, Query("q")),
  __legacyDecorateParamTS(1, Query("page")),
  __legacyDecorateParamTS(2, Query("limit")),
  __legacyMetadataTS("design:type", Function),
  __legacyMetadataTS("design:paramtypes", [
    Object,
    Object,
    Object
  ]),
  __legacyMetadataTS("design:returntype", undefined)
], BenchController.prototype, "search", null);
__legacyDecorateClassTS([
  Post("users"),
  __legacyDecorateParamTS(0, Body()),
  __legacyMetadataTS("design:type", Function),
  __legacyMetadataTS("design:paramtypes", [
    Object
  ]),
  __legacyMetadataTS("design:returntype", undefined)
], BenchController.prototype, "createUser", null);
__legacyDecorateClassTS([
  Get("db/users"),
  __legacyMetadataTS("design:type", Function),
  __legacyMetadataTS("design:paramtypes", []),
  __legacyMetadataTS("design:returntype", undefined)
], BenchController.prototype, "listUsersFromDb", null);
__legacyDecorateClassTS([
  Get("db/users/:id"),
  __legacyDecorateParamTS(0, Param("id")),
  __legacyMetadataTS("design:type", Function),
  __legacyMetadataTS("design:paramtypes", [
    Object
  ]),
  __legacyMetadataTS("design:returntype", undefined)
], BenchController.prototype, "getUserFromDb", null);
__legacyDecorateClassTS([
  Post("db/users"),
  __legacyDecorateParamTS(0, Body()),
  __legacyMetadataTS("design:type", Function),
  __legacyMetadataTS("design:paramtypes", [
    Object
  ]),
  __legacyMetadataTS("design:returntype", undefined)
], BenchController.prototype, "insertUserToDb", null);
__legacyDecorateClassTS([
  Get("large"),
  __legacyMetadataTS("design:type", Function),
  __legacyMetadataTS("design:paramtypes", []),
  __legacyMetadataTS("design:returntype", undefined)
], BenchController.prototype, "large", null);
__legacyDecorateClassTS([
  Post("large-body"),
  __legacyDecorateParamTS(0, Body()),
  __legacyMetadataTS("design:type", Function),
  __legacyMetadataTS("design:paramtypes", [
    Object
  ]),
  __legacyMetadataTS("design:returntype", undefined)
], BenchController.prototype, "largeBody", null);
__legacyDecorateClassTS([
  Get("stream"),
  __legacyMetadataTS("design:type", Function),
  __legacyMetadataTS("design:paramtypes", []),
  __legacyMetadataTS("design:returntype", undefined)
], BenchController.prototype, "stream", null);
BenchController = __legacyDecorateClassTS([
  Controller()
], BenchController);

class AppModule {
}
AppModule = __legacyDecorateClassTS([
  Module({ controllers: [BenchController] })
], AppModule);
var app = await NestFactory.create(AppModule, new FastifyAdapter({ logger: false }));
var port = Number(process.env.PORT || 3007);
await app.listen(port);
console.log(`NestJS (Fastify) server running on port ${port}`);
