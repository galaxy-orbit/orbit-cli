---
'@galaxy-stack/orbit-cli': patch
---

- Refresh the pinned offline fallback ranges to the published completion release: `@galaxy-stack/orbit-core ^0.4.1` (the re-export fix release; `RequestMethod` and `isAppEnhancerToken` are exported from `@galaxy-stack/orbit-core` again from 0.4.1) and `@galaxy-stack/orbit-common ^0.3.0` for new projects, plus `@galaxy-stack/orbit-graphql ^0.1.18`, `@galaxy-stack/orbit-microservices ^0.1.12` and `@galaxy-stack/orbit-microservices-tcp ^0.1.11` for the templates. `orbit migrate` package.json rewrites pin `@galaxy-stack/orbit-core ^0.4.1` / `@galaxy-stack/orbit-common ^0.3.0`.
- Generated scaffold hints and README now say `orbit-core 0.4.1+` for the opt-in global-prefix hint; migrate/analyze documentation notes that `RequestMethod` (re-exported by core from 0.4.1+) and `MiddlewareConsumer`/`NestModule` (type-only from core) map to `@galaxy-stack/orbit-core`. No runtime behaviour change.
