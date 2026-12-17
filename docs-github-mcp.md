# MCP & Skills for AI Agents

Orbit ships a **stdio MCP server** (`@galaxy-stack/orbit-mcp`) and a portable **skill file**
(`skills/orbit-framework/SKILL.md`) so AI coding agents (Claude, Cursor, Codex...) can work
directly with Orbit apps. The server has zero runtime dependencies and runs under Bun or Node >= 18.

## Connect (stdio)

Add to your agent's MCP config:

```json
{
  "mcpServers": {
    "orbit": {
      "command": "npx",
      "args": ["-y", "@galaxy-stack/orbit-mcp"]
    }
  }
}
```

`bunx @galaxy-stack/orbit-mcp` works too. There is no hosted HTTP URL — the server speaks
newline-delimited JSON-RPC 2.0 over stdio (MCP protocol `2025-03-26`), with zero runtime
dependencies (Bun or Node >= 18).

Run from a checkout with `bun run src/server.ts` (no build step), or `bun run build` and then
`node dist/cli.js`. `dist/` is a build artifact and is not committed; the published npm package
and the `orbit-mcp.mcpb` bundle include a built `dist/cli.js`.

## Tools

| Tool | Description |
|---|---|
| `orbit_knowledge_topics` | List framework knowledge topics and section ids |
| `orbit_knowledge_read` | Read `{ id }`, `{ id, section }`, `{ section }` alias or `{ symbol }` |
| `orbit_scaffold_module` | Generate a feature module (controller with Zod validation, service, optional service + controller tests) |
| `orbit_scaffold_graphql` | Generate a GraphQL resolver, object/input types and module wiring |
| `orbit_security_review` | Run a static security checklist against pasted source |
| `orbit_environment` | Compare installed `@galaxy-stack/orbit-*` versions with the generated API surface and name the exact version delta |
| `orbit_recipe` | Return one verified wiring recipe for a concrete task |

Resources are exposed as `orbit://knowledge/<id>`; prompts are `build_orbit_feature`,
`harden_graphql_api` and `migrate_from_nestjs` (missing required prompt arguments return
JSON-RPC `-32602`). `orbit_knowledge_read` accepts `{ id }`, `{ id, section }`, `{ section }`
(alias or cross-topic) and `{ symbol }`; `orbit_recipe` accepts a task id or a short phrase.

The server is also usable from a checkout as a library: `handleRequest`, `serveStdio`,
`TOOLS`, `executeTool`, `KNOWLEDGE`, `getKnowledge`, `PROTOCOL_VERSION`, `SERVER_INFO` are
exported from `@galaxy-stack/orbit-mcp`.

## Skills (portable)

Copy `skills/orbit-framework/SKILL.md` from the [`@galaxy-stack/orbit-mcp`](https://www.npmjs.com/package/@galaxy-stack/orbit-mcp)
package (also in the [orbit-mcp repository](https://github.com/galaxy-orbit/orbit-mcp)) into your
agent's skills directory. The skill routes agents to the MCP tools and states the
rules that declarations do not carry.
