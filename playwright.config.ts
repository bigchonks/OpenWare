import { defineConfig, devices } from "@playwright/test";

// Run with `pnpm e2e`, which builds everything first. The shell and tools are served by the site and
// tools Workers under Cloudflare's local runtime, from a fresh store seeded with the working tree's
// builds and the security fixtures.
const env = { SUITE_TEST_TOOLS: "1" };
const STACK = "node services/platform/src/local/stack.ts --publish --fresh";

export default defineConfig({
	testMatch: [
		"tools/*/tests/e2e/**/*.spec.ts",
		"tests/security/**/*.spec.ts",
		"tests/accessibility/**/*.spec.ts",
		"tests/platform/**/*.spec.ts",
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
			command: `${STACK} --state services/platform/.wrangler/e2e-state`,
			url: "http://127.0.0.1:4174/health",
			env,
			reuseExistingServer: !process.env.CI,
			timeout: 120_000,
		},
		{
			command: "node tests/security/sink-server.ts",
			url: "http://127.0.0.1:4175/health",
			reuseExistingServer: !process.env.CI,
		},
	],
});
