import { defineConfig, devices } from "@playwright/test";

// Used by subnet/e2e/test_platform.py against the platform it runs beside a local chain. No web
// server: the stack is already running.
export default defineConfig({
	testDir: ".",
	testMatch: ["released-build.spec.ts"],
	workers: 1,
	retries: 0,
	reporter: "line",
	use: {
		...devices["Desktop Chrome"],
		baseURL: process.env.OPENWARE_SHELL_URL ?? "http://staging.app.localhost:4173",
	},
});
