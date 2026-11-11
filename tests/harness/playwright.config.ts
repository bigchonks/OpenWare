import { defineConfig, devices, type Project } from "@playwright/test";

// Used only by the evaluation harness inside its sandbox. Settings come from the environment:
// SUITE_REPORT    JSON report path
// SUITE_ORIGINS   JSON list of shell origins; with more than one, benchmark runs alternate between
//                 them, chained so they execute in order
// SUITE_RUNS      runs per origin when alternating
// SUITE_FILES     comma-separated spec files to run; command-line filters do not reach chained projects
// SUITE_WORKERS   parallel workers (default 1)
// SUITE_BROWSERS  comma-separated browsers for a single origin: chromium, firefox, webkit (default chromium),
//                 or native for a native tool's tests, which launch SUITE_NATIVE_APP instead of a browser

const origins = JSON.parse(
	process.env.SUITE_ORIGINS ?? '["http://app.localhost:4173"]',
) as string[];
const runs = Number(process.env.SUITE_RUNS ?? "1");
const files = (process.env.SUITE_FILES ?? "").split(",").filter((file) => file !== "");
const workers = Number(process.env.SUITE_WORKERS ?? "1");
const browsers = (process.env.SUITE_BROWSERS ?? "chromium")
	.split(",")
	.filter((name) => name !== "");
const chromium = devices["Desktop Chrome"];
const DEVICES: Record<string, (typeof devices)[string]> = {
	chromium,
	firefox: devices["Desktop Firefox"],
	webkit: devices["Desktop Safari"],
};

// A native tool's tests read its accessibility tree over D-Bus, so polls and whole tests get longer.
const NATIVE_TIMEOUTS = { timeout: 120_000, expect: { timeout: 15_000 } };

function perBrowser(origin: string): Project[] {
	return browsers.map((name) =>
		name === "native"
			? { name, ...NATIVE_TIMEOUTS }
			: { name, use: { ...(DEVICES[name] ?? chromium), baseURL: origin } },
	);
}

function alternating(): Project[] {
	const projects: Project[] = [];
	for (let run = 0; run < runs; run++) {
		origins.forEach((origin, side) => {
			const name = `run-${run}-side-${side}`;
			const previous = projects.at(-1)?.name;
			projects.push({
				name,
				use: { ...chromium, baseURL: origin },
				...(previous === undefined ? {} : { dependencies: [previous] }),
			});
		});
	}
	return projects;
}

export default defineConfig({
	testDir: "../..",
	testMatch:
		files.length > 0
			? files
			: ["tools/*/tests/e2e/**/*.spec.ts", "tools/*/bench/*.spec.ts", "tests/harness/*.spec.ts"],
	fullyParallel: false,
	workers,
	retries: 0,
	timeout: 60_000,
	reporter: [["json", { outputFile: process.env.SUITE_REPORT ?? "/w/report.json" }]],
	// A click or fill that cannot find its element fails after 10 seconds instead of waiting out the
	// test timeout, so tests run against a build without the feature fail quickly.
	use: { trace: "off", screenshot: "off", video: "off", actionTimeout: 10_000 },
	projects: origins.length > 1 ? alternating() : perBrowser(origins[0] ?? ""),
});
