import { defineConfig, devices } from "@playwright/test";

// Run with `pnpm e2e`, which builds the shell with the security fixtures first.
const env = { SUITE_TEST_TOOLS: "1" };

export default defineConfig({
	testMatch: [
		"tools/*/tests/e2e/**/*.spec.ts",
		"tests/security/**/*.spec.ts",
		"tests/accessibility/**/*.spec.ts",
	],
	fullyParallel: true,
	forbidOnly: Boolean(process.env.CI),
	retries: process.env.CI ? 1 : 0,
	reporter: process.env.CI ? [["github"], ["list"]] : "list",
	use: {
		baseURL: "http://app.localhost:4173",
		trace: "retain-on-failure",
	},
	projects: [
		{ name: "chromium", use: { ...devices["Desktop Chrome"] } },
		{ name: "firefox", use: { ...devices["Desktop Firefox"] } },
		{ name: "webkit", use: { ...devices["Desktop Safari"] } },
	],
	webServer: [
		{
			command: "pnpm --filter @suite/shell preview",
			url: "http://127.0.0.1:4173",
			env,
			reuseExistingServer: !process.env.CI,
		},
		{
			command: "node apps/shell/server/tools-server.ts --fixtures",
			url: "http://127.0.0.1:4174/health",
			env,
			reuseExistingServer: !process.env.CI,
		},
		{
			command: "node tests/security/sink-server.ts",
			url: "http://127.0.0.1:4175/health",
			reuseExistingServer: !process.env.CI,
		},
	],
});
