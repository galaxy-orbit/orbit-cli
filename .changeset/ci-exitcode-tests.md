---
'@galaxy-stack/orbit-cli': patch
---

- Fix test suite exit code under Bun: `process.exitCode` is sticky when reset to `undefined` (Bun keeps the previous value), so tests exercising failure paths leaked exit code 1 into `bun test src`. Failure-path tests now assert the exit code and reset it to `prev ?? 0`; `generate.test.ts` asserts the unknown-schematic failure explicitly. CI `bun test src` now exits 0.
