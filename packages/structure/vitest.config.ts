import { defineConfig } from "vitest/config";

// Most tests run the real checkers over a copied repository, which takes seconds when every
// package's tests share the machine during `pnpm check`.
export default defineConfig({ test: { testTimeout: 60_000 } });
