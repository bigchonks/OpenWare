import { defineConfig } from "vitest/config";

// The validator's code tests. The harness runs this from the repository root with:
// OPENWARE_FILES    comma-separated test files to run (default: every validation test)
// OPENWARE_REPORT   JSON report path
// OPENWARE_WORKERS  parallel workers (default 2)
// and the settings tests/harness/validation.ts reads.

const files = (process.env.OPENWARE_FILES ?? "").split(",").filter((file) => file !== "");
const workers = Number(process.env.OPENWARE_WORKERS ?? "2");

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
			["json", { outputFile: process.env.OPENWARE_REPORT ?? "validation-report.json" }],
		],
	},
});
