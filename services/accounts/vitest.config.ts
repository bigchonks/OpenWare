import { defineConfig } from "vitest/config";

export default defineConfig({
	test: {
		globalSetup: ["test/postgres-setup.ts"],
		hookTimeout: 60_000,
	},
});
