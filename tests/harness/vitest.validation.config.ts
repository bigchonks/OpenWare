import { defineConfig } from "vitest/config";

// The validator's code tests. The harness runs this from the repository root with:
// SUITE_FILES    comma-separated test files to run (default: every validation test)
// SUITE_REPORT   JSON report path
// SUITE_WORKERS  parallel workers (default 2)
// and the settings tests/harness/validation.ts reads.

const files = (process.env.SUITE_FILES ?? "").split(",").filter((file) => file !== "");
const workers = Number(process.env.SUITE_WORKERS ?? "2");

export default defineConfig({
	test: {
		include: files.length > 0 ? files : ["tests/validation/**/*.test.ts"],
		environment: "node",
		pool: "forks",
		maxWorkers: workers,
		testTimeout: 20_000,
		hookTimeout: 20_000,
		reporters: [
			"default",
			["json", { outputFile: process.env.SUITE_REPORT ?? "validation-report.json" }],
		],
	},
});
