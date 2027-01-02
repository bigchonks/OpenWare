import { defineConfig } from "vitest/config";

// The assistant at everyday requests, with a real model. Not part of the unit tests: it needs a
// model's key and costs a few cents. See docs/development.md.

export default defineConfig({
	test: {
		root: import.meta.dirname,
		include: ["*.test.ts"],
		setupFiles: ["shell-window.ts"],
		environment: "node",
		testTimeout: 240_000,
		// Each file has one app, whose document is the one model of its process.
		pool: "forks",
		maxWorkers: 2,
		reporters: ["default"],
	},
});
