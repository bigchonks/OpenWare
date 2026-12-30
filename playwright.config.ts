import { defineConfig, devices } from "@playwright/test";

// Run with `pnpm e2e`, which builds everything first. The shell and tools are served by the site and
// tools Workers under Cloudflare's local runtime, from a fresh store seeded with the working tree's
// builds and the security fixtures. Accounts start empty, in a database only these tests use, and
// Google, the email API and the breached-password list are stand-ins the stack serves on 4179.
const env = { OPENWARE_TEST_TOOLS: "1" };
const STACK =
	"node services/releases/src/local/stack.ts --publish --fresh --fresh-accounts --identity-fixtures";
const ACCOUNTS =
	"--accounts-state services/accounts/.wrangler/e2e-state --database postgres://openware:openware@127.0.0.1:5433/accounts_e2e";

/** Drawing the app icons' pictures (tests/platform/app-icons.spec.ts) needs no site. */
const SERVERS = [
	{
		command: `${STACK} --state services/releases/.wrangler/e2e-state ${ACCOUNTS}`,
		url: "http://127.0.0.1:4174/health",
		env,
		reuseExistingServer: !process.env.CI,
		timeout: 120_000,
	},
	{
		command: "pnpm --filter @openware/subnet-site preview",
		url: "http://127.0.0.1:4177",
		reuseExistingServer: !process.env.CI,
	},
	{
		command: "node tests/security/sink-server.ts",
		url: "http://127.0.0.1:4175/health",
		reuseExistingServer: !process.env.CI,
	},
];

export default defineConfig({
	testMatch: [
		"tools/*/tests/e2e/**/*.spec.ts",
		"tests/example/tests/e2e/**/*.spec.ts",
		"tests/security/**/*.spec.ts",
		"tests/accessibility/**/*.spec.ts",
		"tests/platform/**/*.spec.ts",
		"tests/subnet-site/**/*.spec.ts",
		"tests/accounts/**/*.spec.ts",
		"tests/shell/**/*.spec.ts",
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
	webServer: process.env.OPENWARE_DRAW_ICONS ? [] : SERVERS,
});
