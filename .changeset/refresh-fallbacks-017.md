---
'@galaxy-stack/orbit-cli': patch
---

- Refresh the pinned offline fallback ranges to the current published lines: `@galaxy-stack/orbit-core ^0.3.1` and `@galaxy-stack/orbit-graphql ^0.1.17` (the registry lookup still wins when reachable; these only apply offline or when the registry is unreachable).
- GraphQL template and resource resolver comment now mentions that `@UseGuards()`/`@Throttle()` run for GraphQL resolver fields from `orbit-graphql` 0.1.17 (with `APP_GUARD` wiring), so scaffolded resolvers point at the built-in auth/throttler path.
